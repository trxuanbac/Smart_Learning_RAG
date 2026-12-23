"""Opt-in isolated Docker rehearsal; no published ports or provider credentials."""

import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tarfile
import time
import uuid

import pytest
import yaml

from app.operations.compose_backup import BackupConfiguration, backup_compose, encrypted_backup
from app.operations.offline_recovery import validate_archive


def test_actual_compose_backup_contains_restorable_postgresql_and_storage(tmp_path: Path) -> None:
    """Run real Docker/pg_dump and restore the dump in a separate disposable database."""
    if os.environ.get("RUN_DOCKER_OPERATION_TESTS") != "1":
        pytest.skip("Set RUN_DOCKER_OPERATION_TESTS=1 for the isolated Docker backup rehearsal")
    if not shutil.which("docker"):
        pytest.skip("Docker CLI unavailable")
    image = os.environ.get("BACKUP_TEST_BACKEND_IMAGE", "smart-learning-rag-production-check-backend:latest")
    subprocess.run(["docker", "image", "inspect", image], check=True, capture_output=True)
    subprocess.run(["docker", "image", "inspect", "postgres:18-alpine"], check=True, capture_output=True)
    project = "slr-backup-fixture-" + uuid.uuid4().hex[:10]
    private_env = tmp_path / ".env.production"
    private_env.write_text("POSTGRES_PASSWORD=synthetic-fixture-database-password\n")
    private_env.chmod(0o600)
    compose_file = tmp_path / "compose.yml"
    sleeping = {
        "image": image, "entrypoint": ["python", "-c", "import time; time.sleep(3600)"],
        "healthcheck": {"disable": True},
    }
    configuration = {
        "name": project,
        "services": {
            "postgres": {
                "image": "postgres:18-alpine",
                "environment": {"POSTGRES_DB": "smart_learning_rag", "POSTGRES_USER": "smart_learning_rag", "POSTGRES_PASSWORD": "${POSTGRES_PASSWORD}"},
                "volumes": ["pg:/var/lib/postgresql"],
                "healthcheck": {"test": ["CMD", "pg_isready", "-U", "smart_learning_rag"], "interval": "1s", "timeout": "3s", "retries": 60},
            },
            "backend": {
                **sleeping,
                "environment": {"APP_ENV": "test", "DATABASE_URL": "postgresql+psycopg://smart_learning_rag:${POSTGRES_PASSWORD}@postgres:5432/smart_learning_rag"},
                "volumes": ["uploads:/app/data/uploads", "chroma:/app/data/chroma", "research:/app/data/research/runtime", "ocr:/app/data/ocr"],
                "depends_on": {"postgres": {"condition": "service_healthy"}},
            },
            "frontend": sleeping,
            "gateway": sleeping,
        },
        "volumes": {name: {} for name in ("pg", "uploads", "chroma", "research", "ocr")},
        "networks": {"default": {"internal": True}},
    }
    compose_file.write_text(yaml.safe_dump(configuration))
    base = ["docker", "compose", "--project-name", project, "--env-file", str(private_env), "-f", str(compose_file)]

    def run(arguments: list[str], *, data: bytes | None = None) -> bytes:
        result = subprocess.run(arguments, input=data, capture_output=True, timeout=120)
        assert result.returncode == 0, result.stderr.decode(errors="replace")
        return result.stdout

    try:
        # backend depends on postgres:service_healthy; the sleeping writer
        # fixtures intentionally have no application healthcheck.
        run([*base, "up", "-d"])
        run([*base, "exec", "-T", "backend", "python", "-m", "alembic", "upgrade", "head"])
        run([*base, "exec", "-T", "postgres", "psql", "-U", "smart_learning_rag", "-d", "smart_learning_rag", "-c",
             "INSERT INTO majors (id,code,name) VALUES ('10000000-0000-0000-0000-000000000001','FIXTURE','Docker recovery fixture');"])
        seed = """from pathlib import Path
Path('/app/data/uploads/fixture.pdf').write_bytes(b'%PDF-1.7 synthetic fixture')
Path('/app/data/chroma/fixture-index.txt').write_text('synthetic vector storage')
Path('/app/data/research/runtime/fixture.json').write_text('{"fixture":true}')
Path('/app/data/ocr/write-probe.txt').write_text('nonroot writable')
"""
        run([*base, "exec", "-T", "backend", "python", "-c", seed])
        backup = BackupConfiguration(compose_file, private_env, tmp_path / "backups" / "fixture.tar.gz", project)
        plan = backup_compose(backup)
        assert set(plan["running_writers"]) == {"backend", "frontend", "gateway"}
        def table_names(database):
            return run([*base, "exec", "-T", "postgres", "psql", "-U", "smart_learning_rag", "-d", database,
                        "-At", "-c", "SELECT table_name FROM information_schema.tables WHERE table_schema='public' "
                        "AND table_name <> 'alembic_version' ORDER BY table_name;"]).splitlines()

        original_tables = table_names("smart_learning_rag")
        assert b"majors" in original_tables
        started = time.monotonic()
        if shutil.which("age") and shutil.which("age-keygen"):
            identity = tmp_path / "fixture.agekey"
            recipient = tmp_path / "recipient.txt"
            run(["age-keygen", "-o", str(identity)])
            run(["age-keygen", "-y", "-o", str(recipient), str(identity)])
            recipient.chmod(0o600)
            sealed = BackupConfiguration(compose_file, private_env, backup.output.with_suffix(".gz.age"), project)
            encrypted_backup(sealed, recipient, stop_services=True)
            assert not backup.output.exists()
            run(["age", "-d", "-i", str(identity), "-o", str(backup.output), str(sealed.output)])
            backup.output.chmod(0o600)
        else:
            backup_compose(backup, stop_services=True)
        manifest = validate_archive(backup.output)
        assert {"database.dump", "uploads/fixture.pdf", "chroma/fixture-index.txt", "research_runtime/fixture.json"} == set(manifest["files"])
        after = backup_compose(BackupConfiguration(compose_file, private_env, tmp_path / "backups" / "next.tar.gz", project))
        assert set(after["running_writers"]) == {"backend", "frontend", "gateway"}
        with tarfile.open(backup.output) as archive:
            pdf = archive.extractfile("uploads/fixture.pdf").read()
            dump = archive.extractfile("database.dump").read()
        assert hashlib.sha256(pdf).hexdigest() == hashlib.sha256(b"%PDF-1.7 synthetic fixture").hexdigest()
        run([*base, "exec", "-T", "postgres", "createdb", "-U", "smart_learning_rag", "smart_learning_rag_restore"])
        run([*base, "exec", "-T", "postgres", "pg_restore", "-U", "smart_learning_rag", "-d", "smart_learning_rag_restore", "--single-transaction", "--exit-on-error", "--no-owner", "--no-privileges"], data=dump)
        restored = run([*base, "exec", "-T", "postgres", "psql", "-U", "smart_learning_rag", "-d", "smart_learning_rag_restore", "-At", "-c", "SELECT code FROM majors;"])
        assert restored.strip() == b"FIXTURE"
        assert table_names("smart_learning_rag_restore") == original_tables
        print(json.dumps({"real_compose_backup": "passed", "restored_business_tables": len(original_tables), "payload_files": len(manifest["files"]), "writers_resumed": 3, "elapsed_seconds": round(time.monotonic() - started, 2), "external_llm_calls": 0}))
    finally:
        # Only this uniquely named synthetic project is ever removed.
        subprocess.run([*base, "down", "--volumes", "--remove-orphans"], capture_output=True, timeout=90)
