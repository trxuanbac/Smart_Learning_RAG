"""Native Gemini HTTP adapter with bounded retries and safe public failures."""

import logging
import re
import time
from collections.abc import Iterator
from math import isfinite
from threading import Lock
from typing import Any

import httpx

from app.core.config import Settings, get_settings
from app.core.exceptions import ConfigurationError, LLMError
from app.rag.llms.base import LLMProvider
from app.rag.llms.streaming import bounded_error_response, iter_sse_objects
from app.rag.llms.telemetry import ProviderRequest

logger = logging.getLogger(__name__)
_MODEL_NAME = re.compile(r"(?:models/)?([A-Za-z0-9][A-Za-z0-9._-]*)")


class GeminiLLMProvider(LLMProvider):
    """Use native Gemini generation through the stable LLMProvider interface."""

    def __init__(
        self, settings: Settings | None = None, *, client: httpx.Client | None = None
    ) -> None:
        self._settings = settings or get_settings()
        self._client = client
        self._pooled_client: httpx.Client | None = None
        self._client_lock = Lock()

    def _active_client(self) -> httpx.Client:
        if self._client is not None:
            return self._client
        with self._client_lock:
            if self._pooled_client is None or self._pooled_client.is_closed:
                self._pooled_client = httpx.Client(
                    timeout=self._settings.llm_timeout_seconds
                )
            return self._pooled_client

    def close(self) -> None:
        with self._client_lock:
            if self._pooled_client is not None and not self._pooled_client.is_closed:
                self._pooled_client.close()
            self._pooled_client = None

    def generate(self, system_prompt: str, user_prompt: str) -> str:
        """Return a complete visible answer without exposing API error bodies."""
        url, key, payload = self._request_definition(system_prompt, user_prompt)
        return self._generate_with_client(self._active_client(), url, key, payload)

    def _request_definition(
        self, system_prompt: str, user_prompt: str
    ) -> tuple[str, str, dict[str, Any]]:
        """Build the same grounded request for completed or streaming generation."""
        if not system_prompt.strip() or not user_prompt.strip():
            raise ValueError("Prompts must contain non-whitespace text")
        key = self._settings.gemini_api_key.get_secret_value().strip()
        if not key:
            raise ConfigurationError("GEMINI_API_KEY is required for language generation")
        model = _MODEL_NAME.fullmatch(self._settings.llm_model_name)
        if model is None:
            raise ConfigurationError("LLM_MODEL_NAME must be a valid Gemini model name")
        url = (
            "https://generativelanguage.googleapis.com/v1beta/models/"
            f"{model.group(1)}:generateContent"
        )
        payload: dict[str, Any] = {
            "systemInstruction": {"parts": [{"text": system_prompt}]},
            "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
            "generationConfig": {
                "maxOutputTokens": self._settings.llm_max_output_tokens,
            },
        }
        if self._settings.gemini_thinking_level is not None:
            payload["generationConfig"]["thinkingConfig"] = {
                "thinkingLevel": self._settings.gemini_thinking_level.upper(),
            }
        return url, key, payload

    def stream(self, system_prompt: str, user_prompt: str) -> Iterator[str]:
        """Relay native Gemini deltas; never replay a partially visible answer."""
        url, key, payload = self._request_definition(system_prompt, user_prompt)
        url = url.removesuffix(":generateContent") + ":streamGenerateContent"
        yield from self._stream_with_client(self._active_client(), url, key, payload)

    def _stream_with_client(
        self, client: httpx.Client, url: str, key: str, payload: dict[str, Any]
    ) -> Iterator[str]:
        for attempt in range(self._settings.llm_max_retries + 1):
            emitted = False
            retryable, delay = False, None
            try:
                with ProviderRequest("gemini", self._settings.llm_model_name) as measurement, client.stream(
                    "POST",
                    url,
                    params={"alt": "sse"},
                    headers={"x-goog-api-key": key},
                    json=payload,
                    timeout=self._settings.llm_timeout_seconds,
                    follow_redirects=False,
                ) as response:
                    measurement.http_status(response.status_code)
                    if not response.is_success:
                        error_response = bounded_error_response(response)
                        measurement.gemini_error(error_response)
                        retryable = (
                            response.status_code in {408, 429} or response.status_code >= 500
                        )
                        if response.status_code == 429:
                            retryable, delay = self._rate_limit_guidance(error_response)
                        logger.warning("Gemini stream failed: status=%d", response.status_code)
                    else:
                        total = 0
                        for item in iter_sse_objects(response):
                            measurement.usage(item.get("usageMetadata"))
                            measurement.gemini_result(item)
                            text, finished = self._stream_part(item)
                            if text:
                                total += len(text)
                                if total > self._settings.llm_max_output_tokens * 32:
                                    raise LLMError("Language provider exceeded the response limit")
                                emitted = True
                                yield text
                            if finished:
                                if not emitted:
                                    raise LLMError("Language provider returned an empty answer")
                                return
                        raise LLMError("Gemini stream ended before a completed answer")
            except httpx.TransportError as exc:
                logger.warning("Gemini stream failed: type=%s", type(exc).__name__)
                retryable = not emitted
            if not retryable or attempt == self._settings.llm_max_retries:
                raise LLMError("Language generation failed; please try again later") from None
            time.sleep(delay if delay is not None else min(0.5 * (2**attempt), 4.0))

    @staticmethod
    def _stream_part(payload: dict[str, Any]) -> tuple[str, bool]:
        """Reject blocked/truncated candidates and discard internal thought text."""
        feedback = payload.get("promptFeedback", {})
        if not isinstance(feedback, dict) or feedback.get("blockReason"):
            raise LLMError("Gemini blocked the request or response; no answer was returned")
        candidates = payload.get("candidates")
        if (
            not isinstance(candidates, list)
            or not candidates
            or not isinstance(candidates[0], dict)
        ):
            raise LLMError("Language provider returned an invalid stream event")
        candidate = candidates[0]
        reason = candidate.get("finishReason")
        if reason is not None and reason != "STOP":
            raise LLMError("Gemini did not return a completed answer")
        ratings = candidate.get("safetyRatings", [])
        if not isinstance(ratings, list) or any(
            not isinstance(rating, dict) or rating.get("blocked") is True for rating in ratings
        ):
            raise LLMError("Gemini blocked the request or response; no answer was returned")
        content = candidate.get("content", {})
        parts = content.get("parts", []) if isinstance(content, dict) else None
        if not isinstance(parts, list):
            raise LLMError("Language provider returned an invalid stream event")
        visible: list[str] = []
        for part in parts:
            if not isinstance(part, dict):
                raise LLMError("Language provider returned an invalid stream event")
            thought = part.get("thought", False)
            if not isinstance(thought, bool):
                raise LLMError("Language provider returned an invalid stream event")
            if thought:
                continue
            text = part.get("text", "")
            if not isinstance(text, str):
                raise LLMError("Language provider returned an invalid stream event")
            visible.append(text)
        return "".join(visible), reason == "STOP"

    def _generate_with_client(
        self, client: httpx.Client, url: str, key: str, payload: dict[str, Any]
    ) -> str:
        """Retry transient failures only, within the configured attempt budget."""
        for attempt in range(self._settings.llm_max_retries + 1):
            retryable = False
            advised_delay: float | None = None
            try:
                with ProviderRequest("gemini", self._settings.llm_model_name) as measurement:
                    response = client.post(
                        url,
                        headers={"x-goog-api-key": key},
                        json=payload,
                        timeout=self._settings.llm_timeout_seconds,
                        follow_redirects=False,
                    )
                    measurement.http_status(response.status_code)
                    measurement.gemini_error(response)
                    if response.is_success:
                        try:
                            response_payload = response.json()
                        except ValueError:
                            measurement.fail("JSON_PARSE_ERROR")
                            raise LLMError("Language provider returned an invalid or empty answer") from None
                        if isinstance(response_payload, dict):
                            measurement.usage(response_payload.get("usageMetadata"))
                            measurement.gemini_result(response_payload)
                        answer = self._answer_from_response(response)
            except httpx.TransportError as exc:
                logger.warning("Gemini request failed: type=%s", type(exc).__name__)
                retryable = True
            else:
                if response.is_success:
                    logger.info("Language generation completed: provider=gemini")
                    return answer
                logger.warning("Gemini request failed: status=%d", response.status_code)
                retryable = response.status_code in {408, 429} or response.status_code >= 500
                if response.status_code == 429:
                    retryable, advised_delay = self._rate_limit_guidance(response)
            if not retryable or attempt == self._settings.llm_max_retries:
                raise LLMError("Language generation failed; please try again later") from None
            time.sleep(advised_delay if advised_delay is not None else min(0.5 * (2**attempt), 4.0))
        raise LLMError("Language generation failed; please try again later")

    @staticmethod
    def _rate_limit_guidance(response: httpx.Response) -> tuple[bool, float | None]:
        """Respect short provider cooldowns; never retry an exhausted daily quota."""
        delay: object = response.headers.get("Retry-After")
        try:
            error = response.json().get("error", {})
        except (ValueError, AttributeError):
            error = {}
        details = error.get("details", []) if isinstance(error, dict) else []
        for detail in details if isinstance(details, list) else []:
            if not isinstance(detail, dict):
                continue
            violations = detail.get("violations", [])
            if isinstance(violations, list) and any(
                isinstance(item, dict) and "perday" in str(item.get("quotaId", "")).casefold()
                for item in violations
            ):
                logger.warning("Gemini daily quota exhausted; request will not be replayed")
                return False, None
            if str(detail.get("@type", "")).endswith("RetryInfo"):
                delay = detail.get("retryDelay", delay)
        try:
            seconds = float(str(delay).removesuffix("s"))
        except (TypeError, ValueError):
            return True, None
        if not isfinite(seconds) or seconds < 0:
            return True, None
        if seconds > 60:
            return False, None
        return True, seconds

    @staticmethod
    def _answer_from_response(response: httpx.Response) -> str:
        """Accept the first completed candidate and omit internal thought parts."""
        invalid_answer = "Language provider returned an invalid or empty answer"
        blocked_answer = "Gemini blocked the request or response; no answer was returned"
        try:
            payload = response.json()
        except ValueError:
            raise LLMError(invalid_answer) from None
        if not isinstance(payload, dict):
            raise LLMError(invalid_answer)
        feedback = payload.get("promptFeedback")
        if isinstance(feedback, dict) and feedback.get("blockReason"):
            raise LLMError(blocked_answer)
        candidates = payload.get("candidates")
        if not isinstance(candidates, list) or not candidates:
            raise LLMError(invalid_answer)
        candidate = candidates[0]
        if not isinstance(candidate, dict):
            raise LLMError(invalid_answer)
        finish_reason = candidate.get("finishReason")
        if finish_reason == "MAX_TOKENS":
            raise LLMError("Gemini returned an incomplete answer; review LLM_MAX_OUTPUT_TOKENS")
        if finish_reason != "STOP":
            raise LLMError("Gemini did not return a completed answer")
        ratings = candidate.get("safetyRatings", [])
        if not isinstance(ratings, list) or any(not isinstance(rating, dict) for rating in ratings):
            raise LLMError(invalid_answer)
        if any(rating.get("blocked") is True for rating in ratings):
            raise LLMError(blocked_answer)
        content = candidate.get("content")
        parts = content.get("parts") if isinstance(content, dict) else None
        if not isinstance(parts, list):
            raise LLMError(invalid_answer)
        text_parts: list[str] = []
        for part in parts:
            if not isinstance(part, dict):
                raise LLMError(invalid_answer)
            thought = part.get("thought")
            if thought is not None and not isinstance(thought, bool):
                raise LLMError(invalid_answer)
            if thought is True:
                continue
            if "text" in part:
                if not isinstance(part["text"], str):
                    raise LLMError(invalid_answer)
                text_parts.append(part["text"])
        answer = "".join(text_parts).strip()
        if not answer:
            raise LLMError(invalid_answer)
        return answer
