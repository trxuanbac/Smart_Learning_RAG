"""Native Gemini HTTP boundary tests without network calls or paid generation."""

import json
import logging
from collections.abc import Callable
from typing import Any

import httpx
import pytest
from pydantic import SecretStr

from app.core.config import Settings
from app.core.exceptions import ConfigurationError, LLMError
from app.rag.llms.gemini_provider import GeminiLLMProvider


def settings(**updates: Any) -> Settings:
    """Provide explicit test values independently of the developer's .env."""
    return Settings(_env_file=None).model_copy(
        update={
            "llm_provider": "gemini",
            "gemini_api_key": SecretStr("private-gemini-test-key"),
            "llm_model_name": "gemini-test-model",
            "llm_timeout_seconds": 3.5,
            "llm_max_retries": 0,
            "llm_max_output_tokens": 321,
            **updates,
        }
    )


def success_response(text: str = "Trí tuệ nhân tạo hỗ trợ học tập.") -> dict[str, Any]:
    """Mirror the documented generateContent candidate envelope."""
    return {
        "candidates": [
            {
                "content": {"role": "model", "parts": [{"text": text}]},
                "finishReason": "STOP",
                "index": 0,
                "safetyRatings": [],
            }
        ],
        "usageMetadata": {
            "promptTokenCount": 8,
            "candidatesTokenCount": 12,
            "totalTokenCount": 20,
        },
        "modelVersion": "gemini-test-model",
    }


def make_client(
    handler: Callable[[httpx.Request], httpx.Response],
) -> httpx.Client:
    return httpx.Client(transport=httpx.MockTransport(handler))


@pytest.mark.parametrize("model", ["gemini-test-model", "models/gemini-test-model"])
def test_sends_native_payload_and_header_without_changing_vietnamese(model: str) -> None:
    """Catch a wrong endpoint, missing system instructions or leaked URL credentials."""
    requests: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        return httpx.Response(200, json=success_response())

    with make_client(handler) as client:
        provider = GeminiLLMProvider(settings(llm_model_name=model), client=client)
        answer = provider.generate("Giữ nguyên tiếng Việt.", "Trí tuệ nhân tạo là gì?")

    assert answer == "Trí tuệ nhân tạo hỗ trợ học tập."
    assert len(requests) == 1
    request = requests[0]
    assert request.method == "POST"
    assert str(request.url) == (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        "gemini-test-model:generateContent"
    )
    assert request.headers["x-goog-api-key"] == "private-gemini-test-key"
    assert request.headers["content-type"] == "application/json"
    assert request.extensions["timeout"] == {
        "connect": 3.5, "read": 3.5, "write": 3.5, "pool": 3.5
    }
    assert json.loads(request.content) == {
        "systemInstruction": {"parts": [{"text": "Giữ nguyên tiếng Việt."}]},
        "contents": [
            {"role": "user", "parts": [{"text": "Trí tuệ nhân tạo là gì?"}]}
        ],
        "generationConfig": {"maxOutputTokens": 321},
    }


@pytest.mark.parametrize("key", ["", " \t\n"])
def test_empty_key_is_configuration_error_before_http(key: str) -> None:
    with make_client(lambda request: pytest.fail("must not call Gemini")) as client:
        provider = GeminiLLMProvider(settings(gemini_api_key=SecretStr(key)), client=client)
        with pytest.raises(ConfigurationError, match="GEMINI_API_KEY"):
            provider.generate("system", "question")


@pytest.mark.parametrize("level", ["low", "medium", "high"])
def test_optional_thinking_level_is_sent_in_native_generation_config(level: str) -> None:
    requests: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        return httpx.Response(200, json=success_response())

    configured = Settings(
        _env_file=None, gemini_api_key="test-key", gemini_thinking_level=level,
    )
    with make_client(handler) as client:
        GeminiLLMProvider(configured, client=client).generate("system", "question")
    assert json.loads(requests[0].content)["generationConfig"]["thinkingConfig"] == {
        "thinkingLevel": level.upper(),
    }


