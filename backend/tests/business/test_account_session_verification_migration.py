"""Session and verification migrations preserve identities and revoked sessions."""

import importlib.util
from pathlib import Path

import pytest
import sqlalchemy as sa
from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy.exc import IntegrityError


@pytest.fixture
def migration():
    path = (
        Path(__file__).parents[2]
        / "alembic/versions/b7d23c1f90a4_account_session_verification.py"
    )
    spec = importlib.util.spec_from_file_location("session_verification_migration", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@pytest.fixture
def legacy_connection(migration):
    engine = sa.create_engine("sqlite://")
    try:
        with engine.begin() as connection:
            connection.execute(
                sa.text(
                    "CREATE TABLE users ("
                    "id INTEGER PRIMARY KEY, email VARCHAR(320) NOT NULL UNIQUE, "
                    "password_hash VARCHAR(255), google_subject VARCHAR(255) UNIQUE, "
                    "role VARCHAR(20) NOT NULL, token_version INTEGER NOT NULL DEFAULT 0, "
                    "password_reset_token_hash VARCHAR(64) UNIQUE, "
                    "password_reset_expires_at DATETIME, password_reset_requested_at DATETIME, "
                    "CONSTRAINT user_has_login_method CHECK "
                    "(password_hash IS NOT NULL OR google_subject IS NOT NULL))"
                )
            )
            connection.execute(
                sa.text(
                    "INSERT INTO users VALUES "
                    "(1, 'admin@example.com', 'existing-argon2-hash', NULL, 'ADMIN', 0, "
                    "'existing-reset-hash', '2030-01-02 00:00:00', '2030-01-01 00:00:00'), "
                    "(2, 'google@example.com', NULL, 'google-sub', 'STUDENT', 3, NULL, NULL, NULL)"
                )
            )
            migration.op = Operations(MigrationContext.configure(connection))
            yield connection
    finally:
        engine.dispose()


def test_upgrade_preserves_legacy_credentials_and_leaves_new_fields_null(
    migration, legacy_connection
):
    migration.upgrade()

    assert sa.inspect(legacy_connection).get_table_names() == ["users"]
    assert legacy_connection.execute(sa.text("SELECT * FROM users ORDER BY id")).all() == [
        (
            1, "admin@example.com", "existing-argon2-hash", None, "ADMIN", 0,
            "existing-reset-hash", "2030-01-02 00:00:00", "2030-01-01 00:00:00",
            None, None, None, None, None,
        ),
        (
            2, "google@example.com", None, "google-sub", "STUDENT", 3, None, None, None,
            None, None, None, None, None,
        ),
    ]


def test_upgrade_prevents_two_accounts_sharing_a_verification_hash(migration, legacy_connection):
    migration.upgrade()
    legacy_connection.execute(
        sa.text("UPDATE users SET email_verification_token_hash = :digest WHERE id = 1"),
        {"digest": "a" * 64},
    )

    with pytest.raises(IntegrityError), legacy_connection.begin_nested():
        legacy_connection.execute(
            sa.text("UPDATE users SET email_verification_token_hash = :digest WHERE id = 2"),
            {"digest": "a" * 64},
        )

    assert legacy_connection.execute(
        sa.text("SELECT email_verification_token_hash FROM users ORDER BY id")
    ).all() == [("a" * 64,), (None,)]


@pytest.mark.parametrize("revocations", [sa.null(), None, []], ids=["sql-null", "json-null", "empty"])
def test_safe_downgrade_preserves_existing_credentials_and_token_versions(
    migration, legacy_connection, revocations
):
    migration.upgrade()
    users = sa.table("users", sa.column("revoked_access_tokens", sa.JSON()))
    legacy_connection.execute(users.update().values(revoked_access_tokens=revocations))
    legacy_connection.execute(
        sa.text("UPDATE users SET email_verified_at = '2030-01-01 00:00:00' WHERE id = 1")
    )

    migration.downgrade()

    assert legacy_connection.execute(sa.text("SELECT * FROM users ORDER BY id")).all() == [
        (
            1, "admin@example.com", "existing-argon2-hash", None, "ADMIN", 0,
            "existing-reset-hash", "2030-01-02 00:00:00", "2030-01-01 00:00:00",
        ),
        (2, "google@example.com", None, "google-sub", "STUDENT", 3, None, None, None),
    ]


@pytest.mark.parametrize(
    "revocations",
    [
        [{"token_sha256": "b" * 64, "expires_at": 4102444800}],
        [{"token_sha256": "b" * 64, "expires_at": 1}],
        [{"unexpected": "state"}],
        {},
        False,
    ],
    ids=["live-token", "expired-token", "malformed-entry", "malformed-object", "malformed-bool"],
)
def test_downgrade_refuses_to_discard_revocation_state(
    migration, legacy_connection, revocations
):
    migration.upgrade()
    users = sa.table(
        "users", sa.column("id", sa.Integer()), sa.column("revoked_access_tokens", sa.JSON())
    )
    legacy_connection.execute(
        users.update().where(users.c.id == 2).values(revoked_access_tokens=revocations)
    )
    rows_before = legacy_connection.execute(sa.text("SELECT * FROM users ORDER BY id")).all()
    constraints_before = sa.inspect(legacy_connection).get_unique_constraints("users")

    with pytest.raises(RuntimeError, match="revoked"):
        migration.downgrade()

    assert legacy_connection.execute(sa.text("SELECT * FROM users ORDER BY id")).all() == rows_before
    assert sa.inspect(legacy_connection).get_unique_constraints("users") == constraints_before
