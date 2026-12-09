"""The additive feedback migration preserves existing answer rows and the fixed tables."""

import importlib.util
from pathlib import Path

from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import create_engine, inspect, text


def test_feedback_migration_preserves_existing_messages_and_can_roll_back():
    path = Path(__file__).parents[2] / "alembic/versions/f6a81d902c37_answer_feedback.py"
    spec = importlib.util.spec_from_file_location("answer_feedback_migration", path)
    migration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(migration)
    assert migration.down_revision == "e2c5b93a7d10"
    engine = create_engine("sqlite://")
    with engine.begin() as connection:
        connection.execute(
            text("CREATE TABLE messages (id TEXT PRIMARY KEY, content TEXT NOT NULL)")
        )
        connection.execute(text("INSERT INTO messages VALUES ('old-answer', 'Dữ liệu cũ: 2026')"))
        migration.op = Operations(MigrationContext.configure(connection))
        migration.upgrade()
        assert inspect(connection).get_table_names() == ["messages"]
        assert connection.execute(
            text(
                "SELECT content, feedback_rating, feedback_reason, feedback_note, feedback_updated_at FROM messages"
            )
        ).one() == ("Dữ liệu cũ: 2026", None, None, None, None)
        connection.execute(text("UPDATE messages SET feedback_rating = 'HELPFUL'"))
        migration.downgrade()
        assert {column["name"] for column in inspect(connection).get_columns("messages")} == {
            "id",
            "content",
        }
        assert (
            connection.execute(text("SELECT content FROM messages")).scalar_one()
            == "Dữ liệu cũ: 2026"
        )
    engine.dispose()
