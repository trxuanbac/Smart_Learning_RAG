"""Recovery uses real archives/files; only the PostgreSQL boundary is substituted."""

import fcntl
import hashlib
import io
import json
from pathlib import Path
import stat
import tarfile

import pytest

from app.operations import offline_recovery as recovery


class FixturePostgres:
    def __init__(self):
        self.restored = None
        self.checked = False

    def dump(self, _url, destination):
        destination.write_bytes(b"PGDMP\x01fixture database")

    def validate_dump(self, path):
        assert path.read_bytes() == b"PGDMP\x01fixture database"

    def ensure_empty(self, _url, _live_url):
        self.checked = True

    def restore(self, _url, dump, uploads):
        assert self.checked
        self.restored = (dump.read_bytes(), uploads)


@pytest.fixture
def source(tmp_path):
    roots = recovery.StorageRoots(
        tmp_path / "live/uploads", tmp_path / "live/chroma", tmp_path / "live/research"
    )
    for root in roots.paths():
        root.mkdir(parents=True)
    (roots.uploads / "document.pdf").write_bytes(b"%PDF-1.7\nfixture")
    (roots.chroma / "chroma.sqlite3").write_bytes(b"index bytes")
    (roots.research / "runs/one").mkdir(parents=True)
    (roots.research / "runs/one/run.json").write_text(
        '{"relative_file_path":"corpus/document.pdf"}'
    )
    (roots.research / ".coordinator.lock").touch()
    return roots


def make_backup(tmp_path, source):
    archive = tmp_path / "data/backups/recovery.tar.gz"
    postgres = FixturePostgres()
    recovery.create_backup(
        roots=source,
        database_url="postgresql://user@localhost/live",
        output=archive,
        backup_directory=archive.parent,
        services_stopped=True,
        application_root=tmp_path / "fixture-app",
        postgres=postgres,
        provenance={"embedding_model_name": "public-model-name"},
    )
    return archive, postgres


def rewrite(archive, change):
    with tarfile.open(archive, "r:gz") as stream:
        members = [(m, stream.extractfile(m).read()) for m in stream.getmembers()]
    with tarfile.open(archive, "w:gz") as stream:
        for member, payload in change(members):
            member.size = len(payload)
            stream.addfile(member, io.BytesIO(payload))


def test_round_trip_preserves_all_storage_and_private_archive(tmp_path, source):
    archive, postgres = make_backup(tmp_path, source)
    assert stat.S_IMODE(archive.stat().st_mode) == 0o600
    assert stat.S_IMODE(archive.parent.stat().st_mode) == 0o700
    with tarfile.open(archive) as stream:
        names = set(stream.getnames())
        assert names == {
            "manifest.json",
            "database.dump",
            "uploads/document.pdf",
            "chroma/chroma.sqlite3",
            "research_runtime/runs/one/run.json",
        }
        manifest = json.load(stream.extractfile("manifest.json"))
        assert (
            manifest["files"]["uploads/document.pdf"]["sha256"]
            == hashlib.sha256(b"%PDF-1.7\nfixture").hexdigest()
        )
        assert manifest["provenance"] == {"embedding_model_name": "public-model-name"}
    target = tmp_path / "isolated"
    target.mkdir()
    recovery.restore_backup(
        archive=archive,
        target=target,
        database_url="postgresql://user@localhost/isolated_restore",
        live_database_url="postgresql://user@localhost/live",
        live_roots=source,
        services_stopped=True,
        application_root=tmp_path / "fixture-app",
        postgres=postgres,
    )
    assert (target / "uploads/document.pdf").read_bytes() == b"%PDF-1.7\nfixture"
    assert (target / "chroma/chroma.sqlite3").read_bytes() == b"index bytes"
    assert (
        target / "research_runtime/runs/one/run.json"
    ).read_text() == '{"relative_file_path":"corpus/document.pdf"}'
    assert postgres.restored == (b"PGDMP\x01fixture database", target / "uploads")


