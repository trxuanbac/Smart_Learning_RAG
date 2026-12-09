"""Google login extends users without erasing legacy accounts or login methods."""

import importlib.util
from pathlib import Path

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.exc import IntegrityError


def migration_module():
    path = Path(__file__).parents[2] / "alembic/versions/8b13f6a29c40_google_sign_in.py"
    assert path.exists(), "Google authentication requires a data-preserving migration"
    spec = importlib.util.spec_from_file_location("google_migration", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def legacy_users(connection):
    connection.execute(
        text(
            "CREATE TABLE users (id INTEGER PRIMARY KEY, email VARCHAR(320) NOT NULL UNIQUE, password_hash VARCHAR(255) NOT NULL, role VARCHAR(20) NOT NULL)"
        )
    )
    connection.execute(
        text("INSERT INTO users VALUES (1, 'admin@example.com', 'existing-argon2-hash', 'ADMIN')")
    )


def test_upgrade_and_rollback_preserve_legacy_credentials():
    migration = migration_module()
    assert migration.down_revision == "67ad48c12ef0"
    engine = create_engine("sqlite://")
    with engine.begin() as connection:
        legacy_users(connection)
        migration.op = Operations(MigrationContext.configure(connection))
        migration.upgrade()
        assert connection.execute(text("SELECT * FROM users")).all() == [
            (1, "admin@example.com", "existing-argon2-hash", "ADMIN", None)
        ]
        assert inspect(connection).get_table_names() == ["users"]
        migration.downgrade()
        assert connection.execute(text("SELECT * FROM users")).all() == [
            (1, "admin@example.com", "existing-argon2-hash", "ADMIN")
        ]
    engine.dispose()


def test_unique_subject_constraint_and_downgrade_guard():
    migration = migration_module()
    engine = create_engine("sqlite://")
    with engine.begin() as connection:
        legacy_users(connection)
        migration.op = Operations(MigrationContext.configure(connection))
        migration.upgrade()
        connection.execute(
            text(
                "INSERT INTO users VALUES (2, 'google@example.com', NULL, 'STUDENT', 'google-sub')"
            )
        )
        with connection.begin_nested():
            with pytest.raises(IntegrityError):
                connection.execute(
                    text(
                        "INSERT INTO users VALUES (3, 'other@example.com', NULL, 'STUDENT', 'google-sub')"
                    )
                )
        with connection.begin_nested():
            with pytest.raises(IntegrityError):
                connection.execute(
                    text(
                        "INSERT INTO users VALUES (4, 'missing@example.com', NULL, 'STUDENT', NULL)"
                    )
                )
        with pytest.raises(RuntimeError, match="Google"):
            migration.downgrade()
        assert (
            connection.execute(text("SELECT google_subject FROM users WHERE id=2")).scalar_one()
            == "google-sub"
        )
    engine.dispose()
