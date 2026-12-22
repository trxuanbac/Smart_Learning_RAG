"""Offline backups of an existing production Compose deployment.

The host uses Python, Docker and (for encrypted publishing) the age CLI. The archive
helper runs inside the existing backend image, without its service environment
or network, and reuses the recovery archive format and validation.
"""

import argparse
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass, replace
from datetime import datetime, timezone
import fcntl
import json
import os
import re
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
from typing import Any, BinaryIO, Protocol


class DockerCommandRunner(Protocol):
    """Docker subprocess boundary; archive and filesystem operations stay real."""

    def run(self, arguments: list[str], *, stdout: BinaryIO | None = None) -> str:
        """Run one bounded Docker operation without forwarding private diagnostics."""
        ...


class ComposeBackupError(ValueError):
    """An operator-safe message without subprocess output or credentials."""


@dataclass(frozen=True)
class BackupConfiguration:
    compose_file: Path
    env_file: Path
    output: Path
    project: str = "smart-learning-rag-production"


class Docker:
    def run(self, arguments: list[str], *, stdout: BinaryIO | None = None) -> str:
        environment = {
            name: value
            for name, value in os.environ.items()
            if name
            in {
                "PATH",
                "HOME",
                "LANG",
                "LC_ALL",
                "TMPDIR",
                "DOCKER_HOST",
                "DOCKER_CONTEXT",
                "DOCKER_CONFIG",
                "DOCKER_TLS_VERIFY",
                "DOCKER_CERT_PATH",
            }
        }
        try:
            result = subprocess.run(
                arguments,
                env=environment,
                stdin=subprocess.DEVNULL,
                stdout=stdout if stdout is not None else subprocess.PIPE,
                stderr=subprocess.PIPE,
                check=True,
                timeout=3600,
            )
            return result.stdout.decode() if stdout is None else ""
        except (OSError, subprocess.SubprocessError, UnicodeError):
            raise ComposeBackupError(
                "Docker operation failed; check Docker access, image availability, disk space and service state"
            ) from None


_DESTINATIONS = {
    "uploads": "/app/data/uploads",
    "chroma": "/app/data/chroma",
    "research_runtime": "/app/data/research/runtime",
}
_WRITERS = ("gateway", "frontend", "backend")
_INSPECT = (
    '{"id":{{json .Id}},"labels":{{json .Config.Labels}},'
    '"running":{{json .State.Running}},"image":{{json .Image}},'
    '"mounts":{{json .Mounts}}}'
)


def _real_path(path: Path) -> Path:
    absolute = path.absolute()
    if any(parent.is_symlink() for parent in (absolute, *absolute.parents)):
        raise ComposeBackupError("Deployment and backup paths must not contain symlinks")
    if "," in str(absolute) or "\n" in str(absolute) or "\r" in str(absolute):
        raise ComposeBackupError("Deployment and backup paths contain unsupported characters")
    return absolute.resolve()


def _compose(configuration: BackupConfiguration) -> list[str]:
    return [
        "docker",
        "compose",
        "--project-name",
        configuration.project,
        "--env-file",
        str(configuration.env_file.absolute()),
        "-f",
        str(configuration.compose_file.absolute()),
    ]


def _check_files(configuration: BackupConfiguration) -> None:
    environment = _real_path(configuration.env_file)
    if (
        not environment.is_file()
        or environment.stat().st_uid != os.geteuid()
        or environment.stat().st_mode & 0o077
        or environment.stat().st_size > 1024 * 1024
    ):
        raise ComposeBackupError(
            "Use a private owner-only production env file owned by the current user"
        )
    if not _real_path(configuration.compose_file).is_file():
        raise ComposeBackupError("Production Compose file does not exist")
    output = _real_path(configuration.output)
    if output.exists():
        raise ComposeBackupError("Backup output already exists; overwriting is refused")
    if output in {environment, _real_path(configuration.compose_file)}:
        raise ComposeBackupError("Backup output must be separate from deployment configuration")
    if output.parent.exists() and (
        not output.parent.is_dir()
        or output.parent.stat().st_uid != os.geteuid()
        or output.parent.stat().st_mode & 0o077
    ):
        raise ComposeBackupError(
            "An existing backup directory must be private and owned by the current user"
        )
    if not configuration.project or any(
        character not in "abcdefghijklmnopqrstuvwxyz0123456789_-"
        for character in configuration.project
    ):
        raise ComposeBackupError("Invalid Compose project name")


