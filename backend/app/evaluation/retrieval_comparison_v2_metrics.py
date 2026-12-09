"""Exact locator relevance with honest annotation and repeated-question denominators."""

from __future__ import annotations

from collections import defaultdict
from math import log2
from statistics import fmean
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    from app.evaluation.retrieval_comparison_v2_schemas import (
        ComparisonGold,
        ComparisonV2Observation,
        RetrievalComparisonV2Config,
    )
    from app.evaluation.schemas import EvaluationQuestion

QUALITY_METRICS = (
    "hit_at_1",
    "hit_at_3",
    "hit_at_5",
    "mrr",
    "known_source_coverage_at_k",
    "precision_at_k",
    "recall_at_k",
    "ndcg_at_k",
    "average_precision_at_k",
)


def source_ranking_metrics(
    observed: list[tuple[str, int]],
    gold: list[tuple[str, int, int | None]],
    *,
    top_k: int,
    relevance_complete: bool,
    graded: bool,
) -> dict[str, float | None]:
    """Score first occurrences only; AP@K divides by all declared relevant locators.

    Precision@K divides by K including unfilled slots. Primary-only labels measure
    known-source coverage/Hit/MRR, not exhaustive recall or precision. Graded nDCG
    needs every positive source grade; binary nDCG uses explicitly exhaustive labels.
    """
    if type(top_k) is not int or top_k < 1:
        raise ValueError("top_k must be a positive integer")
    if type(relevance_complete) is not bool or type(graded) is not bool:
        raise ValueError("Relevance policies must be explicit booleans")
    for identity, page, grade in gold:
        if (
            not isinstance(identity, str)
            or not identity.strip()
            or type(page) is not int
            or page < 1
            or (grade is not None and (type(grade) is not int or not 1 <= grade <= 3))
        ):
            raise ValueError(
                "Gold requires document IDs, positive locator ordinals, and optional grades 1..3"
            )
    expected = {(identity, page): grade for identity, page, grade in gold}
    if len(expected) != len(gold):
        raise ValueError("Duplicate gold locator")
    if not expected:
        return dict.fromkeys(QUALITY_METRICS)
    selected = observed[:top_k]
    seen: set[tuple[str, int]] = set()
    ranks: list[int] = []
    dcg = 0.0
    grades_available = not graded or all(grade is not None for grade in expected.values())
    for rank, source in enumerate(selected, start=1):
        if source in expected and source not in seen:
            ranks.append(rank)
            if grades_available:
                grade = expected[source] if graded else 1
                assert grade is not None
                dcg += (2**grade - 1) / log2(rank + 1)
        seen.add(source)
    first = ranks[0] if ranks else None
    values: dict[str, float | None] = {
        **{
            f"hit_at_{k}": float(first is not None and first <= k) if top_k >= k else None
            for k in (1, 3, 5)
        },
        "mrr": 1 / first if first else 0.0,
        "known_source_coverage_at_k": len(ranks) / len(expected),
        "precision_at_k": len(ranks) / top_k if relevance_complete else None,
        "recall_at_k": len(ranks) / len(expected) if relevance_complete else None,
        "average_precision_at_k": sum(i / rank for i, rank in enumerate(ranks, 1)) / len(expected)
        if relevance_complete
        else None,
        "ndcg_at_k": None,
    }
    if relevance_complete and grades_available:
        ideal_grades = sorted((grade if graded else 1 for grade in expected.values()), reverse=True)
        ideal = sum(
            (2**grade - 1) / log2(rank + 1) for rank, grade in enumerate(ideal_grades[:top_k], 1)
        )
        values["ndcg_at_k"] = dcg / ideal
    return values


def _aggregate(values: list[float]) -> dict[str, float | int | None]:
    return {
        "value": fmean(values) if values else None,
        "numerator": sum(values) if values else None,
        "denominator": len(values),
        "sample_count": len(values),
    }


