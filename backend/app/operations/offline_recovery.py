"""Private, operator-confirmed offline recovery; never used by HTTP handlers.

PostgreSQL tools are the only external boundary. Filesystem validation always
finishes before a restore writes into its isolated destination or database.
"""

from collections.abc import Iterator, Mapping
from contextlib import ExitStack, contextmanager
from dataclasses import dataclass
from datetime import datetime, timezone
import fcntl
import hashlib
import io
import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import stat
import subprocess
import tarfile
import tempfile
from typing import Any
import unicodedata

from sqlalchemy.engine import make_url


class RecoveryError(ValueError):
    """Safe operator message, without connection strings or tool stderr."""


@dataclass(frozen=True)
class StorageRoots:
    uploads: Path
    chroma: Path
    research: Path

    def paths(self) -> tuple[Path, Path, Path]:
        return self.uploads, self.chroma, self.research

    def named(self) -> dict[str, Path]:
        return dict(zip(("uploads", "chroma", "research_runtime"), self.paths(), strict=True))


@dataclass(frozen=True)
class ArchiveLimits:
    max_files: int = 100_000
    max_file_bytes: int = 16 * 1024**3
    max_total_bytes: int = 64 * 1024**3
    max_manifest_bytes: int = 8 * 1024**2
    max_archive_bytes: int = 64 * 1024**3


_PUBLIC_FIELDS = {
    "app_env",
    "embedding_model_name",
    "llm_provider",
    "llm_model_name",
    "ocr_enabled",
    "ocr_languages",
    "rag_chunk_size",
    "rag_chunk_overlap",
    "rag_top_k",
    "rag_score_threshold",
}
_SOURCE_FILES = {"backend/app/core/config.py", "backend/app/models/document.py"}
_SECRET_PATTERNS = (
    re.compile(rb"\bAIza[0-9A-Za-z_-]{30,}\b"),
    re.compile(rb"\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{20,}\b"),
    re.compile(rb"\b(?:AKIA|ASIA)[A-Z0-9]{16}\b"),
    re.compile(rb"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----"),
)
_FORBIDDEN_PARTS = {
    ".env",
    ".aws",
    ".ssh",
    ".git",
    "models",
    "embedding_models",
    "model_cache",
    ".cache",
    "credentials",
    "secrets",
    "node_modules",
    ".venv",
    "backups",
}
_FORBIDDEN_NAMES = {
    ".netrc",
    ".npmrc",
    "credentials.json",
    "service-account.json",
    "service_account.json",
    "token.json",
    "tokens.json",
    "id_rsa",
    "id_ed25519",
    "pgpass",
    ".pgpass",
}
_HEX = re.compile(r"^[0-9a-f]{64}$")


def _public_provenance(value: Mapping[str, Any]) -> dict[str, Any]:
    result = dict(value)
    if set(result) - (_PUBLIC_FIELDS | {"source_sha256"}):
        raise RecoveryError("Only allowlisted public provenance fields are permitted")
    for key, item in result.items():
        if key == "source_sha256":
            if not isinstance(item, dict) or set(item) - _SOURCE_FILES:
                raise RecoveryError("Invalid public source provenance")
            if any(
                not isinstance(digest, str) or not _HEX.fullmatch(digest)
                for digest in item.values()
            ):
                raise RecoveryError("Invalid public source hash")
        elif not isinstance(item, (str, bool, int, float)) or len(str(item)) > 200:
            raise RecoveryError("Invalid public configuration provenance")
        elif isinstance(item, str):
            _check_secrets(item.encode())
    return result


def _check_secrets(payload: bytes) -> None:
    if any(pattern.search(payload) for pattern in _SECRET_PATTERNS):
        raise RecoveryError("Potential credential material is excluded from recovery archives")


def _allowed_name(name: str) -> None:
    path = PurePosixPath(name)
    if (
        not name
        or name.startswith("/")
        or "\\" in name
        or "\x00" in name
        or any(part in {"", ".", ".."} for part in name.split("/"))
        or len(name) > 2048
        or ":" in path.parts[0]
    ):
        raise RecoveryError("Invalid archive path")
    if name not in {"manifest.json", "database.dump"} and (
        len(path.parts) < 2 or path.parts[0] not in {"uploads", "chroma", "research_runtime"}
    ):
        raise RecoveryError("Unexpected archive path")
    for part in path.parts:
        lower = part.lower()
        if (
            lower in _FORBIDDEN_PARTS
            or lower in _FORBIDDEN_NAMES
            or lower.startswith(".env")
            or lower.endswith((".pem", ".key", ".p12", ".pfx", ".safetensors", ".pt", ".pth"))
            or lower in {".processing-locks", ".coordinator.lock"}
        ):
            raise RecoveryError("Sensitive or transient path is excluded from recovery archives")


