"""A scripted provider is isolated technical test data, never runtime AI output."""

from importlib import import_module
from types import ModuleType
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    from app.evaluation.answer_quality_schemas import AnswerQualityInput
    from app.evaluation.quality_judge import LLMQualityJudge
import json
import logging

import pytest

from app.core.exceptions import LLMError
from app.rag.llms.base import LLMProvider
from app.rag.schemas import RetrievedChunk


class ScriptedProvider(LLMProvider):
    def __init__(self, responses: list[str | Exception]) -> None:
        self.responses = list(responses)
        self.calls: list[tuple[str, str]] = []

    def generate(self, system_prompt: str, user_prompt: str) -> str:
        self.calls.append((system_prompt, user_prompt))
        response = self.responses.pop(0)
        if isinstance(response, Exception):
            raise response
        return response


def api() -> tuple[ModuleType, ModuleType]:
    return import_module("app.evaluation.answer_quality_schemas"), import_module(
        "app.evaluation.quality_judge"
    )


def inputs() -> "AnswerQualityInput":
    schema, _ = api()
    return schema.AnswerQualityInput(
        question_id="q1",
        question="What database is used?",
        reference_answer="PostgreSQL.",
        system_answer="PostgreSQL is used. [Source](source:s1)",
        sources=[
            RetrievedChunk(
                chunk_id="s1",
                document_id="d1",
                document_name="Fixture.pdf",
                page_number=1,
                chunk_index=0,
                text="PostgreSQL is used.",
                score=0.8,
                rank=1,
            )
        ],
        expected_behavior="ANSWERED",
    )


def answer() -> dict[str, Any]:
    return {
        "criteria": {"correctness": 2, "faithfulness": 2},
        "behavior": "ANSWERED",
        "claims_complete": True,
        "claims": [
            {
                "claim_id": "c1",
                "claim": "PostgreSQL is used.",
                "answer_quote": "PostgreSQL is used. [Source](source:s1)",
                "support_status": "SUPPORTED",
                "evidence_ids": ["s1"],
                "evidence_quotes": [{"chunk_id": "s1", "quote": "PostgreSQL is used."}],
                "citation_reviewed": True,
                "citations": [
                    {
                        "chunk_id": "s1",
                        "supports_claim": True,
                        "reason": "Direct statement.",
                        "quote": "PostgreSQL is used.",
                    }
                ],
            }
        ],
    }


def judge(provider: LLMProvider, **kwargs: int) -> "LLMQualityJudge":
    _, module = api()
    return module.LLMQualityJudge(
        provider, provider_name="configured-provider", model_name="configured-model", **kwargs
    )


def test_judge_returns_strict_json_assessment_with_unverified_provenance() -> None:
    provider = ScriptedProvider([json.dumps(answer())])
    result = judge(provider).evaluate(inputs())
    assert result.origin == "AI_ASSISTED_UNVERIFIED"
    assert result.human_approved is False
    assert result.metrics["correctness"].value == 1
    assert result.provenance.model == "configured-model"
    assert result.provenance.provider == "configured-provider"
    assert result.provenance.attempts == 1
    assert result.provenance.latency_ms >= 0
    assert result.provenance.generated_at.utcoffset() is not None
    assert len(result.provenance.input_sha256) == 64
    assert len(result.provenance.prompt_sha256) == 64
    payload = json.loads(provider.calls[0][1])
    assert payload["evaluation_input"] == inputs().model_dump(mode="json")
    assert payload["output_schema"]["additionalProperties"] is False


@pytest.mark.parametrize(
    "bad",
    [
        "not JSON",
        "```json\n{}\n```",
        "[1,2]",
        '{"criteria":{"correctness":NaN}}',
        '{"criteria":{},"criteria":{}}',
    ],
)
def test_invalid_json_retries_once_with_unchanged_evidence_then_accepts_valid_response(
    bad: str,
) -> None:
    provider = ScriptedProvider([bad, json.dumps(answer())])
    result = judge(provider).evaluate(inputs())
    assert result.provenance.attempts == 2
    assert len(provider.calls) == 2
    assert provider.calls[0][1] == provider.calls[1][1]
    assert bad not in provider.calls[1][0]


