"""Validate anchored quality reviews and compute transparent, nullable metrics."""

from collections import Counter
from math import isfinite
from typing import Mapping

from markdown_it import MarkdownIt

from app.evaluation.answer_quality_schemas import (
    AnswerQualityInput,
    QualityAssessment,
    QualityMetric,
    ReviewerAgreement,
)
from app.rag.context_selection import _citation_ids

CRITERIA = ("correctness", "faithfulness", "relevance", "completeness", "refusal")
METRICS = (
    *CRITERIA,
    "citation_precision",
    "citation_coverage",
    "correct_refusal_rate",
    "incorrect_refusal_rate",
)


def _quote_citations(quote: str, answer: str) -> set[str]:
    """Reuse canonical CommonMark citation parsing with the answer's references."""
    environment: dict = {}
    MarkdownIt("commonmark").parse(answer, environment)
    definitions = "\n".join(
        f"[{name}]: <{reference['href']}>"
        for name, reference in environment.get("references", {}).items()
    )
    return _citation_ids(quote + "\n\n" + definitions)


def validate_assessment(
    inputs: AnswerQualityInput, assessment: QualityAssessment
) -> QualityAssessment:
    """Reject forged sources, quotes, answer spans and omitted citation reviews.

    Quote checks establish provenance, not semantic correctness. Human or AI
    judgments remain labeled by their origin; this function cannot approve them.
    """
    # model_copy() can bypass Pydantic validation, so validate again at boundaries.
    inputs = AnswerQualityInput.model_validate(inputs.model_dump())
    assessment = QualityAssessment.model_validate(assessment.model_dump())
    trusted = {source.chunk_id: source for source in inputs.sources}
    for claim in assessment.claims:
        if claim.answer_start is not None:
            if inputs.system_answer[claim.answer_start : claim.answer_end] != claim.answer_quote:
                raise ValueError("Claim offsets do not match the exact answer quote")
        elif claim.answer_quote not in inputs.system_answer:
            raise ValueError("Claim quote is not present in the generated answer")
        elif inputs.system_answer.count(claim.answer_quote) > 1:
            raise ValueError("Repeated answer quotes require exact offsets")
        if set(claim.evidence_ids) - trusted.keys():
            raise ValueError("Claim evidence references an untrusted source")
        quoted = set()
        for evidence in claim.evidence_quotes:
            if (
                evidence.chunk_id not in trusted
                or evidence.quote not in trusted[evidence.chunk_id].text
            ):
                raise ValueError("Claim evidence quote is not present in its trusted source")
            quoted.add(evidence.chunk_id)
        if quoted != set(claim.evidence_ids):
            raise ValueError("Every declared evidence ID must have an exact evidence quote")
        if (
            claim.support_status in {"SUPPORTED", "PARTIALLY_SUPPORTED", "CONTRADICTED"}
            and not quoted
        ):
            raise ValueError("A supported or contradicted claim requires quoted evidence")
        actual = _quote_citations(claim.answer_quote, inputs.system_answer)
        declared = {citation.chunk_id for citation in claim.citations}
        if declared - trusted.keys():
            raise ValueError("A citation judgment references an untrusted source")
        if declared != actual & trusted.keys():
            raise ValueError("Claim citation assessments must cover its actual trusted citations")
        for citation in claim.citations:
            if citation.quote is not None and citation.quote not in trusted[citation.chunk_id].text:
                raise ValueError("Citation evidence quote is not present in its trusted source")
    return assessment


def _metric(
    numerator: float | None = None, denominator: int = 0, sample_count: int = 0
) -> QualityMetric:
    return QualityMetric(
        value=numerator / denominator if denominator and numerator is not None else None,
        numerator=numerator,
        denominator=denominator,
        sample_count=sample_count,
    )


