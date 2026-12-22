"""Docker is the substituted external boundary; archives use real filesystem IO."""

import json
import os
from pathlib import Path
import subprocess
import tarfile

import pytest

from app.operations import compose_backup as backup
from app.operations.offline_recovery import RecoveryError, validate_archive


class DockerFixture:
    def __init__(self, root: Path, *, fail: str | None = None):
        self.root = root
        self.fail = fail
        self.commands = []
        self.running = {"postgres", "backend", "gateway"}
        self.payload = root / "volumes"
        for name, filename, content in (
            ("uploads", "lecture.pdf", b"%PDF-test"),
            ("chroma", "chroma.sqlite3", b"vector-index"),
            ("research", "runs/run.json", b'{"state":"complete"}'),
        ):
            destination = self.payload / name / filename
            destination.parent.mkdir(parents=True, exist_ok=True)
            destination.write_bytes(content)

    def containers(self):
        return [
            {
                "id": f"id-{service}",
                "labels": {
                    "com.docker.compose.project": "smart-learning-rag-production",
                    "com.docker.compose.service": service,
                },
                "running": service in self.running,
                "image": f"sha256:{service}",
                "mounts": (
                    [
                        {
                            "Type": "volume",
                            "Name": volume,
                            "Destination": destination,
                            "RW": True,
                        }
                        for volume, destination in (
                            ("actual-upload-v7", "/app/data/uploads"),
                            ("actual-chroma-v2", "/app/data/chroma"),
                            ("actual-research-v9", "/app/data/research/runtime"),
                            ("excluded-embedding-cache", "/app/data/embedding_models"),
                        )
                    ]
                    if service == "backend"
                    else []
                ),
            }
            for service in ("postgres", "backend", "frontend", "gateway")
        ]

    def run(self, arguments, *, stdout=None):
        self.commands.append(arguments)
        if arguments[1:3] == ["context", "inspect"]:
            result = '"unix:///var/run/docker.sock"'
        elif "compose" in arguments and "ps" in arguments:
            result = "\n".join(
                f"id-{item}" for item in ("postgres", "backend", "frontend", "gateway")
            )
        elif arguments[1:3] == ["container", "inspect"]:
            containers = self.containers()
            requested = set(arguments[arguments.index("--format") + 2 :])
            result = "\n".join(json.dumps(item) for item in containers if item["id"] in requested)
        elif arguments[1:3] == ["ps", "--quiet"]:
            result = "\n".join(f"id-{item}" for item in self.running)
        elif "compose" in arguments and "stop" in arguments:
            self.running -= set(arguments[arguments.index("--timeout") + 2 :])
            if self.fail == "stop":
                raise backup.ComposeBackupError("Compose stop failed")
            result = ""
        elif "compose" in arguments and "start" in arguments:
            if self.fail == "restart" and arguments[-1] == "backend":
                raise backup.ComposeBackupError("Compose restart failed")
            self.running.update(arguments[arguments.index("start") + 1 :])
            result = ""
        elif arguments[1] == "exec":
            if self.fail == "dump":
                raise backup.ComposeBackupError("PostgreSQL dump failed")
            stdout.write(b"PGDMP-fixture")
            result = ""
        elif "--archive-helper" in arguments:
            if self.fail == "archive":
                raise backup.ComposeBackupError("Archive helper failed")
            mounts = [
                arguments[index + 1] for index, item in enumerate(arguments) if item == "--mount"
            ]
            work = Path(
                next(
                    item.split(",target=")[0].split("source=")[1]
                    for item in mounts
                    if ",target=/work" in item
                )
            )
            output = Path(
                next(
                    item.split(",target=")[0].split("source=")[1]
                    for item in mounts
                    if ",target=/output" in item
                )
            )
            selected = arguments[arguments.index("--archive-helper") + 1 :]
            backup.build_archive(
                source_directories=(
                    self.payload / "uploads",
                    self.payload / "chroma",
                    self.payload / "research",
                ),
                dump=work / "database.dump",
                work=work,
                output=output / selected[0],
                owner=(os.getuid(), os.getgid()),
            )
            result = ""
        elif arguments[1] == "run":
            result = ""
        else:
            raise AssertionError(f"Unexpected Docker operation: {arguments}")
        return result


@pytest.fixture
def configuration(tmp_path):
    compose = tmp_path / "docker-compose.production.yml"
    compose.write_text("services: {}\n")
    environment = tmp_path / ".env.production"
    environment.write_text(
        "POSTGRES_PASSWORD=never-print-this-secret\nGEMINI_API_KEY=never-send-this-key\n"
    )
    environment.chmod(0o600)
    return backup.BackupConfiguration(
        compose_file=compose, env_file=environment, output=tmp_path / "private" / "snapshot.tar.gz"
    )