def test_corrupt_hash_is_rejected_before_target_or_database_writes(tmp_path, source):
    archive, postgres = make_backup(tmp_path, source)
    rewrite(
        archive,
        lambda members: [
            (m, b"wrong" if m.name == "uploads/document.pdf" else p) for m, p in members
        ],
    )
    target = tmp_path / "isolated"
    target.mkdir()
    with pytest.raises(recovery.RecoveryError, match="hash|size"):
        recovery.restore_backup(
            archive=archive,
            target=target,
            database_url="postgresql://user@localhost/isolated_restore",
            live_database_url="postgresql://user@localhost/live",
            live_roots=source,
            services_stopped=True,
            application_root=tmp_path / "fixture-app",
            postgres=postgres,
        )
    assert list(target.iterdir()) == []
    assert not postgres.checked


@pytest.mark.parametrize(
    "kind", ["traversal", "symlink", "duplicate", "unexpected", "limit", "dump"]
)
def test_malformed_archives_are_rejected(tmp_path, source, kind):
    archive, _ = make_backup(tmp_path, source)

    def mutate(members):
        member = tarfile.TarInfo("../escape" if kind == "traversal" else "uploads/extra")
        if kind == "symlink":
            member.type = tarfile.SYMTYPE
            member.linkname = "/tmp/escape"
        if kind == "duplicate":
            member.name = "uploads/document.pdf"
        if kind == "unexpected":
            member.name = "secrets/.env"
        if kind == "dump":
            return [
                (m, b"not a PostgreSQL dump" if m.name == "database.dump" else p)
                for m, p in members
            ]
        return members + [(member, b"extra")]

    rewrite(archive, mutate)
    limits = recovery.ArchiveLimits(max_files=1) if kind == "limit" else recovery.ArchiveLimits()
    with pytest.raises(recovery.RecoveryError):
        recovery.validate_archive(archive, limits=limits)
    assert not (tmp_path / "escape").exists()


def test_nonempty_and_live_restore_targets_are_refused(tmp_path, source):
    archive, postgres = make_backup(tmp_path, source)
    target = tmp_path / "isolated"
    target.mkdir()
    (target / "keep").write_text("keep")
    for selected in (target, source.uploads, source.uploads.parent):
        with pytest.raises(recovery.RecoveryError):
            recovery.restore_backup(
                archive=archive,
                target=selected,
                database_url="postgresql://user@localhost/isolated_restore",
                live_database_url="postgresql://user@localhost/live",
                live_roots=source,
                services_stopped=True,
                application_root=tmp_path / "fixture-app",
                postgres=postgres,
            )
    assert (target / "keep").read_text() == "keep"
    assert not postgres.checked


def test_explicit_offline_confirmation_and_worker_lock_are_required(tmp_path, source):
    with pytest.raises(recovery.RecoveryError, match="services-stopped"):
        with recovery.offline_guard(
            source, services_stopped=False, application_root=tmp_path / "fixture-app"
        ):
            pytest.fail("guard accepted missing acknowledgement")
    lock = source.uploads / ".processing-locks/worker.lock"
    lock.parent.mkdir()
    with lock.open("a+b") as stream:
        fcntl.flock(stream, fcntl.LOCK_EX | fcntl.LOCK_NB)
        with pytest.raises(recovery.RecoveryError, match="lock|active"):
            with recovery.offline_guard(
                source, services_stopped=True, application_root=tmp_path / "fixture-app"
            ):
                pytest.fail("guard accepted held worker lock")