def quality_metrics(
    inputs: AnswerQualityInput, assessment: QualityAssessment
) -> dict[str, QualityMetric]:
    """Compute one review: normalized rubric cells and explicitly reviewed claims.

    Citation coverage is unscored until the reviewer declares the claim list
    complete and finishes every citation-required claim. Precision includes only
    explicit semantic citation judgments, plus structurally invalid citations in
    claims whose citation review is complete. Unreviewed rows are never zero.
    """
    assessment = validate_assessment(inputs, assessment)
    metrics = {name: _metric() for name in METRICS}
    for name in CRITERIA:
        score = getattr(assessment.criteria, name)
        if score is not None:
            metrics[name] = _metric(float(score), 2, 1)
    reviewed = [
        citation.supports_claim
        for claim in assessment.claims
        for citation in claim.citations
        if citation.supports_claim is not None
    ]
    unknown = sum(
        len(
            _quote_citations(claim.answer_quote, inputs.system_answer)
            - {source.chunk_id for source in inputs.sources}
        )
        for claim in assessment.claims
        if claim.citation_reviewed
    )
    if reviewed or unknown:
        metrics["citation_precision"] = _metric(
            float(sum(reviewed)), len(reviewed) + unknown, len(reviewed) + unknown
        )
    required = [claim for claim in assessment.claims if claim.requires_citation]
    if (
        assessment.claims_complete
        and required
        and all(claim.citation_reviewed for claim in required)
    ):
        supported = sum(
            any(citation.supports_claim is True for citation in claim.citations)
            for claim in required
        )
        metrics["citation_coverage"] = _metric(float(supported), len(required), len(required))
    if inputs.expected_behavior is not None and assessment.behavior is not None:
        name = (
            "correct_refusal_rate"
            if inputs.expected_behavior == "REFUSAL"
            else "incorrect_refusal_rate"
        )
        metrics[name] = _metric(float(assessment.behavior == "REFUSAL"), 1, 1)
    return metrics


def summarize_quality(
    reviews: list[tuple[AnswerQualityInput, QualityAssessment]],
) -> dict[str, QualityMetric]:
    """Pool actual numerators/denominators; missing dimensions remain unscored."""
    measured = [quality_metrics(inputs, assessment) for inputs, assessment in reviews]
    summary = {}
    for name in METRICS:
        rows = [row[name] for row in measured if row[name].value is not None]
        summary[name] = _metric(
            sum(row.numerator for row in rows) if rows else None,
            sum(row.denominator for row in rows),
            sum(row.sample_count for row in rows),
        )
    return summary


def cohens_kappa(
    reviewer_a: Mapping[str, int | str | None],
    reviewer_b: Mapping[str, int | str | None],
) -> ReviewerAgreement:
    """Unweighted agreement on shared, reviewed items; never invent definedness.

    A minimum of two pairs is required. If both raters use one identical
    category, expected agreement is one and kappa is mathematically undefined.
    """
    for ratings in (reviewer_a, reviewer_b):
        for key, value in ratings.items():
            if not isinstance(key, str) or not key.strip():
                raise ValueError("Agreement items require nonblank string identities")
            if value is not None and (
                type(value) not in (int, str) or isinstance(value, str) and not value.strip()
            ):
                raise ValueError("Agreement labels must be integers, nonblank strings or null")
    pairs = [
        (reviewer_a[key], reviewer_b[key])
        for key in sorted(reviewer_a.keys() & reviewer_b.keys())
        if reviewer_a[key] is not None and reviewer_b[key] is not None
    ]
    count = len(pairs)
    if count < 2:
        return ReviewerAgreement(
            value=None, paired_count=count, observed_agreement=None, expected_agreement=None
        )
    first, second = Counter(a for a, _ in pairs), Counter(b for _, b in pairs)
    observed = sum(a == b for a, b in pairs) / count
    expected = (
        sum(first[label] * second[label] for label in first.keys() | second.keys()) / count**2
    )
    value = None if expected == 1 else (observed - expected) / (1 - expected)
    if value is not None and not isfinite(value):
        value = None
    return ReviewerAgreement(
        value=value, paired_count=count, observed_agreement=observed, expected_agreement=expected
    )
