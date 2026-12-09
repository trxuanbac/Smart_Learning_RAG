"""Select the configured LLM without changing the shared generation interface."""

from app.core.config import Settings
from app.core.exceptions import ConfigurationError
from app.rag.llms.base import LLMProvider
from app.rag.llms.gemini_provider import GeminiLLMProvider
from app.rag.llms.openai_provider import OpenAILLMProvider


def validate_llm_configuration(settings: Settings) -> None:
    """Require only the selected provider's credential before paid evaluation."""
    if settings.llm_provider == "gemini":
        key, variable = settings.gemini_api_key, "GEMINI_API_KEY"
    elif settings.llm_provider == "openai":
        key, variable = settings.openai_api_key, "OPENAI_API_KEY"
    else:
        raise ConfigurationError("LLM_PROVIDER must be openai or gemini")
    if not key.get_secret_value().strip():
        raise ConfigurationError(f"{variable} is required for language generation")


def create_llm_provider(settings: Settings) -> LLMProvider:
    """Construct lazily so retrieval and context-free refusals need no API key."""
    if settings.llm_provider == "gemini":
        return GeminiLLMProvider(settings)
    if settings.llm_provider == "openai":
        return OpenAILLMProvider(settings)
    raise ConfigurationError("LLM_PROVIDER must be openai or gemini")
