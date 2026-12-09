"""Required environment variables are typed and secrets are redacted."""

import pytest
from pydantic import ValidationError
from app.core.config import Settings


def test_business_environment_is_loaded_without_exposing_keys(monkeypatch) -> None:
    monkeypatch.setenv("JWT_SECRET_KEY", "test-only-jwt-secret-12345678901234567890")
    monkeypatch.setenv("OPENAI_API_KEY", "test-only-openai-secret")
    monkeypatch.setenv("CORS_ORIGINS", '["http://localhost:5173"]')
    monkeypatch.setenv("LLM_TIMEOUT_SECONDS", "12")
    settings = Settings(_env_file=None)
    assert settings.llm_timeout_seconds == 12
    assert settings.cors_origins == ["http://localhost:5173"]
    assert settings.jwt_secret_key.get_secret_value().startswith("test-only")
    assert "test-only-openai-secret" not in repr(settings)
    assert "test-only-jwt-secret" not in repr(settings)
    assert "postgresql+psycopg://" not in repr(settings)


@pytest.mark.parametrize(
    "field,value",
    [
        ("llm_timeout_seconds", 0),
        ("llm_max_retries", 6),
        ("jwt_algorithm", "none"),
        ("jwt_access_token_expire_minutes", 0),
        ("max_upload_size_mb", 0),
    ],
)
def test_invalid_environment_limits_are_rejected(field, value) -> None:
    with pytest.raises(ValidationError):
        Settings(_env_file=None, **{field: value})
