"""Only real HTTP response usage; request-local and cumulative stream accounting."""

import json
from concurrent.futures import ThreadPoolExecutor

import httpx
import pytest

from app.core.config import Settings
from app.core.exceptions import LLMError
from app.rag.llms.gemini_provider import GeminiLLMProvider


def settings():
    return Settings(
        _env_file=None,
        app_env="test",
        gemini_api_key="fixture-secret",
        llm_provider="gemini",
        llm_model_name="fixture-model",
        llm_max_retries=0,
    )


def payload(usage=True):
    data = {"candidates": [{"finishReason": "STOP", "content": {"parts": [{"text": "answer"}]}}]}
    if usage:
        data["usageMetadata"] = {"promptTokenCount": 12, "candidatesTokenCount": 7}
    return data


def test_gemini_records_http_usage_without_prompts_or_secret():
    from app.rag.llms.telemetry import GenerationTelemetry, bind_telemetry

    collector = GenerationTelemetry()
    with httpx.Client(
        transport=httpx.MockTransport(lambda request: httpx.Response(200, json=payload()))
    ) as client:
        with bind_telemetry(collector):
            assert (
                GeminiLLMProvider(settings(), client=client).generate(
                    "PRIVATE SYSTEM", "PRIVATE QUESTION"
                )
                == "answer"
            )
    record = collector.snapshot()["requests"][0]
    assert record["input_tokens"] == 12
    assert record["output_tokens"] == 7
    assert record["status"] == "SUCCESS"
    assert record["latency_ms"] >= 0
    assert not any(value in json.dumps(record) for value in ("PRIVATE", "fixture-secret", "answer"))


def test_stream_usage_counts_latest_cumulative_value_once():
    from app.rag.llms.telemetry import GenerationTelemetry, bind_telemetry

    first = {
        "candidates": [{"content": {"parts": [{"text": "part"}]}}],
        "usageMetadata": {"promptTokenCount": 10, "candidatesTokenCount": 2},
    }
    last = payload()
    sse = "".join("data: " + json.dumps(item) + "\n\n" for item in (first, last))
    collector = GenerationTelemetry()
    with httpx.Client(
        transport=httpx.MockTransport(
            lambda request: httpx.Response(
                200, text=sse, headers={"content-type": "text/event-stream"}
            )
        )
    ) as client:
        with bind_telemetry(collector):
            assert list(
                GeminiLLMProvider(settings(), client=client).stream("system", "question")
            ) == ["part", "answer"]
    records = collector.snapshot()["requests"]
    assert len(records) == 1
    assert records[0]["output_tokens"] == 7


def test_missing_usage_is_null_and_concurrent_requests_are_isolated():
    from app.rag.llms.telemetry import GenerationTelemetry, bind_telemetry

    def run(include_usage):
        collector = GenerationTelemetry()
        with httpx.Client(
            transport=httpx.MockTransport(
                lambda request: httpx.Response(200, json=payload(include_usage))
            )
        ) as client:
            with bind_telemetry(collector):
                GeminiLLMProvider(settings(), client=client).generate("system", "question")
        return collector.snapshot()["requests"]

    with ThreadPoolExecutor(max_workers=2) as executor:
        results = list(executor.map(run, (True, False)))
    assert [len(items) for items in results] == [1, 1]
    assert [items[0]["input_tokens"] for items in results] == [12, None]


def test_error_is_allowlisted_and_never_copies_provider_body():
    from app.rag.llms.telemetry import GenerationTelemetry, bind_telemetry

    collector = GenerationTelemetry()
    with httpx.Client(
        transport=httpx.MockTransport(
            lambda request: httpx.Response(
                429, json={"error": {"message": "SECRET API KEY private@example.com"}}
            )
        )
    ) as client:
        with bind_telemetry(collector), pytest.raises(LLMError):
            GeminiLLMProvider(settings(), client=client).generate("system", "question")
    record = collector.snapshot()["requests"][0]
    assert record["error_type"] == "RATE_LIMIT"
    assert "SECRET" not in str(record)


def test_gemini_exhausted_daily_quota_has_separate_error_category():
    from app.rag.llms.telemetry import GenerationTelemetry, bind_telemetry

    collector = GenerationTelemetry()
    body = {
        "error": {
            "details": [{"violations": [{"quotaId": "GenerateRequestsPerDayPerProjectPerModel"}]}]
        }
    }
    with httpx.Client(
        transport=httpx.MockTransport(lambda request: httpx.Response(429, json=body))
    ) as client:
        with bind_telemetry(collector), pytest.raises(LLMError):
            GeminiLLMProvider(settings(), client=client).generate("system", "question")
    assert collector.snapshot()["requests"][0]["error_type"] == "QUOTA_EXCEEDED"


