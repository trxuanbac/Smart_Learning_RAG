"""Synthetic reviewed cases test evaluation mechanics, never research outcomes."""

from importlib import import_module
from types import ModuleType
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from app.evaluation.answer_quality_schemas import AnswerQualityInput, QualityAssessment

import pytest
from pydantic import ValidationError

from app.rag.schemas import RetrievedChunk


def modules() -> tuple[ModuleType, ModuleType]:
    return import_module("app.evaluation.answer_quality_schemas"), import_module(
        "app.evaluation.answer_quality"
    )


def source(identifier: str = "source-1", text: str = "NL-DB-01 uses PostgreSQL.") -> RetrievedChunk:
    return RetrievedChunk(
        chunk_id=identifier,
        document_id="d1",
        document_name="Fixture.pdf",
        page_number=2,
        chunk_index=0,
        text=text,
        score=0.8,
        rank=1,
    )


def sample() -> "AnswerQualityInput":
    schema, _ = modules()
    return schema.AnswerQualityInput(
        question_id="q1",
        question="What database is used?",
        reference_answer="PostgreSQL.",
        system_answer="NL-DB-01 uses PostgreSQL. [Source](source:source-1)",
        sources=[source()],
        expected_behavior="ANSWERED",
    )


def assessment() -> "QualityAssessment":
    schema, _ = modules()
    return schema.QualityAssessment(
        criteria={"correctness": 2, "faithfulness": 2, "relevance": 1},
        behavior="ANSWERED",
        claims_complete=True,
        claims=[
            schema.ClaimAssessment(
                claim_id="claim-1",
                claim="NL-DB-01 uses PostgreSQL.",
                answer_quote=sample().system_answer,
                support_status="SUPPORTED",
                evidence_ids=["source-1"],
                evidence_quotes=[{"chunk_id": "source-1", "quote": "uses PostgreSQL"}],
                citation_reviewed=True,
                citations=[
                    {
                        "chunk_id": "source-1",
                        "supports_claim": True,
                        "reason": "The source identifies PostgreSQL.",
                        "quote": "uses PostgreSQL",
                    }
                ],
            )
        ],
    )


def test_trusted_claims_produce_explicit_denominators_not_an_overall_score() -> None:
    _, core = modules()
    metrics = core.quality_metrics(sample(), core.validate_assessment(sample(), assessment()))
    assert metrics["correctness"].value == 1
    assert metrics["correctness"].numerator == 2
    assert metrics["correctness"].denominator == 2
    assert metrics["correctness"].sample_count == 1
    assert metrics["relevance"].value == 0.5
    assert metrics["citation_precision"].value == 1
    assert metrics["citation_coverage"].value == 1
    assert "overall_score" not in metrics


def test_missing_labels_and_incomplete_claim_reviews_stay_unscored() -> None:
    schema, core = modules()
    metrics = core.quality_metrics(sample(), schema.QualityAssessment())
    for key in ("correctness", "faithfulness", "citation_precision", "citation_coverage"):
        assert metrics[key].value is None
        assert metrics[key].denominator == 0
    partial = assessment().model_copy(update={"claims_complete": False})
    assert core.quality_metrics(sample(), partial)["citation_coverage"].value is None


@pytest.mark.parametrize(
    "change",
    [
        {
            "evidence_ids": ["foreign"],
            "evidence_quotes": [{"chunk_id": "foreign", "quote": "uses PostgreSQL"}],
        },
        {"evidence_quotes": [{"chunk_id": "source-1", "quote": "uses MySQL"}]},
        {"answer_quote": "The document says MySQL."},
        {"answer_start": 1, "answer_end": 49},
        {
            "citations": [
                {
                    "chunk_id": "foreign",
                    "supports_claim": True,
                    "reason": "Invented",
                    "quote": "uses PostgreSQL",
                }
            ]
        },
    ],
)
def test_foreign_sources_invented_quotes_and_wrong_answer_spans_are_rejected(
    change: dict[str, object],
) -> None:
    schema, core = modules()
    raw = assessment().model_dump()
    raw["claims"][0].update(change)
    with pytest.raises((ValueError, ValidationError)):
        core.validate_assessment(sample(), schema.QualityAssessment.model_validate(raw))


def test_exact_unicode_answer_offsets_and_evidence_are_preserved() -> None:
    schema, core = modules()
    answer = "Trí tuệ nhân tạo hỗ trợ học tập. [Nguồn](source:source-1)"
    inputs = schema.AnswerQualityInput(
        question_id="vi",
        question="AI hỗ trợ gì?",
        reference_answer="Hỗ trợ học tập.",
        system_answer=answer,
        sources=[source(text="Trí tuệ nhân tạo hỗ trợ học tập.")],
    )
    raw = assessment().model_dump()
    raw["claims"][0].update(
        {
            "claim": "AI hỗ trợ học tập.",
            "answer_quote": answer,
            "answer_start": 0,
            "answer_end": len(answer),
            "evidence_quotes": [{"chunk_id": "source-1", "quote": "hỗ trợ học tập"}],
            "citations": [
                {
                    "chunk_id": "source-1",
                    "supports_claim": True,
                    "reason": "Nguồn hỗ trợ nhận định.",
                    "quote": "hỗ trợ học tập",
                }
            ],
        }
    )
    result = core.validate_assessment(inputs, schema.QualityAssessment.model_validate(raw))
    assert result.claims[0].answer_quote == answer