def _inspect(docker: DockerCommandRunner, identifiers: list[str]) -> list[dict[str, Any]]:
    if not identifiers:
        return []
    try:
        return [
            json.loads(line)
            for line in docker.run(
                ["docker", "container", "inspect", "--format", _INSPECT, *identifiers]
            ).splitlines()
            if line.strip()
        ]
    except (ValueError, TypeError):
        raise ComposeBackupError("Docker returned invalid container metadata") from None


def _snapshot(configuration: BackupConfiguration, docker: DockerCommandRunner) -> dict[str, Any]:
    try:
        endpoint = json.loads(
            docker.run(
                [
                    "docker",
                    "context",
                    "inspect",
                    "--format",
                    "{{json .Endpoints.docker.Host}}",
                ]
            )
        )
        # Bind mounts below refer to this host's private directory. Reject remote
        # contexts, including an environment override of an otherwise local one.
        if not isinstance(endpoint, str) or not endpoint.startswith("unix://"):
            raise ComposeBackupError("Backup requires a local Unix-socket Docker context")
        if os.environ.get("DOCKER_HOST", "unix://").split(":", 1)[0] != "unix":
            raise ComposeBackupError("Backup requires a local Unix-socket Docker context")
        identifiers = docker.run([*_compose(configuration), "ps", "--all", "--quiet"]).split()
        containers = _inspect(docker, identifiers)
        services = {}
        for container in containers:
            labels = container["labels"] or {}
            service = labels.get("com.docker.compose.service")
            if labels.get("com.docker.compose.project") != configuration.project:
                raise ComposeBackupError(
                    "Container project labels do not match the selected deployment"
                )
            if service not in {"postgres", "office", *_WRITERS} or service in services:
                raise ComposeBackupError(
                    "Unknown or replicated Compose services require an explicit backup design"
                )
            services[service] = container
        if (
            "backend" not in services
            or "postgres" not in services
            or not services["postgres"]["running"]
        ):
            raise ComposeBackupError(
                "An existing backend container and a running PostgreSQL container are required"
            )
        volumes = {}
        for name, destination in _DESTINATIONS.items():
            selected = [
                item for item in services["backend"]["mounts"] if item["Destination"] == destination
            ]
            if len(selected) != 1 or selected[0]["Type"] != "volume" or not selected[0].get("Name"):
                raise ComposeBackupError(
                    "Backend storage must use the three expected named volumes"
                )
            volumes[name] = selected[0]["Name"]
        if len(set(volumes.values())) != 3:
            raise ComposeBackupError("Backend storage volumes must be distinct")
        result = {
            "project": configuration.project,
            "volumes": volumes,
            "running_writers": [
                name for name in _WRITERS if name in services and services[name]["running"]
            ],
            "services": services,
        }
        _assert_no_external_writers(docker, result)
        return result
    except (KeyError, TypeError, ValueError) as error:
        if isinstance(error, ComposeBackupError):
            raise
        raise ComposeBackupError("Docker returned incomplete deployment metadata") from None


def _assert_no_external_writers(docker: DockerCommandRunner, snapshot: dict[str, Any], *, stopped: bool = False) -> None:
    allowed = set() if stopped else {item["id"] for item in snapshot["services"].values()}
    names = set(snapshot["volumes"].values())
    running = docker.run(["docker", "ps", "--quiet"]).split()
    for container in _inspect(docker, running):
        if container["id"] not in allowed and any(
            mount.get("Type") == "volume" and mount.get("Name") in names and mount.get("RW")
            for mount in container["mounts"]
        ):
            raise ComposeBackupError(
                "A writer outside the stopped Compose services uses a storage volume"
            )


def _helper(image: str) -> list[str]:
    return [
        "docker",
        "run",
        "--rm",
        "--pull=never",
        "--network",
        "none",
        "--read-only",
        "--no-healthcheck",
        "--cap-drop",
        "ALL",
        "--security-opt",
        "no-new-privileges",
        "--user",
        "0:0",
        "--tmpfs",
        "/tmp:rw,noexec,nosuid,size=16m",
        "--entrypoint",
        "python",
        image,
        "-m",
        "app.operations.compose_backup",
    ]


