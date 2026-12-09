"""Bounds and transport settings for optional recovery and long summaries."""

import pytest
from pydantic import ValidationError

from app.core.config import Settings
from app.core.exceptions import ConfigurationError


def test_recovery_defaults_are_disabled_and_credentials_are_secret() -> None:
    settings = Settings(_env_file=None, smtp_password="synthetic-private-smtp-password")
    assert settings.smtp_host == ""
    assert settings.smtp_starttls is True
    assert settings.password_reset_token_minutes == 30
    assert "synthetic-private-smtp-password" not in repr(settings)


@pytest.mark.parametrize("overrides", [
    {"smtp_port": 0}, {"smtp_port": 65536}, {"smtp_timeout_seconds": 0},
    {"smtp_ssl": True, "smtp_starttls": True},
    {"smtp_from_email": "a@example.com\r\nBcc: another@example.com"},
    {"frontend_base_url": "javascript:alert(1)"},
    {"frontend_base_url": "https://user:password@study.example.com"},
    {"frontend_base_url": "https://study.example.com/path?next=evil"},
    {"password_reset_token_minutes": 0}, {"password_reset_cooldown_seconds": 0},
    {"rag_summary_max_total_characters": 0}, {"rag_summary_batch_characters": 0},
    {"rag_summary_max_batches": 0}, {"rag_summary_max_output_characters": 0},
])
def test_invalid_learning_settings_are_rejected(overrides: dict[str, object]) -> None:
    with pytest.raises(ValidationError):
        Settings(_env_file=None, **overrides)


def test_production_recovery_requires_secure_transport_and_https_origin() -> None:
    common = dict(
        app_env="production", jwt_secret_key="x" * 48,
        database_url="postgresql+psycopg://app:synthetic-password@postgres/app",
        cors_origins=["https://study.university.vn"],
        smtp_host="smtp.university.vn", smtp_from_email="no-reply@university.vn",
    )
    for overrides in (
        {"smtp_starttls": False, "smtp_ssl": False, "frontend_base_url": "https://study.university.vn"},
        {"frontend_base_url": "http://localhost:5173"},
    ):
        with pytest.raises(ConfigurationError):
            Settings(_env_file=None, **common, **overrides).validate_production()
    Settings(_env_file=None, **common, frontend_base_url="https://study.university.vn").validate_production()
