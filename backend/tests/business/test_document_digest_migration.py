"""Digest lookup metadata upgrades and rolls back without changing legacy rows."""

import importlib.util
from pathlib import Path

from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import create_engine, inspect, text


def test_document_digest_migration_preserves_legacy_rows_and_rolls_back():
    path = Path(__file__).parents[2] / "alembic/versions/e2c5b93a7d10_document_content_digest.py"
    spec = importlib.util.spec_from_file_location("document_digest_migration", path)
    migration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(migration)
    engine = create_engine("sqlite://")
    with engine.begin() as connection:
        connection.execute(text(
            "CREATE TABLE documents (id INTEGER PRIMARY KEY, uploader_id VARCHAR NOT NULL, "
            "visibility VARCHAR NOT NULL, subject_id VARCHAR, file_name VARCHAR NOT NULL)"
        ))
        connection.execute(text("INSERT INTO documents VALUES (1, 'owner', 'PRIVATE', NULL, 'original.docx')"))
        migration.op = Operations(MigrationContext.configure(connection))
        migration.upgrade()
        assert connection.execute(text("SELECT * FROM documents")).all() == [
            (1, "owner", "PRIVATE", None, "original.docx", None)
        ]
        indexes = inspect(connection).get_indexes("documents")
        assert indexes == [{
            "name": "ix_documents_upload_digest",
            "column_names": ["uploader_id", "visibility", "subject_id", "content_sha256"],
            "unique": 0, "dialect_options": {},
        }]
        migration.downgrade()
        assert connection.execute(text("SELECT * FROM documents")).all() == [
            (1, "owner", "PRIVATE", None, "original.docx")
        ]
    engine.dispose()