def test_openai_usage_comes_from_actual_sdk_http_response():
    from openai import OpenAI
    from app.rag.llms.openai_provider import OpenAILLMProvider
    from app.rag.llms.telemetry import GenerationTelemetry, bind_telemetry

    body = {
        "id": "fixture",
        "object": "chat.completion",
        "created": 1,
        "model": "fixture-model",
        "choices": [
            {
                "index": 0,
                "finish_reason": "stop",
                "message": {"role": "assistant", "content": "answer"},
            }
        ],
        "usage": {"prompt_tokens": 9, "completion_tokens": 4, "total_tokens": 13},
    }
    collector = GenerationTelemetry()
    with httpx.Client(
        transport=httpx.MockTransport(lambda request: httpx.Response(200, json=body))
    ) as http:
        with OpenAI(api_key="fixture-secret", http_client=http, max_retries=0) as client:
            with bind_telemetry(collector):
                assert (
                    OpenAILLMProvider(settings(), client=client).generate("system", "question")
                    == "answer"
                )
    assert collector.snapshot()["requests"][0]["input_tokens"] == 9
    assert collector.snapshot()["requests"][0]["output_tokens"] == 4


def test_native_worker_propagates_request_local_collector():
    from app.rag.llms.telemetry import GenerationTelemetry, TelemetryIterator
    from app.rag.schemas import RAGAnswer
    from app.rag.streaming import stream_answer

    sse = "data: " + json.dumps(payload()) + "\n\n"
    collector = GenerationTelemetry()
    with httpx.Client(
        transport=httpx.MockTransport(lambda request: httpx.Response(200, text=sse))
    ) as client:
        provider = GeminiLLMProvider(settings(), client=client)
        stream = stream_answer(
            provider,
            lambda forwarding: RAGAnswer(
                answer=forwarding.generate("system", "question"), sources=[]
            ),
        )
        assert len(list(TelemetryIterator(stream, collector))) == 2
    assert collector.snapshot()["requests"][0]["input_tokens"] == 12


def test_request_bounds_normalize_offsets_before_ordering():
    from app.rag.llms.telemetry import GenerationTelemetry

    collector = GenerationTelemetry()
    assert collector.snapshot()["request_started_min"] is None
    collector.add({"started_at": "2026-11-02T06:00:00+07:00"})
    collector.add({"started_at": "2026-11-02T00:00:00+00:00"})
    assert collector.snapshot()["request_started_min"] == "2026-11-01T23:00:00+00:00"
    assert collector.snapshot()["request_started_max"] == "2026-11-02T00:00:00+00:00"


@pytest.mark.parametrize(
    "sse,category",
    [
        ('data: {"promptFeedback":{"blockReason":"SAFETY"}}\n\n', "CONTENT_FILTERING"),
        ("data: INVALID JSON\n\n", "JSON_PARSE_ERROR"),
        ('data: {"candidates":[{"finishReason":"SAFETY"}]}\n\n', "CONTENT_FILTERING"),
    ],
)
def test_stream_preserves_known_safe_error_categories(sse, category):
    from app.rag.llms.telemetry import GenerationTelemetry, bind_telemetry

    collector = GenerationTelemetry()
    with httpx.Client(
        transport=httpx.MockTransport(lambda request: httpx.Response(200, text=sse))
    ) as client:
        with bind_telemetry(collector), pytest.raises(LLMError):
            list(GeminiLLMProvider(settings(), client=client).stream("system", "question"))
    assert collector.snapshot()["requests"][0]["error_type"] == category


def test_malformed_finish_reason_remains_safe_provider_error():
    from app.rag.llms.telemetry import GenerationTelemetry, bind_telemetry

    collector = GenerationTelemetry()
    body = {"candidates": [{"finishReason": []}]}
    with httpx.Client(
        transport=httpx.MockTransport(lambda request: httpx.Response(200, json=body))
    ) as client:
        with bind_telemetry(collector), pytest.raises(LLMError):
            GeminiLLMProvider(settings(), client=client).generate("system", "question")
    assert collector.snapshot()["requests"][0]["error_type"] == "INVALID_RESPONSE"