@contextmanager
def _exclusive_backup(configuration: BackupConfiguration) -> Iterator[None]:
    lock = (
        _real_path(configuration.env_file).parent / f".compose-backup-{configuration.project}.lock"
    )
    descriptor = os.open(lock, os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
    with os.fdopen(descriptor, "a+b") as stream:
        if (
            os.fstat(stream.fileno()).st_uid != os.geteuid()
            or os.fstat(stream.fileno()).st_mode & 0o077
        ):
            raise ComposeBackupError("Backup lock must be private and owned by the current user")
        try:
            fcntl.flock(stream, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise ComposeBackupError("Another backup holds this deployment's backup lock") from None
        yield


def backup_compose(
    configuration: BackupConfiguration,
    *,
    docker: DockerCommandRunner | None = None,
    stop_services: bool = False,
    services_stopped: bool = False,
) -> dict[str, Any]:
    """Check by default; explicit acknowledgement is required to create a backup."""
    if stop_services and services_stopped:
        raise ComposeBackupError("Choose one downtime acknowledgement")
    _check_files(configuration)
    docker = docker or Docker()
    snapshot = _snapshot(configuration, docker)
    if not (stop_services or services_stopped):
        return snapshot
    if services_stopped and snapshot["running_writers"]:
        raise ComposeBackupError("Compose application services are still running")
    # Check that the deployed image includes this helper before any downtime.
    docker.run([*_helper(snapshot["services"]["backend"]["image"]), "--helper-check"])
    output = _real_path(configuration.output)
    directory = output.parent
    with _exclusive_backup(configuration):
        # Refresh under the lock so an earlier plan cannot select stale mounts.
        snapshot = _snapshot(configuration, docker)
        if services_stopped and snapshot["running_writers"]:
            raise ComposeBackupError("Compose application services are still running")
        directory.mkdir(parents=True, exist_ok=True, mode=0o700)
        os.chmod(directory, 0o700)
        if output.exists():
            raise ComposeBackupError("Backup output already exists; overwriting is refused")
        restart = snapshot["running_writers"] if stop_services else []
        succeeded = False
        published_identity = None
        try:
            if restart:
                # Record the restart set before the call: even a partial stop or
                # timeout must restore every originally running service.
                docker.run([*_compose(configuration), "stop", "--timeout", "60", *restart])
            current = _snapshot(configuration, docker)
            if (
                current["running_writers"]
                or current["volumes"] != snapshot["volumes"]
                or any(
                    current["services"][name]["id"] != snapshot["services"][name]["id"]
                    for name in ("backend", "postgres")
                )
            ):
                raise ComposeBackupError(
                    "Deployment changed or application writers are still running"
                )
            _assert_no_external_writers(docker, snapshot, stopped=True)
            with tempfile.TemporaryDirectory(prefix=".compose-backup-", dir=directory) as temporary:
                work = Path(temporary)
                dump = work / "database.dump"
                descriptor = os.open(dump, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
                with os.fdopen(descriptor, "wb") as stream:
                    docker.run(
                        [
                            "docker",
                            "exec",
                            snapshot["services"]["postgres"]["id"],
                            "sh",
                            "-ec",
                            'export PGPASSWORD="$POSTGRES_PASSWORD"; exec pg_dump --host=127.0.0.1 '
                            '--username="$POSTGRES_USER" --dbname="$POSTGRES_DB" --no-password '
                            "--format=custom --no-owner --no-privileges",
                        ],
                        stdout=stream,
                    )
                with dump.open("rb") as stream:
                    if stream.read(5) != b"PGDMP":
                        raise ComposeBackupError("PostgreSQL did not produce a custom-format dump")
                docker.run(
                    [
                        "docker",
                        "run",
                        "--rm",
                        "--pull=never",
                        "--network",
                        "none",
                        "--read-only",
                        "--cap-drop",
                        "ALL",
                        "--security-opt",
                        "no-new-privileges",
                        "--user",
                        "0:0",
                        "--cap-add",
                        "DAC_OVERRIDE",
                        "--mount",
                        f"type=bind,source={work},target=/backup,readonly",
                        "--entrypoint",
                        "pg_restore",
                        snapshot["services"]["postgres"]["image"],
                        "--list",
                        "/backup/database.dump",
                    ]
                )
                helper = _helper(snapshot["services"]["backend"]["image"])
                insertion = helper.index("--entrypoint")
                mounts = [
                    "--cap-add",
                    "DAC_OVERRIDE",
                    "--cap-add",
                    "CHOWN",
                    "--mount",
                    f"type=bind,source={work},target=/work",
                    "--mount",
                    f"type=bind,source={directory},target=/output",
                ]
                for name, volume in snapshot["volumes"].items():
                    mounts += [
                        "--mount",
                        f"type=volume,source={volume},target=/snapshot/{name},readonly,volume-nocopy",
                    ]
                docker.run(
                    [
                        *helper[:insertion],
                        *mounts,
                        *helper[insertion:],
                        "--archive-helper",
                        output.name,
                        str(os.geteuid()),
                        str(os.getegid()),
                    ]
                )
                if output.exists():
                    observed = output.lstat()
                    published_identity = (observed.st_dev, observed.st_ino)
                # Refuse an interrupted helper or a deployment that resumed while
                # it was hashing. Source hashes were validated by the helper.
                if not output.is_file() or output.is_symlink() or output.stat().st_mode & 0o077:
                    raise ComposeBackupError("Private validated archive was not published")
                current = _snapshot(configuration, docker)
                if current["running_writers"] or current["volumes"] != snapshot["volumes"]:
                    raise ComposeBackupError("A service started or storage changed during backup")
                _assert_no_external_writers(docker, snapshot, stopped=True)
                succeeded = True
        finally:
            if not succeeded and published_identity is not None and output.exists():
                observed = output.lstat()
                if (observed.st_dev, observed.st_ino) == published_identity:
                    output.unlink()
            failed_restart = False
            for service in reversed(restart):
                try:
                    docker.run([*_compose(configuration), "start", service])
                except ComposeBackupError:
                    failed_restart = True
            if failed_restart:
                raise ComposeBackupError(
                    "Some originally running services could not restart; inspect service state. "
                    + (
                        "The validated archive was kept"
                        if succeeded
                        else "The backup operation failed; validate any retained archive before use"
                    )
                ) from None
    return snapshot


def build_archive(
    *,
    source_directories: tuple[Path, Path, Path],
    dump: Path,
    work: Path,
    output: Path,
    owner: tuple[int, int],
) -> None:
    """Backend-image helper: copy read-only roots, reuse recovery archive logic."""
    from app.operations.offline_recovery import (
        RecoveryError,
        StorageRoots,
        _storage_files,
        create_backup,
        validate_archive,
    )

    class ExistingDump:
        def dump(self, database_url: str, destination: Path) -> None:
            shutil.copyfile(dump, destination)
            os.chmod(destination, 0o600)

        def validate_dump(self, candidate: Path) -> None:
            with candidate.open("rb") as stream:
                if stream.read(5) != b"PGDMP":
                    raise RecoveryError("Invalid prevalidated PostgreSQL dump")

    with tempfile.TemporaryDirectory(prefix="snapshot-", dir=work) as temporary:
        staging = Path(temporary)
        roots = StorageRoots(*(staging / name for name in _DESTINATIONS))
        for path in roots.paths():
            path.mkdir(mode=0o700)
        for name, source in _storage_files(StorageRoots(*source_directories)):
            destination = staging / name
            destination.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
            shutil.copyfile(source, destination)
            os.chmod(destination, 0o600)
        # Keep the archive's directory disjoint from the staging roots even when
        # /work and /output are bind mounts of nested paths on the same host.
        with tempfile.TemporaryDirectory(prefix=".publish-", dir=output.parent) as publishing:
            staged = Path(publishing) / output.name
            create_backup(
                roots=roots,
                database_url="",
                output=staged,
                backup_directory=Path(publishing),
                services_stopped=True,
                application_root=Path("/app"),
                postgres=ExistingDump(),
            )
            validate_archive(staged)
            os.chown(staged, *owner)
            # A hard link in this same output mount publishes atomically and
            # refuses an existing destination without replacing its contents.
            os.link(staged, output)


def encrypted_backup(
    configuration: BackupConfiguration, recipient_file: Path, *,
    stop_services: bool = False, services_stopped: bool = False,
) -> dict[str, Any]:
    """Stage a validated private snapshot, then publish only ciphertext."""
    _check_files(configuration)
    target = _real_path(configuration.output)
    if target.suffix != ".age":
        raise ComposeBackupError("Encrypted backup output must end in .age")
    key = _real_path(recipient_file)
    if (not key.is_file() or key.stat().st_size > 4096 or key.stat().st_uid != os.geteuid()
            or key.stat().st_mode & 0o022):
        raise ComposeBackupError("Use an owner-controlled age public recipient file")
    recipient = key.read_text(encoding="ascii").strip()
    if not re.fullmatch(r"age1(?:[a-z0-9]{58}|pq1[a-z0-9]{1000,4000})", recipient):
        raise ComposeBackupError("Expected one public age recipient")
    executable = shutil.which("age")
    if not executable:
        raise ComposeBackupError("Install age on the deployment host before backup")
    cmd = [executable, "-r", recipient]
    # Check the binary and recipient before any downtime, without private data.
    if subprocess.run(cmd, input=b"", capture_output=True, timeout=10).returncode:
        raise ComposeBackupError("age refused the configured recipient")
    if not (stop_services or services_stopped):
        return backup_compose(configuration)
    target.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    with tempfile.TemporaryDirectory(dir=target.parent, prefix=".private-") as temp:
        plain = Path(temp) / "snapshot.tar.gz"
        snapshot = backup_compose(
            replace(configuration, output=plain), stop_services=stop_services,
            services_stopped=services_stopped,
        )
        sealed = Path(temp) / "snapshot.age"
        with plain.open("rb") as source, os.fdopen(
            os.open(sealed, os.O_CREAT | os.O_WRONLY | os.O_EXCL, 0o600), "wb",
        ) as destination:
            result = subprocess.run(
                cmd, stdin=source, stdout=destination, stderr=subprocess.DEVNULL, timeout=3600,
            )
            if result.returncode or destination.tell() <= plain.stat().st_size:
                raise ComposeBackupError("Encryption failed; no backup published")
            os.fsync(destination.fileno())
        os.link(sealed, target)
    return snapshot


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Check or create a private offline backup of an existing production Compose deployment."
    )
    parser.add_argument("--compose-file", type=Path, default=Path("docker-compose.production.yml"))
    parser.add_argument("--env-file", type=Path, default=Path(".env.production"))
    parser.add_argument("--project", default="smart-learning-rag-production")
    parser.add_argument(
        "--output",
        type=Path,
        default=Path("backups")
        / f"production-{datetime.now(timezone.utc):%Y%m%dT%H%M%S%fZ}.tar.gz",
    )
    parser.add_argument("--age-recipient-file", type=Path, help="File containing one public age recipient")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--check", action="store_true", help="Read-only inspection (the default).")
    mode.add_argument(
        "--stop-services",
        action="store_true",
        help="Confirm external writers are stopped; authorize application downtime and restart only services originally running.",
    )
    mode.add_argument(
        "--services-stopped",
        action="store_true",
        help="Confirm all application and external writers are already stopped.",
    )
    parser.add_argument("--helper-check", action="store_true", help=argparse.SUPPRESS)
    parser.add_argument(
        "--archive-helper", nargs=3, metavar=("NAME", "UID", "GID"), help=argparse.SUPPRESS
    )
    arguments = parser.parse_args(argv)
    if arguments.output.suffix == ".age" and not arguments.age_recipient_file:
        parser.error("An .age output requires --age-recipient-file")
    if arguments.age_recipient_file and arguments.output.suffix != ".age":
        arguments.output = arguments.output.with_name(arguments.output.name + ".age")
    try:
        if arguments.helper_check:
            from app.operations.offline_recovery import create_backup, validate_archive  # noqa: F401

            return 0
        if arguments.archive_helper:
            name, uid, gid = arguments.archive_helper
            if Path(name).name != name or name in {"", ".", ".."}:
                raise ComposeBackupError("Invalid archive output name")
            build_archive(
                source_directories=tuple(Path("/snapshot") / name for name in _DESTINATIONS),
                dump=Path("/work/database.dump"),
                work=Path("/work"),
                output=Path("/output") / name,
                owner=(int(uid), int(gid)),
            )
            return 0
        configuration = BackupConfiguration(
            arguments.compose_file, arguments.env_file, arguments.output, arguments.project
        )
        mode_options = dict(stop_services=arguments.stop_services, services_stopped=arguments.services_stopped)
        if arguments.age_recipient_file:
            snapshot = encrypted_backup(configuration, arguments.age_recipient_file, **mode_options)
        else:
            snapshot = backup_compose(configuration, **mode_options)
        if arguments.stop_services or arguments.services_stopped:
            print(f"Private offline backup created: {configuration.output.absolute()}")
        else:
            print(
                json.dumps(
                    {key: snapshot[key] for key in ("project", "volumes", "running_writers")},
                    indent=2,
                )
            )
            print(
                "Check only. Use --stop-services for planned downtime, or --services-stopped after stopping every writer."
            )
        return 0
    except ComposeBackupError as error:
        print(f"Compose backup refused: {error}", file=sys.stderr)
    except Exception:
        print(
            "Compose backup failed; check private paths, disk space, Docker and service state. No raw tool output is shown.",
            file=sys.stderr,
        )
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