def test_daily_quota_failure_does_not_repeat_requests_or_wait_for_the_next_day(monkeypatch):
    calls = []
    waits = []
    monkeypatch.setattr('app.rag.llms.gemini_provider.time.sleep', waits.append)

    def handler(request):
        calls.append(request)
        return httpx.Response(429, json={'error': {'details': [
            {'@type': 'type.googleapis.com/google.rpc.QuotaFailure', 'violations': [
                {'quotaId': 'GenerateRequestsPerDayPerProjectPerModel-FreeTier'}]},
            {'@type': 'type.googleapis.com/google.rpc.RetryInfo', 'retryDelay': '63172s'},
        ]}})
    with make_client(handler) as client:
        with pytest.raises(LLMError):
            GeminiLLMProvider(settings(llm_max_retries=2), client=client).generate('system', 'question')
    assert len(calls) == 1
    assert waits == []


@pytest.mark.parametrize('guidance', ['json', 'header'])
def test_transient_rate_limit_honors_bounded_provider_retry_delay(monkeypatch, guidance):
    waits = []
    calls = []
    monkeypatch.setattr('app.rag.llms.gemini_provider.time.sleep', waits.append)

    def handler(request):
        calls.append(request)
        if len(calls) == 1:
            return httpx.Response(429, headers={'Retry-After': '2'} if guidance == 'header' else {},
                json={'error': {'details': [{'@type': 'type.googleapis.com/google.rpc.RetryInfo', 'retryDelay': '2s'}]}} if guidance == 'json' else {})
        return httpx.Response(200, json=success_response())
    with make_client(handler) as client:
        assert GeminiLLMProvider(settings(llm_max_retries=2), client=client).generate('system', 'question')
    assert len(calls) == 2
    assert waits == [2.0]


@pytest.mark.parametrize("prompts", [("", "question"), ("system", " \n")])
def test_rejects_empty_prompts_before_http(prompts: tuple[str, str]) -> None:
    with make_client(lambda request: pytest.fail("must not call Gemini")) as client:
        with pytest.raises(ValueError, match="non-whitespace"):
            GeminiLLMProvider(settings(), client=client).generate(*prompts)


@pytest.mark.parametrize(
    "model",
    [
        "../gemini", "models/../gemini", "https://evil.example/model",
        "gemini?key=secret", "models/a/b", "models/", "a:generateContent",
        "a%2Fb", ".", "..", "gemini\\model", "gemini model",
    ],
)
def test_rejects_unsafe_model_resource_before_http(model: str) -> None:
    with make_client(lambda request: pytest.fail("must not call Gemini")) as client:
        with pytest.raises(ConfigurationError, match="LLM_MODEL_NAME"):
            GeminiLLMProvider(settings(llm_model_name=model), client=client).generate(
                "system", "question"
            )


def test_returns_only_first_candidate_visible_text() -> None:
    payload = success_response()
    payload["candidates"][0]["content"]["parts"] = [
        {"text": "private reasoning", "thought": True},
        {"text": "  Đáp án ", "thoughtSignature": "opaque"},
        {"text": "đúng.  "},
    ]
    payload["candidates"].append({
        "content": {"role": "model", "parts": [{"text": "other candidate"}]},
        "finishReason": "STOP",
        "index": 1,
    })
    with make_client(lambda request: httpx.Response(200, json=payload)) as client:
        answer = GeminiLLMProvider(settings(), client=client).generate("system", "question")
    assert answer == "Đáp án đúng."


@pytest.mark.parametrize(
    "payload",
    [
        None, [], {}, {"candidates": []}, {"candidates": [None]},
        {"candidates": "invalid"},
        {"promptFeedback": {"blockReason": "SAFETY"}},
        {"candidates": [{"finishReason": "MAX_TOKENS", "content": {
            "parts": [{"text": "truncated answer"}]
        }}]},
        {"candidates": [{"finishReason": "SAFETY", "content": {
            "parts": [{"text": "blocked answer"}]
        }}]},
        {"candidates": [{"content": {"parts": [{"text": "unfinished"}]}}]},
        {"candidates": [{"finishReason": "STOP"}]},
        {"candidates": [{"finishReason": "STOP", "content": {"parts": "bad"}}]},
        {"candidates": [{"finishReason": "STOP", "content": {
            "parts": [{"text": " \n"}]
        }}]},
        {"candidates": [{"finishReason": "STOP", "content": {
            "parts": [{"text": "only reasoning", "thought": True}]
        }}]},
        {"candidates": [{"finishReason": "STOP", "content": {
            "parts": [{"text": 123}]
        }}]},
        {"candidates": [{"finishReason": "STOP", "content": {
            "parts": [None]
        }}]},
        {"candidates": [{"finishReason": "STOP", "safetyRatings": [
            {"category": "HARM_CATEGORY_HARASSMENT", "blocked": True}
        ], "content": {"parts": [{"text": "unsafe answer"}]}}]},
    ],
)
def test_rejects_unusable_responses_without_returning_partial_text(payload: Any) -> None:
    with make_client(lambda request: httpx.Response(200, json=payload)) as client:
        with pytest.raises(LLMError):
            GeminiLLMProvider(settings(), client=client).generate("system", "question")


