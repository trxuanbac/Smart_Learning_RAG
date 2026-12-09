"""Additive migration preserves terminal legacy state and supports rollback."""

import importlib.util
from pathlib import Path

from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import create_engine, text


def test_processing_metadata_migration_preserves_legacy_ready_rows():
    path = Path(__file__).parents[2] / "alembic/versions/67ad48c12ef0_document_processing_metadata.py"
    spec = importlib.util.spec_from_file_location("processing_migration", path)
    migration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(migration)
    engine = create_engine("sqlite://")
    with engine.begin() as connection:
        connection.execute(text("CREATE TABLE documents (id INTEGER PRIMARY KEY, processing_status VARCHAR NOT NULL)"))
        connection.execute(text("INSERT INTO documents VALUES (1, 'READY'), (2, 'PROCESSING')"))
        migration.op = Operations(MigrationContext.configure(connection))
        migration.upgrade()
        rows = connection.execute(text("SELECT processing_status, processing_stage, processing_error, processing_attempts FROM documents ORDER BY id")).all()
        assert rows == [("READY", None, None, 0), ("PROCESSING", None, None, 0)]
        migration.downgrade()
        assert connection.execute(text("SELECT * FROM documents ORDER BY id")).all() == [(1, "READY"), (2, "PROCESSING")]
    engine.dispose()