def _hash_stream(stream, *, scan_secrets: bool = True, prefix: bytes = b"") -> str:
    digest = hashlib.sha256(prefix)
    previous = prefix
    while block := stream.read(1024 * 1024):
        digest.update(block)
        if scan_secrets:
            _check_secrets(previous + block)
            previous = block[-1024:]
    return digest.hexdigest()


def _overlap(first: Path, second: Path) -> bool:
    return first == second or first.is_relative_to(second) or second.is_relative_to(first)


def _safe_real_directory(path: Path) -> Path:
    absolute = path.absolute()
    if any(part.is_symlink() for part in (absolute, *absolute.parents)):
        raise RecoveryError("Storage paths must not contain symlinks")
    return absolute.resolve()


def _active_service_pids(application_root: Path) -> list[int]:
    """Best effort process check: never print potentially sensitive process arguments."""
    try:
        # "ww" = unlimited width. Without it Linux procps truncates each command to
        # ~80 columns when it has no terminal (cron, CI, ssh without -t), which
        # drops the application path and lets an active uvicorn go unnoticed.
        result = subprocess.run(
            ["ps", "-axwwo", "pid=,command="], capture_output=True, text=True, check=True
        )
    except (OSError, subprocess.SubprocessError):
        # Platform process visibility can be restricted. Locks and explicit operator
        # acknowledgement remain required; this is not a distributed writer fence.
        return []
    active = []
    root = str(application_root.resolve())
    for line in result.stdout.splitlines():
        fields = line.strip().split(None, 1)
        if len(fields) != 2 or not fields[0].isdigit() or int(fields[0]) == os.getpid():
            continue
        command = fields[1]
        candidate = any(
            item in command
            for item in ("uvicorn", "gunicorn", "run_experiments.py", "app.evaluation.research_cli")
        )
        if not candidate:
            continue
        if root in command:
            active.append(int(fields[0]))
            continue
        # macOS/Linux process cwd inspection is best effort and read-only.
        cwd = Path(f"/proc/{fields[0]}/cwd")
        if cwd.exists():
            try:
                if _overlap(cwd.resolve(), application_root.resolve()):
                    active.append(int(fields[0]))
            except OSError:
                pass
        elif shutil.which("lsof"):
            try:
                location = subprocess.run(
                    ["lsof", "-a", "-p", fields[0], "-d", "cwd", "-Fn"],
                    capture_output=True,
                    text=True,
                    timeout=3,
                )
                if any(
                    item.startswith("n")
                    and _overlap(Path(item[1:]).resolve(), application_root.resolve())
                    for item in location.stdout.splitlines()
                ):
                    active.append(int(fields[0]))
            except (OSError, subprocess.SubprocessError):
                pass
    return active