def test_invalid_json_is_safe_provider_error() -> None:
    with make_client(lambda request: httpx.Response(200, text="private upstream body")) as client:
        with pytest.raises(LLMError) as error:
            GeminiLLMProvider(settings(), client=client).generate("system", "question")
    assert "private upstream body" not in str(error.value)


@pytest.mark.parametrize("status", [408, 429, 500, 502, 503, 504])
def test_retries_only_temporary_statuses_and_then_returns_answer(
    status: int, monkeypatch: pytest.MonkeyPatch
) -> None:
    attempts = 0
    delays: list[float] = []
    monkeypatch.setattr("app.rag.llms.gemini_provider.time.sleep", delays.append)

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        if attempts < 3:
            return httpx.Response(status, json={"error": {"message": "private"}})
        return httpx.Response(200, json=success_response("success"))

    with make_client(handler) as client:
        answer = GeminiLLMProvider(settings(llm_max_retries=2), client=client).generate(
            "system", "question"
        )
    assert answer == "success"
    assert attempts == 3
    assert len(delays) == 2
    assert 0 < delays[0] <= delays[1] <= 4


@pytest.mark.parametrize("status", [400, 401, 403, 404, 422])
def test_permanent_http_errors_are_not_retried_or_exposed(
    status: int, monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    attempts = 0
    monkeypatch.setattr("app.rag.llms.gemini_provider.time.sleep", lambda delay: pytest.fail("no retry"))

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        return httpx.Response(status, json={"error": {"message": "upstream-secret-body"}})

    with caplog.at_level(logging.INFO), make_client(handler) as client:
        with pytest.raises(LLMError) as error:
            GeminiLLMProvider(settings(llm_max_retries=2), client=client).generate(
                "private system prompt", "private user prompt"
            )
    combined = str(error.value) + caplog.text
    assert attempts == 1
    for secret in ["upstream-secret-body", "private-gemini-test-key", "private system prompt", "private user prompt"]:
        assert secret not in combined


def test_transport_retries_are_bounded_and_never_expose_exception_details(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    attempts = 0
    delays: list[float] = []
    monkeypatch.setattr("app.rag.llms.gemini_provider.time.sleep", delays.append)

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        raise httpx.ReadTimeout("private-gemini-test-key private prompt", request=request)

    with caplog.at_level(logging.INFO), make_client(handler) as client:
        with pytest.raises(LLMError) as error:
            GeminiLLMProvider(settings(llm_max_retries=2), client=client).generate("system", "question")
    assert attempts == 3
    assert len(delays) == 2
    assert "private-gemini-test-key" not in str(error.value) + caplog.text
    assert "private prompt" not in str(error.value) + caplog.text


def test_retryable_status_stops_at_configured_limit(monkeypatch: pytest.MonkeyPatch) -> None:
    attempts = 0
    delays: list[float] = []
    monkeypatch.setattr("app.rag.llms.gemini_provider.time.sleep", delays.append)

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        return httpx.Response(429, json={"error": {"message": "private"}})

    with make_client(handler) as client:
        with pytest.raises(LLMError):
            GeminiLLMProvider(settings(llm_max_retries=5), client=client).generate("system", "question")
    assert attempts == 6
    assert len(delays) == 5
    assert all(0 < delay <= 4 for delay in delays)


def test_redirect_does_not_forward_api_key_to_another_host() -> None:
    attempts = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        return httpx.Response(307, headers={"location": "https://evil.example/steal"})

    with httpx.Client(transport=httpx.MockTransport(handler), follow_redirects=True) as client:
        with pytest.raises(LLMError):
            GeminiLLMProvider(settings(), client=client).generate("system", "question")
    assert attempts == 1


def test_injected_client_remains_usable_after_generation() -> None:
    with make_client(lambda request: httpx.Response(200, json=success_response())) as client:
        provider = GeminiLLMProvider(settings(), client=client)
        assert provider.generate("system", "one")
        assert provider.generate("system", "two")
        assert not client.is_closed
