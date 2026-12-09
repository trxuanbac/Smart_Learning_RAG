"""Development data is explicit, idempotent and never promotes existing accounts."""

from sqlalchemy import select
import pytest
from app.core.config import Settings
from app.core.enums import UserRole
from app.core.exceptions import ConfigurationError, ConflictError
from app.models import User, Major, Subject
from scripts.seed_dev_data import seed_dev_data


def test_seed_creates_three_roles_and_is_idempotent(db) -> None:
    settings = Settings(
        _env_file=None,
        app_env="development",
        dev_seed_password="Test-seed-password-123!",
    )
    seed_dev_data(db, settings)
    users = list(db.scalars(select(User)))
    assert {user.role for user in users} == set(UserRole)
    hashes = {user.email: user.password_hash for user in users}
    seed_dev_data(db, settings)
    assert len(list(db.scalars(select(User)))) == 3
    assert len(list(db.scalars(select(Major)))) == 2
    assert len(list(db.scalars(select(Subject)))) == 3
    assert {
        user.email: user.password_hash for user in db.scalars(select(User))
    } == hashes


def test_seed_rejects_production_and_missing_password(db) -> None:
    for settings in (
        Settings(_env_file=None, app_env="production"),
        Settings(_env_file=None, app_env="development", dev_seed_password=""),
    ):
        with pytest.raises(ConfigurationError):
            seed_dev_data(db, settings)
    assert list(db.scalars(select(User))) == []


def test_seed_cannot_promote_pre_registered_admin_email(db) -> None:
    db.add(
        User(
            full_name="Existing",
            email="admin@example.com",
            password_hash="hash",
            role=UserRole.STUDENT,
        )
    )
    db.commit()
    with pytest.raises(ConflictError):
        seed_dev_data(
            db,
            Settings(
                _env_file=None,
                app_env="development",
                dev_seed_password="Test-seed-password-123!",
            ),
        )
    assert db.scalar(select(User)).role == UserRole.STUDENT