def test_default_check_does_not_stop_or_create_files(configuration, tmp_path):
    docker = DockerFixture(tmp_path)
    plan = backup.backup_compose(configuration, docker=docker)
    assert plan["volumes"] == {
        "uploads": "actual-upload-v7",
        "chroma": "actual-chroma-v2",
        "research_runtime": "actual-research-v9",
    }
    assert plan["running_writers"] == ["gateway", "backend"]
    assert docker.running == {"postgres", "backend", "gateway"}
    assert not configuration.output.parent.exists()
    assert all("run" not in command and "stop" not in command for command in docker.commands)


def test_consistent_archive_uses_actual_volumes_and_restarts_only_original_services(
    configuration, tmp_path
):
    docker = DockerFixture(tmp_path)
    backup.backup_compose(configuration, docker=docker, stop_services=True)
    manifest = validate_archive(configuration.output)
    assert set(manifest["files"]) == {
        "database.dump",
        "uploads/lecture.pdf",
        "chroma/chroma.sqlite3",
        "research_runtime/runs/run.json",
    }
    assert docker.running == {"postgres", "backend", "gateway"}
    assert configuration.output.stat().st_mode & 0o777 == 0o600
    assert configuration.output.parent.stat().st_mode & 0o777 == 0o700
    flattened = json.dumps(docker.commands)
    assert "never-print-this-secret" not in flattened
    assert "never-send-this-key" not in flattened
    assert "excluded-embedding-cache" not in flattened
    assert not any(
        token in {"down", "rm", "prune", "reset", "up"}
        for command in docker.commands
        for token in command
    )
    with tarfile.open(configuration.output) as archive:
        assert archive.extractfile("uploads/lecture.pdf").read() == b"%PDF-test"
    helper = next(command for command in docker.commands if "--archive-helper" in command)
    for name in ("actual-upload-v7", "actual-chroma-v2", "actual-research-v9"):
        assert any(f"source={name}," in value and "readonly" in value for value in helper)
    assert "none" in helper
    assert not list(configuration.output.parent.glob(".compose-backup-*"))


@pytest.mark.parametrize("failure", ["stop", "dump", "archive"])
def test_failure_resumes_original_writers_and_removes_partial_files(
    configuration, tmp_path, failure
):
    docker = DockerFixture(tmp_path, fail=failure)
    with pytest.raises(backup.ComposeBackupError):
        backup.backup_compose(configuration, docker=docker, stop_services=True)
    assert docker.running == {"postgres", "backend", "gateway"}
    assert not configuration.output.exists()
    assert not list(configuration.output.parent.glob(".compose-backup-*"))


def test_explicit_stopped_acknowledgement_refuses_running_writers(configuration, tmp_path):
    docker = DockerFixture(tmp_path)
    with pytest.raises(backup.ComposeBackupError, match="running"):
        backup.backup_compose(configuration, docker=docker, services_stopped=True)
    assert docker.running == {"postgres", "backend", "gateway"}
    assert all("stop" not in command for command in docker.commands)


def test_exposed_environment_file_is_refused_before_docker(configuration, tmp_path):
    configuration.env_file.chmod(0o644)
    docker = DockerFixture(tmp_path)
    with pytest.raises(backup.ComposeBackupError, match="private"):
        backup.backup_compose(configuration, docker=docker)
    assert docker.commands == []


def test_external_container_sharing_a_storage_volume_is_refused(configuration, tmp_path):
    docker = DockerFixture(tmp_path)
    original = docker.containers

    def with_foreign_writer():
        return original() + [
            {
                "id": "id-foreign",
                "labels": {},
                "running": True,
                "image": "sha256:other",
                "mounts": [
                    {
                        "Type": "volume",
                        "Name": "actual-chroma-v2",
                        "Destination": "/data",
                        "RW": True,
                    }
                ],
            }
        ]

    docker.containers = with_foreign_writer
    original_run = docker.run

    def include_foreign(arguments, *, stdout=None):
        result = original_run(arguments, stdout=stdout)
        return result + "\nid-foreign" if arguments[1:3] == ["ps", "--quiet"] else result

    docker.run = include_foreign
    with pytest.raises(backup.ComposeBackupError, match="outside"):
        backup.backup_compose(configuration, docker=docker, stop_services=True)
    assert docker.running == {"postgres", "backend", "gateway"}


def test_archive_helper_rejects_symlinks_without_leaving_output(tmp_path):
    source = tmp_path / "source"
    for name in ("uploads", "chroma", "research"):
        (source / name).mkdir(parents=True)
    (source / "uploads" / "leak.pdf").symlink_to("/etc/passwd")
    dump = tmp_path / "database.dump"
    dump.write_bytes(b"PGDMP-fixture")
    output = tmp_path / "private" / "snapshot.tar.gz"
    output.parent.mkdir(mode=0o700)
    with pytest.raises(RecoveryError):
        backup.build_archive(
            source_directories=tuple(source / name for name in ("uploads", "chroma", "research")),
            dump=dump,
            work=tmp_path,
            output=output,
            owner=(os.getuid(), os.getgid()),
        )
    assert not output.exists()
    assert not list(tmp_path.glob("snapshot-*"))