@contextmanager
def offline_guard(
    roots: StorageRoots, *, services_stopped: bool, application_root: Path
) -> Iterator[None]:
    if not services_stopped:
        raise RecoveryError("Stop all application/research writers and pass --services-stopped")
    if _active_service_pids(application_root):
        raise RecoveryError("An application/research service PID is active; stop services first")
    paths = [_safe_real_directory(path) for path in roots.paths()]
    with ExitStack() as stack:
        for lock in (paths[0] / ".processing-locks/worker.lock", paths[2] / ".coordinator.lock"):
            _safe_real_directory(lock.parent)
            lock.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
            if lock.is_symlink():
                raise RecoveryError("Unsafe storage lock path")
            descriptor = os.open(lock, os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW, 0o600)
            stream = stack.enter_context(os.fdopen(descriptor, "a+b"))
            try:
                fcntl.flock(stream, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                raise RecoveryError(
                    "An active storage coordinator holds a lock; stop services first"
                ) from None
        yield


def _storage_files(roots: StorageRoots) -> Iterator[tuple[str, Path]]:
    for prefix, selected in roots.named().items():
        root = _safe_real_directory(selected)
        if not root.is_dir():
            raise RecoveryError("A configured storage directory does not exist")
        for directory, subdirectories, filenames in os.walk(root, followlinks=False):
            subdirectories.sort()
            filenames.sort()
            if prefix == "uploads" and Path(directory) == root:
                subdirectories[:] = [name for name in subdirectories if name != ".processing-locks"]
            for name in subdirectories:
                child = Path(directory) / name
                if child.is_symlink():
                    raise RecoveryError("Symlinks are not permitted in recovery storage")
                _allowed_name(f"{prefix}/{child.relative_to(root).as_posix()}/placeholder")
            for name in filenames:
                if (
                    prefix == "research_runtime"
                    and Path(directory) == root
                    and name == ".coordinator.lock"
                ):
                    continue
                path = Path(directory) / name
                archive_name = f"{prefix}/{path.relative_to(root).as_posix()}"
                _allowed_name(archive_name)
                if not stat.S_ISREG(path.lstat().st_mode):
                    raise RecoveryError("Only regular files are permitted in recovery storage")
                yield archive_name, path


def _private_directory(directory: Path) -> Path:
    root = _safe_real_directory(directory)
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    os.chmod(root, 0o700)
    return root


def create_backup(
    *,
    roots: StorageRoots,
    database_url: str,
    output: Path,
    backup_directory: Path,
    services_stopped: bool,
    application_root: Path,
    postgres=None,
    provenance: Mapping[str, Any] | None = None,
    limits: ArchiveLimits = ArchiveLimits(),
) -> Path:
    """Produce one private archive; failure removes the incomplete output."""
    public = _public_provenance(provenance or {})
    directory = _safe_real_directory(backup_directory)
    chosen = output.absolute()
    if (
        chosen.parent.resolve() != directory
        or chosen.name in {"", ".", ".."}
        or chosen.is_symlink()
    ):
        raise RecoveryError("Backup output must be directly inside the private backup directory")
    if any(_overlap(directory, path.resolve()) for path in roots.paths()):
        raise RecoveryError("Backup output and source storage must be disjoint")
    if chosen.exists():
        raise RecoveryError("Backup output already exists; overwriting is refused")
    boundary = postgres or PostgresTools()
    with offline_guard(roots, services_stopped=services_stopped, application_root=application_root):
        directory = _private_directory(directory)
        with tempfile.TemporaryDirectory(prefix=".backup-", dir=directory) as temporary:
            dump = Path(temporary) / "database.dump"
            boundary.dump(database_url, dump)
            boundary.validate_dump(dump)
            files = [("database.dump", dump)]
            for record in _storage_files(roots):
                if len(files) + 2 > limits.max_files:
                    raise RecoveryError("Archive file count limit exceeded")
                files.append(record)
            records: dict[str, dict[str, Any]] = {}
            total = 0
            for name, path in files:
                size = path.stat().st_size
                total += size
                if size > limits.max_file_bytes or total > limits.max_total_bytes:
                    raise RecoveryError("Archive size limit exceeded")
                with path.open("rb") as stream:
                    records[name] = {"size": size, "sha256": _hash_stream(stream)}
            manifest = {
                "format_version": 1,
                "created_utc": datetime.now(timezone.utc).isoformat(),
                "consistency": "operator-confirmed-offline",
                "storage": list(roots.named()),
                "provenance": public,
                "files": records,
            }
            encoded = json.dumps(manifest, ensure_ascii=False, sort_keys=True, indent=2).encode()
            if len(encoded) > limits.max_manifest_bytes:
                raise RecoveryError("Manifest size limit exceeded")
            descriptor = os.open(
                chosen, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600
            )
            try:
                with (
                    os.fdopen(descriptor, "wb") as output_stream,
                    tarfile.open(fileobj=output_stream, mode="w:gz") as archive,
                ):
                    member = tarfile.TarInfo("manifest.json")
                    member.mode, member.size = 0o600, len(encoded)
                    archive.addfile(member, io.BytesIO(encoded))
                    for name, path in files:
                        member = tarfile.TarInfo(name)
                        member.mode, member.size = 0o600, records[name]["size"]
                        with path.open("rb") as stream:
                            archive.addfile(member, stream)
                # Detect source mutation between hashing and archive creation.
                validate_archive(chosen, limits=limits)
                if _active_service_pids(application_root):
                    raise RecoveryError("A service started during backup; archive discarded")
            except BaseException:
                chosen.unlink(missing_ok=True)
                raise
    return chosen


def _strict_json_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise RecoveryError("Duplicate manifest key")
        result[key] = value
    return result


def validate_archive(archive: Path, *, limits: ArchiveLimits = ArchiveLimits()) -> dict[str, Any]:
    """Read and validate every member before extracting anything."""
    observed = {}
    manifest = None
    total = 0

    # Tarfile handles PAX headers internally before yielding a normal member.
    # Bound those hidden headers before tarfile reads their declared payloads.
    class BoundedTarInfo(tarfile.TarInfo):
        def _proc_member(self, container):
            count = getattr(container, "_recovery_header_count", 0) + 1
            container._recovery_header_count = count
            if count > limits.max_files * 2:
                raise RecoveryError("Archive metadata header count limit exceeded")
            if self.type == tarfile.XHDTYPE:
                if self.size < 0 or self.size > 8192:
                    raise RecoveryError("Archive metadata header size limit exceeded")
            elif self.type not in {tarfile.REGTYPE, tarfile.AREGTYPE}:
                raise RecoveryError("Archive contains an unsupported metadata header or file type")
            return super()._proc_member(container)

    try:
        if archive.stat().st_size > limits.max_archive_bytes:
            raise RecoveryError("Compressed archive size limit exceeded")
        with tarfile.open(archive, "r|gz", tarinfo=BoundedTarInfo) as stream:
            for member in stream:
                _allowed_name(member.name)
                if (
                    member.type not in {tarfile.REGTYPE, tarfile.AREGTYPE}
                    or member.sparse is not None
                    or member.issym()
                    or member.islnk()
                    or set(member.pax_headers) - {"path"}
                    or member.pax_headers.get("path", member.name) != member.name
                ):
                    raise RecoveryError(
                        "Archive may contain only ordinary files with safe path headers"
                    )
                if member.name in observed:
                    raise RecoveryError("Duplicate archive path")
                if len(observed) + 1 > limits.max_files:
                    raise RecoveryError("Archive file count limit exceeded")
                total += member.size
                if (
                    member.size < 0
                    or member.size > limits.max_file_bytes
                    or total > limits.max_total_bytes
                ):
                    raise RecoveryError("Archive size limit exceeded")
                payload = stream.extractfile(member)
                if payload is None:
                    raise RecoveryError("Unreadable archive member")
                with payload:
                    if member.name == "manifest.json":
                        if member.size > limits.max_manifest_bytes:
                            raise RecoveryError("Manifest size limit exceeded")
                        raw = payload.read()
                        manifest = json.loads(raw, object_pairs_hook=_strict_json_object)
                        digest = hashlib.sha256(raw).hexdigest()
                    else:
                        prefix = payload.read(5) if member.name == "database.dump" else b""
                        if member.name == "database.dump" and prefix != b"PGDMP":
                            raise RecoveryError("Invalid PostgreSQL custom dump")
                        digest = _hash_stream(payload, prefix=prefix)
                observed[member.name] = {"size": member.size, "sha256": digest}
    except (tarfile.TarError, OSError, EOFError, UnicodeError, json.JSONDecodeError):
        raise RecoveryError("Invalid or unreadable recovery archive") from None
    canonical = set()
    for name in observed:
        normalized = unicodedata.normalize("NFC", name).casefold()
        if normalized in canonical:
            raise RecoveryError("Archive path collision across case or Unicode normalization")
        canonical.add(normalized)
    for name in canonical:
        if any(str(parent) in canonical for parent in PurePosixPath(name).parents):
            raise RecoveryError("Archive file/directory path conflict")
    if not isinstance(manifest, dict) or set(manifest) != {
        "format_version",
        "created_utc",
        "consistency",
        "storage",
        "provenance",
        "files",
    }:
        raise RecoveryError("Invalid manifest schema")
    if (
        manifest["format_version"] != 1
        or manifest["consistency"] != "operator-confirmed-offline"
        or manifest["storage"] != ["uploads", "chroma", "research_runtime"]
    ):
        raise RecoveryError("Unsupported manifest format or storage layout")
    if not isinstance(manifest["created_utc"], str) or not isinstance(manifest["provenance"], dict):
        raise RecoveryError("Invalid manifest metadata")
    _public_provenance(manifest["provenance"])
    records = manifest["files"]
    if (
        not isinstance(records, dict)
        or "database.dump" not in records
        or set(records) != set(observed) - {"manifest.json"}
    ):
        raise RecoveryError("Manifest file inventory does not match archive")
    for name, record in records.items():
        if (
            not isinstance(record, dict)
            or set(record) != {"size", "sha256"}
            or type(record["size"]) is not int
            or not isinstance(record["sha256"], str)
            or not _HEX.fullmatch(record["sha256"])
        ):
            raise RecoveryError("Invalid manifest file record")
        if record != observed[name]:
            raise RecoveryError("Archive file size or hash mismatch")
    return manifest


def _restore_target(target: Path, live_roots: StorageRoots) -> Path:
    selected = _safe_real_directory(target)
    if any(_overlap(selected, path.resolve()) for path in live_roots.paths()):
        raise RecoveryError("Restore target overlaps configured live storage")
    if not selected.is_dir() or any(selected.iterdir()):
        raise RecoveryError("Restore requires an existing empty isolated target directory")
    return selected


def restore_backup(
    *,
    archive: Path,
    target: Path,
    database_url: str,
    live_database_url: str,
    live_roots: StorageRoots,
    services_stopped: bool,
    application_root: Path,
    postgres=None,
    limits: ArchiveLimits = ArchiveLimits(),
) -> dict[str, Any]:
    """Restore only into an empty isolated directory and dedicated empty database."""
    manifest = validate_archive(archive, limits=limits)
    destination = _restore_target(target, live_roots)
    boundary = postgres or PostgresTools()
    with offline_guard(
        live_roots, services_stopped=services_stopped, application_root=application_root
    ):
        # Recheck after acquiring locks. Nothing has been written to destination.
        _restore_target(destination, live_roots)
        with tempfile.TemporaryDirectory(prefix="rag-restore-") as temporary:
            staging = Path(temporary)
            # Revalidate this exact open stream before consuming it for extraction.
            # The private staging copy prevents archive replacement after validation.
            private_archive = staging / "validated.tar.gz"
            shutil.copyfile(archive, private_archive)
            os.chmod(private_archive, 0o600)
            validate_archive(private_archive, limits=limits)
            for name in ("uploads", "chroma", "research_runtime"):
                (staging / name).mkdir(mode=0o700)
            with tarfile.open(private_archive, "r:gz") as stream:
                for member in stream:
                    if member.name == "manifest.json":
                        continue
                    path = staging / member.name
                    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
                    with stream.extractfile(member) as source, path.open("xb") as output:
                        os.chmod(path, 0o600)
                        shutil.copyfileobj(source, output, 1024 * 1024)
            dump = staging / "database.dump"
            boundary.validate_dump(dump)
            boundary.ensure_empty(database_url, live_database_url)
            _restore_target(destination, live_roots)
            # DB restore is atomic; filesystem publication follows a successful DB
            # commit. A copy failure leaves only the isolated destination affected.
            boundary.restore(database_url, dump, destination / "uploads")
            os.chmod(destination, 0o700)
            for name in ("uploads", "chroma", "research_runtime"):
                shutil.copytree(staging / name, destination / name)
            if _active_service_pids(application_root):
                raise RecoveryError(
                    "A service started during restore; keep the isolated target offline"
                )
    return manifest


def _database_options(database_url: str) -> dict[str, Any]:
    try:
        url = make_url(database_url)
        if url.get_backend_name() != "postgresql" or not url.database or not url.username:
            raise ValueError
        if set(url.query) - {"host", "port", "sslmode", "connect_timeout"}:
            raise ValueError
        if any(not isinstance(value, str) for value in url.query.values()):
            raise ValueError
        options = {
            "host": url.query.get("host", url.host or "localhost"),
            "port": int(url.query.get("port", url.port or 5432)),
            "dbname": url.database,
            "user": url.username,
            "password": url.password or "",
            "connect_timeout": int(url.query.get("connect_timeout", "10")),
        }
        if "sslmode" in url.query:
            options["sslmode"] = url.query["sslmode"]
        if any(
            "\n" in str(value) or "\r" in str(value) or "\x00" in str(value)
            for value in options.values()
        ):
            raise ValueError
        if not 0 < options["port"] < 65536 or not 0 < options["connect_timeout"] <= 300:
            raise ValueError
        return options
    except (ValueError, TypeError):
        raise RecoveryError("Invalid PostgreSQL connection configuration") from None


def document_restore_paths(
    rows, available_uploads: Path, destination_uploads: Path
) -> list[tuple[str, Any]]:
    """Validate persisted basenames, then remap only documents.file_path."""
    changes = []
    for identifier, filename in rows:
        if (
            not isinstance(filename, str)
            or not filename
            or filename in {".", ".."}
            or "/" in filename
            or "\\" in filename
            or "\x00" in filename
            or len(str(destination_uploads / filename)) > 2048
        ):
            raise RecoveryError("Restored document has an unsafe stored file name")
        candidate = available_uploads / filename
        if candidate.is_symlink() or not candidate.is_file():
            raise RecoveryError("Restored document PDF is missing from the validated archive")
        changes.append((str(destination_uploads / filename), identifier))
    return changes


class PostgresTools:
    """No shell, connection URL in argv, inherited provider keys, or raw errors."""

    def __init__(self) -> None:
        self._approved_database: tuple[str, str] | None = None

    @staticmethod
    def _tool(name: str) -> str:
        executable = shutil.which(name)
        if executable is None:
            raise RecoveryError(f"Required PostgreSQL tool is not on PATH: {name}")
        return executable

    @contextmanager
    def _tool_connection(self, database_url: str):
        options = _database_options(database_url)
        with tempfile.TemporaryDirectory(prefix="rag-pgpass-") as temporary:
            passfile = Path(temporary) / "pgpass"

            def escape(value):
                return str(value).replace("\\", "\\\\").replace(":", "\\:")

            descriptor = os.open(passfile, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            with os.fdopen(descriptor, "w") as stream:
                # Unix socket paths match localhost in libpq's password lookup.
                host = "localhost" if str(options["host"]).startswith("/") else options["host"]
                stream.write(
                    ":".join(
                        escape(value)
                        for value in (
                            host,
                            options["port"],
                            options["dbname"],
                            options["user"],
                            options["password"],
                        )
                    )
                    + "\n"
                )
            environment = {
                name: os.environ[name]
                for name in ("PATH", "LANG", "LC_ALL", "TMPDIR", "SYSTEMROOT")
                if name in os.environ
            }
            environment.update(
                {"PGPASSFILE": str(passfile), "PGCONNECT_TIMEOUT": str(options["connect_timeout"])}
            )
            if "sslmode" in options:
                environment["PGSSLMODE"] = options["sslmode"]
            arguments = [
                "--host",
                str(options["host"]),
                "--port",
                str(options["port"]),
                "--username",
                options["user"],
                "--dbname",
                options["dbname"],
                "--no-password",
            ]
            yield arguments, environment

    @staticmethod
    def _run(arguments: list[str], *, environment: Mapping[str, str] | None = None) -> None:
        try:
            subprocess.run(
                arguments,
                env=environment,
                stdin=subprocess.DEVNULL,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                check=True,
                timeout=3600,
            )
        except (OSError, subprocess.SubprocessError):
            raise RecoveryError(
                "PostgreSQL operation failed; check tool versions, authentication and isolated target state"
            ) from None

    def dump(self, database_url: str, destination: Path) -> None:
        with self._tool_connection(database_url) as (arguments, environment):
            descriptor = os.open(destination, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            os.close(descriptor)
            self._run(
                [
                    self._tool("pg_dump"),
                    *arguments,
                    "--format=custom",
                    "--no-owner",
                    "--no-privileges",
                    "--file",
                    str(destination),
                ],
                environment=environment,
            )
            os.chmod(destination, 0o600)

    def validate_dump(self, dump: Path) -> None:
        # --list parses the TOC without connecting to any database.
        self._run(
            [self._tool("pg_restore"), "--list", str(dump)],
            environment={"PATH": os.environ.get("PATH", "")},
        )

    @staticmethod
    @contextmanager
    def _connect(database_url: str):
        import psycopg

        options = _database_options(database_url)
        try:
            with psycopg.connect(**options) as connection:
                yield connection
        except psycopg.Error:
            raise RecoveryError(
                "PostgreSQL validation or document path remapping failed; isolated target must remain offline"
            ) from None

    def ensure_empty(self, database_url: str, live_database_url: str) -> None:
        target = _database_options(database_url)
        live = _database_options(live_database_url)
        name = target["dbname"]
        # A different hostname spelling must never bypass the live database guard.
        if name == live["dbname"]:
            raise RecoveryError("Configured live database is never a restore target")
        if not re.fullmatch(r"[A-Za-z0-9_]+(?:_restore|_test)(?:_[A-Za-z0-9_]+)?", name):
            raise RecoveryError("Restore database must use a dedicated *_restore or *_test name")
        with self._connect(database_url) as connection:
            with connection.cursor() as cursor:
                cursor.execute(
                    "SELECT current_database(), (SELECT pg_get_userbyid(datdba) = current_user FROM pg_database WHERE datname = current_database())"
                )
                actual, owned = cursor.fetchone()
                if actual != name or not owned:
                    raise RecoveryError(
                        "Restore requires the named database owned by the connecting role"
                    )
                cursor.execute(
                    "SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND pid <> pg_backend_pid())"
                )
                if cursor.fetchone()[0]:
                    raise RecoveryError(
                        "Restore database has active connections; it must be dedicated and offline"
                    )
                cursor.execute("""
                    SELECT EXISTS (
                        SELECT 1 FROM pg_namespace n WHERE n.nspname !~ '^pg_' AND n.nspname NOT IN ('public', 'information_schema')
                        UNION ALL SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname !~ '^pg_' AND n.nspname <> 'information_schema'
                        UNION ALL SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname !~ '^pg_' AND n.nspname <> 'information_schema'
                        UNION ALL SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid=t.typnamespace WHERE n.nspname !~ '^pg_' AND n.nspname <> 'information_schema'
                        UNION ALL SELECT 1 FROM pg_extension WHERE extname <> 'plpgsql'
                        UNION ALL SELECT 1 FROM pg_event_trigger
                        UNION ALL SELECT 1 FROM pg_publication
                    )
                """)
                if cursor.fetchone()[0]:
                    raise RecoveryError(
                        "Restore database contains user objects; overwriting is refused"
                    )
        self._approved_database = database_url, live_database_url

    def restore(self, database_url: str, dump: Path, uploads: Path) -> None:
        if self._approved_database is None or self._approved_database[0] != database_url:
            raise RecoveryError(
                "Restore database must first pass dedicated empty database validation"
            )
        self.ensure_empty(*self._approved_database)
        with self._tool_connection(database_url) as (arguments, environment):
            self._run(
                [
                    self._tool("pg_restore"),
                    *arguments,
                    "--single-transaction",
                    "--exit-on-error",
                    "--no-owner",
                    "--no-privileges",
                    str(dump),
                ],
                environment=environment,
            )
        with self._connect(database_url) as connection:
            with connection.cursor() as cursor:
                cursor.execute("SELECT id, stored_file_name FROM public.documents")
                # The staging PDFs were validated before any DB writes. The final
                # upload paths are populated immediately after this transaction.
                changes = document_restore_paths(
                    cursor.fetchall(), dump.parent / "uploads", uploads
                )
                if changes:
                    cursor.executemany(
                        "UPDATE public.documents SET file_path = %s WHERE id = %s", changes
                    )


def read_database_url_file(path: Path) -> str:
    """Read a credential-bearing URL from an owner-only regular file."""
    absolute = path.absolute()
    if any(part.is_symlink() for part in (absolute, *absolute.parents)):
        raise RecoveryError("Database URL file must not contain symlinks")
    try:
        info = absolute.stat()
        if (
            not stat.S_ISREG(info.st_mode)
            or info.st_uid != os.getuid()
            or stat.S_IMODE(info.st_mode) != 0o600
            or info.st_size > 8192
        ):
            raise RecoveryError(
                "Database URL file must be private (0600), owner-owned and at most 8192 bytes"
            )
        value = absolute.read_text(encoding="utf-8").strip()
    except (OSError, UnicodeError):
        raise RecoveryError("Cannot read private database URL file") from None
    _database_options(value)
    return value