@pytest.mark.parametrize("score", [True, "2", -1, 3, 0.5, float("nan")])
def test_scores_are_strict_bounded_rubric_values(score: object) -> None:
    schema, _ = modules()
    with pytest.raises(ValidationError):
        schema.QualityCriteria(correctness=score)


def test_unreviewed_citations_do_not_increase_precision_or_coverage() -> None:
    schema, core = modules()
    raw = assessment().model_dump()
    raw["claims"][0]["citation_reviewed"] = False
    raw["claims"][0]["citations"][0].update({"supports_claim": None, "quote": None})
    metrics = core.quality_metrics(sample(), schema.QualityAssessment.model_validate(raw))
    assert metrics["citation_precision"].value is None
    assert metrics["citation_coverage"].value is None


def test_missing_or_unsupported_citations_count_after_explicit_review_only() -> None:
    schema, core = modules()
    inputs = sample().model_copy(update={"system_answer": "NL-DB-01 uses PostgreSQL."})
    raw = assessment().model_dump()
    raw["claims"][0].update({"answer_quote": inputs.system_answer, "citations": []})
    metrics = core.quality_metrics(inputs, schema.QualityAssessment.model_validate(raw))
    assert metrics["citation_precision"].value is None
    assert metrics["citation_coverage"].value == 0
    raw = assessment().model_dump()
    raw["claims"][0]["citations"][0].update({"supports_claim": False, "quote": None})
    metrics = core.quality_metrics(sample(), schema.QualityAssessment.model_validate(raw))
    assert metrics["citation_precision"].value == 0
    assert metrics["citation_coverage"].value == 0


def test_citation_review_cannot_skip_an_actual_trusted_link() -> None:
    schema, core = modules()
    inputs = sample().model_copy(
        update={
            "system_answer": sample().system_answer + " [Other](source:source-2)",
            "sources": [source(), source("source-2", "No database details.")],
        }
    )
    raw = assessment().model_dump()
    raw["claims"][0]["answer_quote"] = inputs.system_answer
    with pytest.raises(ValueError, match="citation"):
        core.validate_assessment(inputs, schema.QualityAssessment.model_validate(raw))


def test_aggregation_uses_reviewed_values_and_separate_refusal_denominators() -> None:
    schema, core = modules()
    refused = schema.QualityAssessment(behavior="REFUSAL", criteria={"correctness": 0})
    summary = core.summarize_quality(
        [
            (sample(), assessment()),
            (sample().model_copy(update={"expected_behavior": "REFUSAL"}), refused),
            (sample(), schema.QualityAssessment()),
        ]
    )
    assert summary["correctness"].value == 0.5
    assert summary["correctness"].sample_count == 2
    assert summary["correct_refusal_rate"].value == 1
    assert summary["correct_refusal_rate"].denominator == 1
    assert summary["incorrect_refusal_rate"].value == 0
    assert summary["incorrect_refusal_rate"].denominator == 1
    assert core.summarize_quality([])["correctness"].value is None


def test_kappa_requires_two_pairs_ignores_missing_and_reports_undefined_cases() -> None:
    _, core = modules()
    result = core.cohens_kappa(
        {"a": 0, "b": 0, "c": 1, "d": 1, "empty": None},
        {"a": 0, "b": 1, "c": 1, "d": 1, "empty": 2},
    )
    assert result.paired_count == 4
    assert result.observed_agreement == 0.75
    assert result.expected_agreement == 0.5
    assert result.value == 0.5
    assert core.cohens_kappa({"a": 1}, {"a": 1}).value is None
    assert core.cohens_kappa({"a": 1, "b": 1}, {"a": 1, "b": 1}).value is None
    assert core.cohens_kappa({"a": None}, {"a": None}).paired_count == 0


def test_duplicate_sources_claims_and_unknown_fields_are_rejected() -> None:
    schema, core = modules()
    with pytest.raises(ValidationError):
        schema.AnswerQualityInput(**{**sample().model_dump(), "sources": [source(), source()]})
    with pytest.raises(ValidationError):
        schema.QualityAssessment(approved=True)
    raw = assessment().model_dump()
    raw["claims"] *= 2
    with pytest.raises((ValueError, ValidationError)):
        core.validate_assessment(sample(), schema.QualityAssessment.model_validate(raw))
