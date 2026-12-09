"""Command-line composition without loading models or calling provider APIs."""

import argparse
from datetime import datetime, timezone
import hashlib
from pathlib import Path
import sys

from app.core.config import BACKEND_DIR, get_settings
from app.operations.offline_recovery import (
    RecoveryError,
    StorageRoots,
    create_backup,
    read_database_url_file,
    restore_backup,
)


def main(operation: str, argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description=(
            "Create a private offline PostgreSQL/storage backup."
            if operation == "backup"
            else "Restore a trusted archive into empty isolated storage and a dedicated empty PostgreSQL database."
        )
    )
    parser.add_argument(
        "--services-stopped",
        action="store_true",
        required=True,
        help="Confirm all API, document/research workers and other storage writers are stopped; keep PostgreSQL running.",
    )
    if operation == "backup":
        parser.add_argument(
            "--output", type=Path, help="New archive path directly inside backend/data/backups."
        )
    else:
        parser.add_argument("archive", type=Path)
        parser.add_argument(
            "--target-directory",
            required=True,
            type=Path,
            help="Existing empty directory disjoint from live storage.",
        )
        parser.add_argument(
            "--database-url-file",
            required=True,
            type=Path,
            help="Private 0600 file with a dedicated *_restore or *_test PostgreSQL URL.",
        )
    arguments = parser.parse_args(argv)
    try:
        configuration = get_settings()
        roots = StorageRoots(
            configuration.upload_directory,
            configuration.chroma_persist_directory,
            configuration.research_storage_path,
        )
        if operation == "backup":
            directory = BACKEND_DIR / "data/backups"
            output = (
                arguments.output
                or directory / f"offline-{datetime.now(timezone.utc):%Y%m%dT%H%M%S%fZ}.tar.gz"
            )
            public_names = (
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
            )
            provenance = {name: getattr(configuration, name) for name in public_names}
            provenance["source_sha256"] = {
                f"backend/{name}": hashlib.sha256((BACKEND_DIR / name).read_bytes()).hexdigest()
                for name in ("app/core/config.py", "app/models/document.py")
            }
            completed = create_backup(
                roots=roots,
                database_url=configuration.database_url,
                output=output,
                backup_directory=directory,
                services_stopped=arguments.services_stopped,
                application_root=BACKEND_DIR,
                provenance=provenance,
            )
            print(f"Private offline backup created: {completed}")
        else:
            restore_backup(
                archive=arguments.archive,
                target=arguments.target_directory,
                database_url=read_database_url_file(arguments.database_url_file),
                live_database_url=configuration.database_url,
                live_roots=roots,
                services_stopped=arguments.services_stopped,
                application_root=BACKEND_DIR,
            )
            print(
                "Isolated restoration completed. Verify the isolated application before any cutover."
            )
        return 0
    except RecoveryError as error:
        print(f"Recovery refused: {error}", file=sys.stderr)
    except Exception:
        # Configuration, filesystem and dependency errors can contain private
        # values. Deliberately omit exception text and traceback at this boundary.
        print(
            "Recovery failed. Check configuration, private file permissions and available disk space; keep isolated targets offline.",
            file=sys.stderr,
        )
    return 1
