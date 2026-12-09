"""Real offline PDF retrieval reaches Gemini only through a local HTTP transport."""

import json
from pathlib import Path

import httpx
import pytest
from pydantic import SecretStr

from app.core.config import Settings
from app.evaluation.research_io import read_csv, write_csv
from app.rag.llms.gemini_provider import GeminiLLMProvider
from tests.evaluation import test_web_runner as worker_tests


local_model = worker_tests.local_model
snapshot = worker_tests.snapshot


@pytest.mark.integration
def test_gemini_generation_worker_uses_native_http_without_sending_gold_answer(
    snapshot: tuple[Settings, Path], monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.evaluation import web_runner

    settings, run = snapshot
    worker_tests.select_mode(run, "GENERATION")
    gold = "REFERENCE_GOLD_ONLY_DO_NOT_SEND_92b561"
    rows = read_csv(run / "questions.csv", {"question_id", "reference_answer"})
    rows[0]["reference_answer"] = gold
    write_csv(run / "questions.csv", rows, list(rows[0]))
    settings = settings.model_copy(update={
        "llm_provider": "gemini", "llm_model_name": "gemini-test-model",
        "gemini_api_key": SecretStr("fixture-gemini-key"),
        "openai_api_key": SecretStr(""),
    })
    requests: list[httpx.Request] = []

    def handle(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        assert request.method == "POST"
        assert str(request.url) == (
            "https://generativelanguage.googleapis.com/v1beta/"
            "models/gemini-test-model:generateContent"
        )
        assert request.headers["x-goog-api-key"] == "fixture-gemini-key"
        assert "fixture-gemini-key" not in str(request.url)
        native_body = json.loads(request.content)
        assert native_body["systemInstruction"]["parts"][0]["text"]
        assert native_body["generationConfig"]["maxOutputTokens"] == settings.llm_max_output_tokens
        assert len(native_body["contents"]) == 1
        assert native_body["contents"][0]["role"] == "user"
        prompt = json.loads(native_body["contents"][0]["parts"][0]["text"])
        assert set(prompt) == {"question", "CONTEXT"}
        assert prompt["question"] == "Artificial intelligence?"
        assert prompt["CONTEXT"][0]["document_id"] == worker_tests.DOCUMENT_ID
        assert prompt["CONTEXT"][0]["page_number"] == 1
        assert "Artificial intelligence algorithms." in prompt["CONTEXT"][0]["text"]
        assert gold not in request.content.decode()
        assert "reference_answer" not in request.content.decode()
        return httpx.Response(200, json={
            "candidates": [{
                "finishReason": "STOP",
                "content": {"role": "model", "parts": [{"text": "Algorithms [1]."}]},
            }],
        })

    original_constructor = GeminiLLMProvider.__init__
    with httpx.Client(transport=httpx.MockTransport(handle)) as client:
        def initialize(
            self: GeminiLLMProvider, configuration: Settings | None = None,
            *, client: httpx.Client | None = client,
        ) -> None:
            original_constructor(self, configuration, client=client)

        # Supply only the external HTTP boundary; factory, provider serialization,
        # real local indexing/retrieval and generation evaluation stay unchanged.
        monkeypatch.setattr(GeminiLLMProvider, "__init__", initialize)
        result = web_runner.execute_research_job(settings, run)

    assert len(requests) == 1
    answer = result["generation"][0]
    assert answer["system_answer"] == "Algorithms [1]."
    assert answer["reference_answer"] == gold
    assert answer["sources"][0]["document_id"] == worker_tests.DOCUMENT_ID
    assert result["model_information"]["llm_provider"] == "gemini"
    assert result["model_information"]["llm_model"] == "gemini-test-model"
    assert result["performance"]["llm_latency_ms"]["count"] == 1
    assert result["manual_scores"]["rows"][0]["correctness_score"] is None
    audit = json.loads((run / "results" / "generation_audit.json").read_text())
    assert audit["manifest"]["llm_provider"] == "gemini"
    assert "fixture-gemini-key" not in json.dumps(result)
    assert "fixture-gemini-key" not in json.dumps(audit)