def test_docker_errors_do_not_expose_stderr_or_inherited_provider_keys(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "private-provider-key")

    def failed(arguments, **kwargs):
        assert "GEMINI_API_KEY" not in kwargs["env"]
        raise subprocess.CalledProcessError(1, arguments, stderr=b"private-database-password")

    monkeypatch.setattr(subprocess, "run", failed)
    with pytest.raises(backup.ComposeBackupError) as error:
        backup.Docker().run(["docker", "info"])
    assert "private" not in str(error.value)


def test_restart_failure_keeps_validated_archive_and_attempts_other_original_services(
    configuration, tmp_path
):
    docker = DockerFixture(tmp_path, fail="restart")
    with pytest.raises(backup.ComposeBackupError, match="restart"):
        backup.backup_compose(configuration, docker=docker, stop_services=True)
    assert "database.dump" in validate_archive(configuration.output)["files"]
    assert docker.running == {"postgres", "gateway"}


def test_racing_existing_output_is_never_deleted(configuration, tmp_path):
    docker = DockerFixture(tmp_path)
    original = docker.run

    def race(arguments, *, stdout=None):
        if "--archive-helper" in arguments:
            configuration.output.write_bytes(b"operator-owned-existing-file")
            raise backup.ComposeBackupError("Refused archive output that appeared concurrently")
        return original(arguments, stdout=stdout)

    docker.run = race
    with pytest.raises(backup.ComposeBackupError):
        backup.backup_compose(configuration, docker=docker, stop_services=True)
    assert configuration.output.read_bytes() == b"operator-owned-existing-file"
    assert docker.running == {"postgres", "backend", "gateway"}


def test_helper_refuses_existing_output_and_preserves_it(tmp_path):
    for name in ("uploads", "chroma", "research"):
        (tmp_path / name).mkdir()
    dump = tmp_path / "database.dump"
    dump.write_bytes(b"PGDMP-test")
    output = tmp_path / "private" / "snapshot.tar.gz"
    output.parent.mkdir(mode=0o700)
    output.write_bytes(b"old-archive")
    with pytest.raises(FileExistsError):
        backup.build_archive(
            source_directories=tuple(tmp_path / name for name in ("uploads", "chroma", "research")),
            dump=dump,
            work=tmp_path,
            output=output,
            owner=(os.getuid(), os.getgid()),
        )
    assert output.read_bytes() == b"old-archive"


def test_remote_docker_context_is_refused_before_downtime(configuration, tmp_path):
    docker = DockerFixture(tmp_path)
    original = docker.run

    def remote(arguments, *, stdout=None):
        return (
            '"ssh://remote"'
            if arguments[1:3] == ["context", "inspect"]
            else original(arguments, stdout=stdout)
        )

    docker.run = remote
    with pytest.raises(backup.ComposeBackupError, match="local"):
        backup.backup_compose(configuration, docker=docker, stop_services=True)
    assert docker.running == {"postgres", "backend", "gateway"}


def test_already_stopped_services_stay_stopped_after_backup(configuration, tmp_path):
    docker = DockerFixture(tmp_path)
    docker.running = {"postgres"}
    backup.backup_compose(configuration, docker=docker, services_stopped=True)
    assert "database.dump" in validate_archive(configuration.output)["files"]
    assert docker.running == {"postgres"}
    assert all("start" not in command and "stop" not in command for command in docker.commands)


def test_encrypted_backup_rejects_invalid_key_before_downtime(configuration, tmp_path):
    public = tmp_path / "recipient.txt"
    public.write_text("invalid")
    public.chmod(0o600)
    sealed = backup.replace(configuration, output=tmp_path / "private" / "snapshot.age")
    with pytest.raises(backup.ComposeBackupError, match="recipient"):
        backup.encrypted_backup(sealed, public, stop_services=True)
    assert not sealed.output.parent.exists()


def test_encrypted_backup_round_trip(configuration, tmp_path, monkeypatch):
    import shutil

    if not shutil.which("age") or not shutil.which("age-keygen"):
        pytest.skip("Requires age and age-keygen")
    docker = DockerFixture(tmp_path)
    monkeypatch.setattr(backup, "Docker", lambda: docker)
    key = tmp_path / "test.agekey"
    public = tmp_path / "recipient.txt"
    subprocess.run(["age-keygen", "-o", key], check=True, capture_output=True)
    subprocess.run(["age-keygen", "-y", "-o", public, key], check=True)
    public.chmod(0o600)
    sealed = backup.replace(configuration, output=tmp_path / "private" / "snapshot.tar.gz.age")
    backup.encrypted_backup(sealed, public, stop_services=True)
    assert list(sealed.output.parent.iterdir()) == [sealed.output]
    assert sealed.output.stat().st_mode & 0o777 == 0o600
    with pytest.raises(backup.ComposeBackupError, match="overwriting"):
        backup.encrypted_backup(sealed, public, stop_services=True)
    subprocess.run(["age", "-d", "-i", key, "-o", configuration.output, sealed.output], check=True)
    configuration.output.chmod(0o600)
    assert "database.dump" in validate_archive(configuration.output)["files"]
    assert docker.running == {"postgres", "backend", "gateway"}