def _percentile(values: list[float], quantile: float) -> float:
    ordered = sorted(values)
    position = (len(ordered) - 1) * quantile
    lower = int(position)
    upper = min(lower + 1, len(ordered) - 1)
    return ordered[lower] + (ordered[upper] - ordered[lower]) * (position - lower)


def summarize_observations(
    observations: list[ComparisonV2Observation],
    questions: list[EvaluationQuestion],
    gold: ComparisonGold,
    config: RetrievalComparisonV2Config,
) -> dict[str, Any]:
    """Average repetitions inside each question before paired/macro quality statistics."""
    question_map = {row.question_id: row for row in questions}
    gold_map = {row.question_id: row for row in gold.questions}
    groups: dict[str, dict[str, list[ComparisonV2Observation]]] = defaultdict(
        lambda: defaultdict(list)
    )
    for row in observations:
        groups[row.strategy][row.question_id].append(row)
    per_question: dict[str, dict[str, dict[str, float | None]]] = {}
    strategies: dict[str, Any] = {}
    for strategy, grouped in sorted(groups.items()):
        per_question[strategy] = {}
        for question_id, repeats in grouped.items():
            labels = gold_map[question_id]
            measured = [
                source_ranking_metrics(
                    [(source.document_id, source.page_number) for source in row.sources],
                    [
                        (source.document_id, source.page_number, source.grade)
                        for source in labels.sources
                    ],
                    top_k=config.top_k,
                    relevance_complete=labels.relevance_complete,
                    graded=labels.graded,
                )
                for row in repeats
            ]
            per_question[strategy][question_id] = {
                name: fmean(values)
                if (values := [m[name] for m in measured if m[name] is not None])
                else None
                for name in QUALITY_METRICS
            }
            per_question[strategy][question_id]["latency_ms"] = fmean(
                row.latency_ms for row in repeats
            )
            per_question[strategy][question_id]["candidate_return_rate"] = (
                fmean(float(bool(row.sources)) for row in repeats)
                if question_map[question_id].question_type == "OUT_OF_SCOPE"
                else None
            )
        latency = [row.latency_ms for repeats in grouped.values() for row in repeats]
        quality = per_question[strategy]
        strategies[strategy] = {
            "metrics": {
                **{
                    name: _aggregate(
                        [row[name] for row in quality.values() if row[name] is not None]
                    )
                    for name in (*QUALITY_METRICS, "candidate_return_rate")
                },
                "answer_refusal_rate": _aggregate([]),
                "embedding_cost": _aggregate([]),
                "reranking_cost": _aggregate([]),
            },
            "latency": {
                "average_ms": fmean(latency),
                "p50_ms": _percentile(latency, 0.5),
                "p95_ms": _percentile(latency, 0.95),
                "invocation_count": len(latency),
                "question_count": len(grouped),
            },
        }
    differences: dict[str, Any] = {}
    baseline = per_question.get("vector", {})
    for strategy, pairs in per_question.items():
        if strategy == "vector":
            continue
        differences[f"{strategy}_minus_vector"] = {
            name: _aggregate(
                [
                    row[name] - baseline[question_id][name]
                    for question_id, row in pairs.items()
                    if row[name] is not None and baseline[question_id][name] is not None
                ]
            )
            for name in (*QUALITY_METRICS, "candidate_return_rate", "latency_ms")
        }
    return {
        "total_questions": len(questions),
        "scored_questions": sum(q.question_type != "OUT_OF_SCOPE" for q in questions),
        "out_of_scope_questions": sum(q.question_type == "OUT_OF_SCOPE" for q in questions),
        "repetitions": config.repetitions,
        "top_k": config.top_k,
        "strategies": strategies,
        "paired_differences": differences,
        "interpretation": "Descriptive paired question means; repeats are not independent labels; unknown judgments stay null; primary-only gold cannot establish exhaustive Recall/Precision/nDCG/AP; no answer quality/refusal, monetary costs, statistical significance or human approval is inferred. Latency is in-memory exact search, not Chroma production latency; small-sample p95 is unstable.",
    }