def test_unknown_sources_cannot_be_laundered_through_judge_output() -> None:
    payload = answer()
    payload["claims"][0]["evidence_ids"] = ["foreign"]
    payload["claims"][0]["evidence_quotes"] = [
        {"chunk_id": "foreign", "quote": "PostgreSQL is used."}
    ]
    provider = ScriptedProvider([json.dumps(payload), json.dumps(payload)])
    _, module = api()
    with pytest.raises(module.QualityJudgeError) as captured:
        judge(provider).evaluate(inputs())
    assert captured.value.error_type == "INVALID_JUDGMENT"
    assert captured.value.attempts == 2
    assert len(provider.calls) == 2


def test_model_cannot_mark_a_result_human_approved_or_set_unrequested_fields() -> None:
    payload = {**answer(), "human_approved": True}
    provider = ScriptedProvider([json.dumps(payload)])
    _, module = api()
    with pytest.raises(module.QualityJudgeError):
        judge(provider, max_invalid_retries=0).evaluate(inputs())
    assert len(provider.calls) == 1


@pytest.mark.parametrize(
    "error",
    [
        LLMError("secret-key private question"),
        TimeoutError("sensitive timeout"),
        RuntimeError("raw provider body"),
    ],
)
def test_provider_failures_are_safe_not_retried_as_bad_json_or_fabricated_scores(
    error: Exception, caplog: pytest.LogCaptureFixture
) -> None:
    _, module = api()
    provider = ScriptedProvider([error])
    with caplog.at_level(logging.WARNING):
        with pytest.raises(module.QualityJudgeError) as captured:
            judge(provider).evaluate(inputs())
    assert len(provider.calls) == 1
    assert captured.value.attempts == 1
    assert captured.value.latency_ms >= 0
    assert str(error) not in str(captured.value)
    assert str(error) not in caplog.text
    assert "PostgreSQL is used" not in caplog.text
    assert captured.value.error_type in {"PROVIDER_ERROR", "TIMEOUT"}


def test_input_budget_rejects_before_external_call_and_reports_no_attempt() -> None:
    provider = ScriptedProvider([])
    _, module = api()
    with pytest.raises(module.QualityJudgeError) as captured:
        judge(provider, max_input_characters=20).evaluate(inputs())
    assert captured.value.attempts == 0
    assert captured.value.error_type == "INPUT_LIMIT"
    assert not provider.calls


@pytest.mark.parametrize("attempts", [-1, 2, True, 0.5])
def test_invalid_retry_budget_is_rejected(attempts: object) -> None:
    with pytest.raises(ValueError):
        judge(ScriptedProvider([]), max_invalid_retries=attempts)


def test_response_budget_is_bounded_and_invalid_output_never_becomes_a_score() -> None:
    _, module = api()
    provider = ScriptedProvider(["x" * 101])
    with pytest.raises(module.QualityJudgeError) as captured:
        judge(provider, max_invalid_retries=0, max_response_characters=100).evaluate(inputs())
    assert captured.value.error_type == "INVALID_JUDGMENT"


def test_judge_cannot_assign_positive_factual_scores_without_anchored_claims() -> None:
    _, module = api()
    provider = ScriptedProvider(
        [json.dumps({"criteria": {"faithfulness": 2}, "behavior": "ANSWERED"})]
    )
    with pytest.raises(module.QualityJudgeError):
        judge(provider, max_invalid_retries=0).evaluate(inputs())


def test_judge_cannot_claim_faithfulness_with_an_incomplete_claim_list() -> None:
    _, module = api()
    payload = answer()
    payload["claims_complete"] = False
    provider = ScriptedProvider([json.dumps(payload)])
    with pytest.raises(module.QualityJudgeError):
        judge(provider, max_invalid_retries=0).evaluate(inputs())