def test_backup_refuses_secret_names_symlinks_and_public_provenance_secrets(tmp_path, source):
    (source.uploads / ".env").write_text("OPENAI_API_KEY=private")
    with pytest.raises(recovery.RecoveryError):
        make_backup(tmp_path, source)
    (source.uploads / ".env").unlink()
    (source.uploads / "linked.pdf").symlink_to(source.uploads / "document.pdf")
    with pytest.raises(recovery.RecoveryError):
        make_backup(tmp_path, source)
    (source.uploads / "linked.pdf").unlink()
    with pytest.raises(recovery.RecoveryError):
        recovery.create_backup(
            roots=source,
            database_url="postgresql://u@localhost/live",
            output=tmp_path / "data/backups/secret.tar.gz",
            backup_directory=tmp_path / "data/backups",
            services_stopped=True,
            application_root=tmp_path / "fixture-app",
            postgres=FixturePostgres(),
            provenance={"api_key": "private"},
        )


def test_database_guard_refuses_live_aliases_and_nondedicated_names_before_connecting():
    tools = recovery.PostgresTools()
    for target in ("postgresql://u@127.0.0.1/live", "postgresql://u@localhost/unrelated"):
        with pytest.raises(recovery.RecoveryError, match="dedicated|live"):
            tools.ensure_empty(target, "postgresql://u@localhost/live")


def test_postgres_subprocess_uses_private_passfile_and_sanitizes_credentials(tmp_path, monkeypatch):
    # Only the PostgreSQL subprocess boundary is replaced; real passfile and argv
    # construction must not expose this synthetic password or inherited API key.
    monkeypatch.setenv("OPENAI_API_KEY", "synthetic-secret-in-parent")
    monkeypatch.setenv("PGPASSWORD", "unexpected-inherited-password")
    # This unit test replaces subprocess execution entirely; discovering a real
    # PostgreSQL CLI is not part of the passfile/credential boundary under test.
    monkeypatch.setattr(recovery.shutil, "which", lambda name: f"/fixture-bin/{name}")
    observed = []

    def external_postgres(command, **kwargs):
        assert "synthetic-password" not in str(command)
        assert "postgresql://" not in str(command)
        env = kwargs["env"]
        assert "PGPASSWORD" not in env and "OPENAI_API_KEY" not in env
        passfile = Path(env["PGPASSFILE"])
        assert stat.S_IMODE(passfile.stat().st_mode) == 0o600
        assert passfile.read_text() == "localhost:5432:fixture:user:synthetic-password\n"
        observed.append(passfile)
        if "--file" in command:
            Path(command[command.index("--file") + 1]).write_bytes(b"PGDMPfixture")
        return recovery.subprocess.CompletedProcess(command, 0, stdout=b"", stderr=b"")

    monkeypatch.setattr(recovery.subprocess, "run", external_postgres)
    destination = tmp_path / "database.dump"
    recovery.PostgresTools().dump(
        "postgresql+psycopg://user:synthetic-password@localhost:5432/fixture", destination
    )
    assert destination.read_bytes() == b"PGDMPfixture"
    assert stat.S_IMODE(destination.stat().st_mode) == 0o600
    assert len(observed) == 1 and not observed[0].exists()


def test_postgres_tool_errors_never_expose_stderr_or_connection_secret(tmp_path, monkeypatch):
    def failed_postgres(command, **kwargs):
        raise recovery.subprocess.CalledProcessError(1, command, stderr=b"synthetic-password")

    monkeypatch.setattr(recovery.subprocess, "run", failed_postgres)
    with pytest.raises(recovery.RecoveryError) as raised:
        recovery.PostgresTools().dump(
            "postgresql://user:synthetic-password@localhost/fixture", tmp_path / "dump"
        )
    assert "synthetic-password" not in str(raised.value)


def test_document_remap_validates_stored_names_and_requires_archived_pdf(tmp_path):
    uploads = tmp_path / "uploads"
    uploads.mkdir()
    (uploads / "document.pdf").write_bytes(b"%PDF-fixture")
    assert recovery.document_restore_paths([(1, "document.pdf")], uploads, uploads) == [
        (str(uploads / "document.pdf"), 1)
    ]
    for filename in (
        "../document.pdf",
        "/document.pdf",
        "sub/file.pdf",
        "missing.pdf",
        "windows\\file.pdf",
    ):
        with pytest.raises(recovery.RecoveryError):
            recovery.document_restore_paths([(1, filename)], uploads, uploads)


