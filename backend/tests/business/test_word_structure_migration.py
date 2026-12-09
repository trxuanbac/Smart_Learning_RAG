"""The structure migration is additive and only runs against isolated fixtures."""

from io import StringIO

from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import JSON, MetaData, Table, create_engine, inspect, select, text

from tests.business.test_word_source_snapshot_migration import load_revision

REVISION = "c9e51b7d2a83_word_structure.py"


def test_structure_migration_keeps_legacy_rows_null_and_preserves_every_existing_value():
    migration = load_revision(REVISION)
    assert migration.down_revision == "b7d23c1f90a4"
    engine = create_engine("sqlite://")
    try:
        with engine.begin() as connection:
            connection.execute(
                text(
                    "CREATE TABLE documents (id INTEGER PRIMARY KEY, file_name VARCHAR NOT NULL, "
                    "processing_status VARCHAR NOT NULL, content_sha256 VARCHAR(64), "
                    "word_source_segments JSON, updated_at VARCHAR NOT NULL)"
                )
            )
            connection.execute(
                text(
                    "INSERT INTO documents VALUES (1, 'Giáo trình.docx', 'READY', NULL, NULL, '2026-10-25'), "
                    "(2, 'Networks.pdf', 'FAILED', NULL, NULL, '2026-10-24')"
                )
            )
            old_rows = connection.execute(text("SELECT * FROM documents ORDER BY id")).all()
            old_columns = [
                column["name"] for column in inspect(connection).get_columns("documents")
            ]
            migration.op = Operations(MigrationContext.configure(connection))
            migration.upgrade()
            columns = inspect(connection).get_columns("documents")
            assert [column["name"] for column in columns] == old_columns + ["word_structure"]
            assert isinstance(columns[-1]["type"], JSON)
            assert columns[-1]["nullable"] is True
            assert (
                connection.execute(
                    text("SELECT count(*) FROM documents WHERE word_structure IS NULL")
                ).scalar_one()
                == 2
            )
            table = Table("documents", MetaData(), autoload_with=connection)
            structure = {
                "document_name": "Giáo trình.docx",
                "heading_path": ["Khái niệm", "Networks"],
            }
            connection.execute(
                table.update().where(table.c.id == 1).values(word_structure=structure)
            )
            assert (
                connection.execute(
                    select(table.c.word_structure).where(table.c.id == 1)
                ).scalar_one()
                == structure
            )
            assert (
                connection.execute(
                    select(*(table.c[name] for name in old_columns)).order_by(table.c.id)
                ).all()
                == old_rows
            )
            migration.downgrade()
            assert [
                column["name"] for column in inspect(connection).get_columns("documents")
            ] == old_columns
            assert connection.execute(text("SELECT * FROM documents ORDER BY id")).all() == old_rows
    finally:
        engine.dispose()


def test_structure_upgrade_compiles_postgresql_add_column_without_backfill():
    migration = load_revision(REVISION)
    output = StringIO()
    context = MigrationContext.configure(
        dialect_name="postgresql",
        opts={"as_sql": True, "output_buffer": output},
    )
    migration.op = Operations(context)
    migration.upgrade()
    sql = output.getvalue()
    assert "ALTER TABLE documents ADD COLUMN word_structure JSON;" in sql
    assert all(
        operation not in sql for operation in ("UPDATE ", "DELETE ", "DROP ", "CREATE TABLE")
    )
