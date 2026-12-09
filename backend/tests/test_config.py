"""Validate the environment configuration boundary."""

from pathlib import Path

import pytest
from pydantic import ValidationError

from app.core.config import Settings, get_settings
from app.core.exceptions import ConfigurationError


@pytest.fixture(autouse=True)
def clean_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    """Keep local environment settings out of configuration tests."""
    for name in (
        "APP_NAME", "APP_ENV", "API_V1_PREFIX", "LOG_LEVEL",
        "EMBEDDING_MODEL_NAME", "EMBEDDING_BATCH_SIZE", "EMBEDDING_CACHE_DIR",
        "CHROMA_PERSIST_DIRECTORY", "LLM_PROVIDER", "GEMINI_API_KEY", "OPENAI_API_KEY",
        "GEMINI_THINKING_LEVEL",
    ):
        monkeypatch.delenv(name, raising=False)
    get_settings.cache_clear()


def test_environment_overrides_dotenv(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    env_file = tmp_path / ".env"
    env_file.write_text(
        "APP_ENV=production\nLOG_LEVEL=WARNING\nEMBEDDING_MODEL_NAME=dotenv-model\n",
        encoding="utf-8",
    )
    monkeypatch.setenv("LOG_LEVEL", "DEBUG")
    monkeypatch.setenv("EMBEDDING_MODEL_NAME", "environment-model")
    settings = Settings(_env_file=env_file)
    assert settings.app_env == "production"
    assert settings.log_level == "DEBUG"
    assert settings.embedding_model_name == "environment-model"


def test_relative_model_cache_is_anchored_to_backend(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path,
) -> None:
    monkeypatch.chdir(tmp_path)
    settings = Settings(_env_file=None, embedding_cache_dir=Path("data/test-models"))
    assert settings.embedding_cache_dir == Path(__file__).resolve().parents[1] / "data/test-models"


def test_relative_chroma_storage_is_anchored_to_backend(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path,
) -> None:
    monkeypatch.chdir(tmp_path)
    settings = Settings(_env_file=None, chroma_persist_directory=Path("data/test-chroma"))
    assert settings.chroma_persist_directory == Path(__file__).resolve().parents[1] / "data/test-chroma"


@pytest.mark.parametrize(
    ("name", "value"),
    [
        ("API_V1_PREFIX", "/api/v2"), ("LOG_LEVEL", "INVALID"), ("APP_ENV", "unknown"),
        ("EMBEDDING_MODEL_NAME", ""), ("EMBEDDING_MODEL_NAME", "   "),
        ("EMBEDDING_BATCH_SIZE", "0"), ("EMBEDDING_BATCH_SIZE", "-1"),
    ],
)
def test_invalid_environment_is_rejected(
    monkeypatch: pytest.MonkeyPatch, name: str, value: str
) -> None:
    monkeypatch.setenv(name, value)
    with pytest.raises(ValidationError):
        Settings(_env_file=None)


def test_settings_file_does_not_depend_on_working_directory(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    (tmp_path / ".env").write_text("API_V1_PREFIX=/wrong\n", encoding="utf-8")
    monkeypatch.chdir(tmp_path)
    assert get_settings().api_v1_prefix == "/api/v1"


def test_configuration_error_hides_invalid_values(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("LOG_LEVEL", "sensitive-invalid-value")
    with pytest.raises(ConfigurationError) as error:
        get_settings()
    assert "sensitive-invalid-value" not in str(error.value)


def test_existing_configuration_defaults_to_openai() -> None:
    settings = Settings(_env_file=None)
    assert settings.llm_provider == "openai"
    assert settings.gemini_api_key.get_secret_value() == ""


def test_environment_selects_gemini_and_keeps_key_secret(tmp_path: Path) -> None:
    env_file = tmp_path / ".env"
    env_file.write_text(
        "LLM_PROVIDER=gemini\nGEMINI_API_KEY=fixture-gemini-secret\n"
        "LLM_MODEL_NAME=gemini-configured-model\n",
        encoding="utf-8",
    )
    settings = Settings(_env_file=env_file)
    assert settings.llm_provider == "gemini"
    assert settings.llm_model_name == "gemini-configured-model"
    assert settings.gemini_api_key.get_secret_value() == "fixture-gemini-secret"
    assert "fixture-gemini-secret" not in repr(settings)


def test_unsupported_llm_provider_is_rejected() -> None:
    with pytest.raises(ValidationError):
        Settings(_env_file=None, llm_provider="unsupported")


@pytest.mark.parametrize("values", [
    {"rag_candidate_multiplier": 0}, {"rag_candidate_multiplier": 6},
    {"rag_summary_max_chunks": 0}, {"rag_summary_max_characters": 999},
    {"rag_summary_max_sources": 0}, {"rag_summary_max_sources": 31},
])
def test_answer_policy_limits_are_validated(values: dict) -> None:
    with pytest.raises(ValidationError):
        Settings(_env_file=None, **values)

@pytest.mark.parametrize('values', [
    {'rag_chunk_size': 0},
    {'rag_chunk_size': 100, 'rag_chunk_overlap': 100},
    {'rag_chunk_overlap': -1},
    {'rag_top_k': 21},
    {'rag_score_threshold': float('nan')},
    {'rag_max_context_characters': 0},
    {'llm_model_name': '   '},
])
def test_rag_configuration_rejects_invalid_limits(values: dict) -> None:
    with pytest.raises(ValidationError):
        Settings(_env_file=None, **values)


@pytest.mark.parametrize('value', ['', '  ', None])
def test_empty_optional_thinking_level_uses_provider_default(value: str | None) -> None:
    assert Settings(_env_file=None, gemini_thinking_level=value).gemini_thinking_level is None


def test_invalid_thinking_level_is_rejected() -> None:
    with pytest.raises(ValidationError):
        Settings(_env_file=None, gemini_thinking_level='unsupported')


@pytest.mark.parametrize('overrides', [
    {'jwt_secret_key': ''}, {'cors_origins': ['*']},
    {'database_url': 'sqlite://'}, {'dev_seed_password': 'not-for-production'},
])
def test_production_startup_rejects_unsafe_configuration(overrides: dict) -> None:
    from fastapi.testclient import TestClient
    from app.main import create_app
    values = dict(app_env='production', jwt_secret_key='x' * 48,
        database_url='postgresql+psycopg://app:local-test-only@localhost/app',
        cors_origins=['https://learning.example.com'], dev_seed_password='')
    values.update(overrides)
    with pytest.raises(ConfigurationError):
        with TestClient(create_app(Settings(_env_file=None, **values))):
            pass