def test_unicode_research_files_round_trip_without_losing_names(tmp_path, source):
    pdf = source.research / "runs/one/corpus/Chương 1. Tổng quan.pdf"
    pdf.parent.mkdir()
    pdf.write_bytes(b"%PDF-original bytes")
    archive, _ = make_backup(tmp_path, source)
    manifest = recovery.validate_archive(archive)
    assert (
        manifest["files"]["research_runtime/runs/one/corpus/Chương 1. Tổng quan.pdf"]["size"] == 19
    )


def test_guard_refuses_symlinked_lock_directory_without_creating_external_file(tmp_path, source):
    outside = tmp_path / "outside"
    outside.mkdir()
    (source.uploads / ".processing-locks").symlink_to(outside, target_is_directory=True)
    with pytest.raises(recovery.RecoveryError):
        with recovery.offline_guard(
            source, services_stopped=True, application_root=tmp_path / "fixture-app"
        ):
            pytest.fail("accepted symlinked lock directory")
    assert list(outside.iterdir()) == []


@pytest.mark.parametrize("member_name", ["uploads/DOCUMENT.pdf", "uploads/document.pdf/child"])
def test_archive_rejects_case_collisions_and_file_directory_conflicts(
    tmp_path, source, member_name
):
    archive, _ = make_backup(tmp_path, source)

    def mutate(members):
        added = tarfile.TarInfo(member_name)
        added_payload = b"fixture"
        records = [(m, p) for m, p in members]
        manifest = json.loads(records[0][1])
        manifest["files"][member_name] = {
            "size": 7,
            "sha256": hashlib.sha256(added_payload).hexdigest(),
        }
        records[0] = (records[0][0], json.dumps(manifest).encode())
        return records + [(added, added_payload)]

    rewrite(archive, mutate)
    with pytest.raises(recovery.RecoveryError, match="conflict|collision"):
        recovery.validate_archive(archive)


def test_backup_refuses_provider_credentials_inside_storage(tmp_path, source):
    (source.research / "accidental-key.txt").write_text("sk-" + "x" * 30)
    with pytest.raises(recovery.RecoveryError, match="credential"):
        make_backup(tmp_path, source)


def test_guard_rejects_visible_application_pid(tmp_path, source):
    import sys

    try:
        visible = recovery.subprocess.run(["ps", "-axwwo", "pid=,command="], capture_output=True)
    except OSError:
        pytest.skip("OS sandbox denies process inspection; PID checks are best effort")
    if visible.returncode != 0:
        pytest.skip("OS sandbox denies process inspection; PID checks are best effort")
    fixture_root = tmp_path / "fixture-app"
    process = recovery.subprocess.Popen(
        [sys.executable, "-c", "import time; time.sleep(10)", "uvicorn", str(fixture_root)]
    )
    try:
        with pytest.raises(recovery.RecoveryError, match="PID"):
            with recovery.offline_guard(
                source, services_stopped=True, application_root=fixture_root
            ):
                pytest.fail("accepted an application PID")
    finally:
        process.terminate()
        process.wait(timeout=3)


def test_oversized_hidden_tar_metadata_is_rejected_before_parsing_payload(tmp_path):
    archive = tmp_path / "oversized.tar.gz"
    member = tarfile.TarInfo("././@PaxHeader")
    member.type = tarfile.XHDTYPE
    member.size = 1024**3
    import gzip

    # A huge declared hidden PAX member must fail on its header, rather than
    # asking tarfile to allocate/read its declared payload before our limits.
    with gzip.open(archive, "wb") as stream:
        stream.write(member.tobuf())
        stream.write(b"\0" * 1024)
    with pytest.raises(recovery.RecoveryError, match="metadata header"):
        recovery.validate_archive(archive)
