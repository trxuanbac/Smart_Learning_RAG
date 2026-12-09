"""OpenAI adapter with bounded SDK retries and request timeout."""

import logging
from openai import APIError, OpenAI
from app.core.config import Settings, get_settings
from app.core.exceptions import ConfigurationError, LLMError
from app.rag.llms.base import LLMProvider
from app.rag.llms.telemetry import ProviderRequest

logger = logging.getLogger(__name__)


class OpenAILLMProvider(LLMProvider):
    """Keep API-specific behavior behind the stable LLMProvider interface."""

    def __init__(
        self, settings: Settings | None = None, *, client: OpenAI | None = None
    ) -> None:
        self._settings = settings or get_settings()
        self._client = client

    def generate(self, system_prompt: str, user_prompt: str) -> str:
        """Generate text; never log prompts, keys or API error bodies."""
        if not system_prompt.strip() or not user_prompt.strip():
            raise ValueError("Prompts must contain non-whitespace text")
        if self._client is None:
            key = self._settings.openai_api_key.get_secret_value()
            if not key.strip():
                raise ConfigurationError(
                    "OPENAI_API_KEY is required for language generation"
                )
            self._client = OpenAI(
                api_key=key,
                timeout=self._settings.llm_timeout_seconds,
                max_retries=self._settings.llm_max_retries,
            )
        try:
            with ProviderRequest("openai", self._settings.llm_model_name) as measurement:
                response = self._client.chat.completions.create(
                    model=self._settings.llm_model_name,
                    max_completion_tokens=self._settings.llm_max_output_tokens,
                    messages=[
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": user_prompt},
                    ],
                )
                usage = getattr(response, "usage", None)
                if usage is not None:
                    measurement.usage({"prompt_tokens": getattr(usage, "prompt_tokens", None), "completion_tokens": getattr(usage, "completion_tokens", None)}, gemini=False)
                answer = response.choices[0].message.content if response.choices else None
                if not answer or not answer.strip():
                    raise LLMError("Language provider returned an empty answer")
        except APIError as exc:
            logger.warning("LLM request failed: type=%s", type(exc).__name__)
            raise LLMError(
                "Language generation failed; please try again later"
            ) from None
        logger.info("Language generation completed")
        return answer.strip()
