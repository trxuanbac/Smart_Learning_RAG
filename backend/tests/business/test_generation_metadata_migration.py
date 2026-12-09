"""Only isolated additive migration operations; historical message text survives."""

from io import StringIO
from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import create_engine, inspect, text
from tests.business.test_word_source_snapshot_migration import load_revision


def test_generation_metadata_preserves_legacy_rows_and_eight_table_contract():
    migration = load_revision("d3f71a2c9b60_generation_metadata.py")
    assert migration.down_revision == "c9e51b7d2a83"
    engine = create_engine("sqlite://")
    with engine.begin() as connection:
        connection.execute(
            text("CREATE TABLE messages (id INTEGER PRIMARY KEY, content TEXT NOT NULL)")
        )
        connection.execute(text("INSERT INTO messages VALUES (1, 'Nội dung gốc')"))
        migration.op = Operations(MigrationContext.configure(connection))
        migration.upgrade()
        assert connection.execute(
            text("SELECT content, generation_metadata FROM messages")
        ).one() == ("Nội dung gốc", None)
        assert inspect(connection).get_table_names() == ["messages"]
        migration.downgrade()
        assert connection.execute(text("SELECT * FROM messages")).one() == (1, "Nội dung gốc")
    engine.dispose()


def test_generation_metadata_postgresql_sql_has_no_backfill():
    migration = load_revision("d3f71a2c9b60_generation_metadata.py")
    output = StringIO()
    migration.op = Operations(
        MigrationContext.configure(
            dialect_name="postgresql", opts={"as_sql": True, "output_buffer": output}
        )
    )
    migration.upgrade()
    assert "ALTER TABLE messages ADD COLUMN generation_metadata JSON;" in output.getvalue()
    assert all(word not in output.getvalue() for word in ("UPDATE", "DELETE", "CREATE TABLE"))
