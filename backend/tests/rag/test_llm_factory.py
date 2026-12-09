"""Provider selection preserves the shared contract without opening an API client."""

from importlib import import_module

import pytest
from pydantic import SecretStr

from app.api.rag_dependencies import get_llm_provider
from app.core.config import Settings
from app.core.exceptions import ConfigurationError


def configuration(provider: str, **changes: object) -> Settings:
    return Settings(
        _env_file=None,
        llm_provider=provider,
        openai_api_key="",
        gemini_api_key="",
        llm_model_name="configured-model",
    ).model_copy(update=changes)


def test_settings_exposes_provider_and_empty_secret_without_changing_default() -> None:
    settings = Settings(_env_file=None, openai_api_key="", gemini_api_key="")
    assert settings.llm_provider == "openai"
    assert isinstance(settings.gemini_api_key, SecretStr)
    assert settings.gemini_api_key.get_secret_value() == ""


@pytest.mark.parametrize("selected,class_name", [
    ("openai", "OpenAILLMProvider"), ("gemini", "GeminiLLMProvider"),
])
def test_factory_selects_lazy_provider_without_requiring_unused_keys(
    selected: str, class_name: str,
) -> None:
    factory = import_module("app.rag.llms.factory")
    provider = factory.create_llm_provider(configuration(selected))
    assert type(provider).__name__ == class_name
    # Constructors keep the SDK client unopened until real generation is asked for.
    assert provider._client is None


@pytest.mark.parametrize("selected,class_name", [
    ("openai", "OpenAILLMProvider"), ("gemini", "GeminiLLMProvider"),
])
def test_api_dependency_dispatches_selected_provider(selected: str, class_name: str) -> None:
    assert type(get_llm_provider(configuration(selected))).__name__ == class_name


@pytest.mark.parametrize("selected,key_name", [
    ("openai", "openai_api_key"), ("gemini", "gemini_api_key"),
])
def test_validation_accepts_only_the_selected_provider_key(selected: str, key_name: str) -> None:
    factory = import_module("app.rag.llms.factory")
    settings = configuration(selected, **{key_name: SecretStr("test-key-never-sent")})
    assert factory.validate_llm_configuration(settings) is None


@pytest.mark.parametrize("selected,other_key,expected_name", [
    ("openai", "gemini_api_key", "OPENAI_API_KEY"),
    ("gemini", "openai_api_key", "GEMINI_API_KEY"),
])
def test_validation_does_not_accept_the_other_provider_key(
    selected: str, other_key: str, expected_name: str,
) -> None:
    factory = import_module("app.rag.llms.factory")
    with pytest.raises(ConfigurationError, match=expected_name) as error:
        factory.validate_llm_configuration(
            configuration(selected, **{other_key: SecretStr("other-provider-secret")})
        )
    assert "other-provider-secret" not in str(error.value)


def test_validation_rejects_whitespace_gemini_key() -> None:
    factory = import_module("app.rag.llms.factory")
    with pytest.raises(ConfigurationError, match="GEMINI_API_KEY"):
        factory.validate_llm_configuration(
            configuration("gemini", gemini_api_key=SecretStr(" \t "))
        )
