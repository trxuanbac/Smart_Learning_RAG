"""Word source snapshots upgrade additively and compile without database access."""

import importlib.util
from io import StringIO
from pathlib import Path
from types import ModuleType

from alembic.config import Config
from alembic.migration import MigrationContext
from alembic.operations import Operations
from alembic.script import ScriptDirectory
from sqlalchemy import JSON, MetaData, Table, create_engine, inspect, select, text


BACKEND = Path(__file__).parents[2]
NEW_REVISIONS = (
    "e2c5b93a7d10_document_content_digest.py",
    "f6a81d902c37_answer_feedback.py",
    "a92d7ef403b1_word_source_segments.py",
)


def load_revision(filename: str) -> ModuleType:
    """Read one local migration without loading application settings or credentials."""
    path = BACKEND / "alembic/versions" / filename
    spec = importlib.util.spec_from_file_location(path.stem, path)
    assert spec is not None and spec.loader is not None
    migration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(migration)
    return migration


def test_word_source_snapshot_migration_preserves_legacy_rows_and_unicode_roundtrip() -> None:
    migration = load_revision(NEW_REVISIONS[-1])
    assert migration.down_revision == "f6a81d902c37"
    engine = create_engine("sqlite://")
    try:
        with engine.begin() as connection:
            connection.execute(text(
                "CREATE TABLE documents (id INTEGER PRIMARY KEY, uploader_id VARCHAR NOT NULL, "
                "visibility VARCHAR NOT NULL, subject_id VARCHAR, file_name VARCHAR NOT NULL, "
                "file_size BIGINT NOT NULL, processing_status VARCHAR NOT NULL, "
                "content_sha256 VARCHAR(64), updated_at VARCHAR NOT NULL)"
            ))
            connection.execute(text(
                "CREATE INDEX ix_documents_upload_digest ON documents "
                "(uploader_id, visibility, subject_id, content_sha256)"
            ))
            original_rows = [
                {"id": 1, "uploader_id": "owner", "visibility": "PRIVATE", "subject_id": None,
                 "file_name": "Giáo trình.docx", "file_size": 2048, "processing_status": "READY",
                 "content_sha256": "a" * 64, "updated_at": "2026-10-25T00:00:00+00:00"},
                {"id": 2, "uploader_id": "another-owner", "visibility": "SUBJECT", "subject_id": "it",
                 "file_name": "Networks.pdf", "file_size": 4096, "processing_status": "FAILED",
                 "content_sha256": None, "updated_at": "2026-10-24T00:00:00+00:00"},
            ]
            connection.execute(text(
                "INSERT INTO documents VALUES (:id, :uploader_id, :visibility, :subject_id, "
                ":file_name, :file_size, :processing_status, :content_sha256, :updated_at)"
            ), original_rows)
            old_columns = [column["name"] for column in inspect(connection).get_columns("documents")]
            old_indexes = inspect(connection).get_indexes("documents")
            old_values = connection.execute(text("SELECT * FROM documents ORDER BY id")).all()
            migration.op = Operations(MigrationContext.configure(connection))

            migration.upgrade()

            columns = inspect(connection).get_columns("documents")
            assert [column["name"] for column in columns] == old_columns + ["word_source_segments"]
            assert isinstance(columns[-1]["type"], JSON) and columns[-1]["nullable"] is True
            assert connection.execute(text(
                "SELECT count(*) FROM documents WHERE word_source_segments IS NULL"
            )).scalar_one() == 2
            table = Table("documents", MetaData(), autoload_with=connection)
            assert connection.execute(
                select(*(table.c[name] for name in old_columns)).order_by(table.c.id)
            ).all() == old_values

            segments = [
                {"segment_number": 1, "text": "Trí tuệ nhân tạo giữ nguyên dấu tiếng Việt."},
                {"segment_number": 2, "text": "Embedded image OCR: Đường truyền 100 Mbps.\nNetworks connect devices."},
            ]
            connection.execute(table.update().where(table.c.id == 1).values(word_source_segments=segments))
            assert connection.execute(
                select(table.c.word_source_segments).where(table.c.id == 1)
            ).scalar_one() == segments
            assert connection.execute(
                select(table.c.word_source_segments).where(table.c.id == 2)
            ).scalar_one() is None
            assert connection.execute(
                select(*(table.c[name] for name in old_columns)).order_by(table.c.id)
            ).all() == old_values

            migration.downgrade()

            assert [column["name"] for column in inspect(connection).get_columns("documents")] == old_columns
            assert inspect(connection).get_indexes("documents") == old_indexes
            assert inspect(connection).get_table_names() == ["documents"]
            assert connection.execute(text("SELECT * FROM documents ORDER BY id")).all() == old_values
    finally:
        engine.dispose()


def test_three_new_migrations_form_a_single_linear_head() -> None:
    scripts = ScriptDirectory.from_config(Config(str(BACKEND / "alembic.ini")))
    assert scripts.get_heads() == ["f31c84b76dae"]
    assert scripts.get_revision("f31c84b76dae").down_revision == "e9b42c1a8f31"
    assert scripts.get_revision("e9b42c1a8f31").down_revision == "a7c3e5f19b24"
    assert scripts.get_revision("a7c3e5f19b24").down_revision == "7d2e9a41c3b8"
    assert scripts.get_revision("7d2e9a41c3b8").down_revision == "1c7e4b92d5a0"
    assert scripts.get_revision("1c7e4b92d5a0").down_revision == "d3f71a2c9b60"
    assert scripts.get_revision("d3f71a2c9b60").down_revision == "c9e51b7d2a83"
    assert scripts.get_revision("c9e51b7d2a83").down_revision == "b7d23c1f90a4"
    assert scripts.get_revision("b7d23c1f90a4").down_revision == "a92d7ef403b1"
    expected_parent = "c4f8a1d92e70"
    for filename in NEW_REVISIONS:
        migration = load_revision(filename)
        assert migration.down_revision == expected_parent
        assert scripts.get_revision(migration.revision).down_revision == expected_parent
        expected_parent = migration.revision


def test_three_new_upgrades_compile_postgresql_sql_offline() -> None:
    """A dialect-only migration context has no engine, URL or live connection."""
    output = StringIO()
    context = MigrationContext.configure(
        dialect_name="postgresql", opts={"as_sql": True, "output_buffer": output},
    )
    for filename in NEW_REVISIONS:
        migration = load_revision(filename)
        migration.op = Operations(context)
        migration.upgrade()
    sql = output.getvalue()
    assert "ALTER TABLE documents ADD COLUMN content_sha256 VARCHAR(64);" in sql
    assert "CREATE INDEX ix_documents_upload_digest ON documents (uploader_id, visibility, subject_id, content_sha256);" in sql
    for name in ("feedback_rating", "feedback_reason", "feedback_note", "feedback_updated_at"):
        assert f"ALTER TABLE messages ADD COLUMN {name} " in sql
    assert "ALTER TABLE documents ADD COLUMN word_source_segments JSON;" in sql
    assert "DROP " not in sql and "DELETE " not in sql and "UPDATE " not in sql
    assert context.as_sql is True
