"""Evidence-based retrieval diagnostics and transparent configuration ranking."""

import json
from math import isfinite
from pathlib import Path
from typing import Any
from app.evaluation.research_io import read_csv, write_csv
from app.evaluation.experiment_runner import ExperimentConfig

RETRIEVAL_COLUMNS = {
    "experiment_id",
    "chunk_size",
    "chunk_overlap",
    "top_k",
    "total_questions",
    "hit_at_1",
    "hit_at_3",
    "hit_at_5",
    "mrr",
    "average_latency_ms",
}


def number(value: str | int | float, name: str, *, maximum: float | None = None) -> float:
    """Reject missing/nonfinite/out-of-range measurements instead of imputing zero."""
    result = float(value)
    if not isfinite(result) or result < 0 or maximum is not None and result > maximum:
        raise ValueError(f"Invalid measured {name}")
    return result


def source_metadata(payload: str) -> list[dict[str, Any]]:
    """Read recorded source identity/page/score evidence, never guessed rank metadata."""
    try:
        sources = json.loads(payload)
    except (json.JSONDecodeError, TypeError) as exc:
        raise ValueError("Invalid retrieved source JSON") from exc
    if not isinstance(sources, list):
        raise ValueError("Retrieved sources must be a JSON list")
    for source in sources:
        if (
            not isinstance(source, dict)
            or not isinstance(source.get("document_id"), str)
            or not source["document_id"].strip()
        ):
            raise ValueError("Retrieved source has no valid document_id")
        if (
            not isinstance(source.get("page_number"), int)
            or isinstance(source["page_number"], bool)
            or source["page_number"] < 1
        ):
            raise ValueError("Retrieved source has invalid original page")
        score = float(source.get("score", float("nan")))
        if not isfinite(score) or not -1 <= score <= 1:
            raise ValueError("Retrieved source has invalid cosine score")
    return sources


def load_retrieval_results(path: Path) -> list[dict[str, str]]:
    rows = read_csv(path, RETRIEVAL_COLUMNS)
    seen = set()
    for row in rows:
        config = ExperimentConfig.model_validate(
            {key: row[key] for key in ("experiment_id", "chunk_size", "chunk_overlap", "top_k")}
        )
        if config.experiment_id in seen:
            raise ValueError("Duplicate experiment_id")
        seen.add(config.experiment_id)
        total = number(row["total_questions"], "total_questions")
        if total < 1 or not total.is_integer():
            raise ValueError("total_questions must be a positive integer")
        for name in ("hit_at_1", "hit_at_3", "hit_at_5", "mrr"):
            if row[name].strip():
                number(row[name], name, maximum=1)
            if (
                name.startswith("hit_at_")
                and config.top_k < int(name.rsplit("_", 1)[1])
                and row[name].strip()
            ):
                raise ValueError("Hit@k was reported beyond the actual top_k")
        number(row["average_latency_ms"], "average_latency_ms")
    return rows


def order_experiments(rows: list[dict[str, str]]) -> list[dict[str, Any]]:
    """Order validated comparable observations without choosing production settings."""
    eligible = []
    unmeasured = []
    for row in rows:
        if all(row[name].strip() for name in ("hit_at_5", "mrr", "hit_at_1")):
            eligible.append(row)
        else:
            unmeasured.append(row)
    eligible.sort(
        key=lambda row: (
            -float(row["hit_at_5"]),
            -float(row["mrr"]),
            -float(row["hit_at_1"]),
            float(row["average_latency_ms"]),
            row["experiment_id"],
        )
    )
    ranked = [
        {"rank": rank, "ranking_status": "RANKED", **row} for rank, row in enumerate(eligible, 1)
    ]
    ranked.extend(
        {
            "rank": None,
            "ranking_status": "HIT_AT_5_NOT_MEASURED"
            if not row["hit_at_5"].strip()
            else "INCOMPLETE_MEASUREMENTS",
            **row,
        }
        for row in sorted(unmeasured, key=lambda row: row["experiment_id"])
    )
    return ranked


def rank_experiments(source: Path, output: Path) -> list[dict[str, Any]]:
    """Export lexicographic rank, leaving missing Hit@5 runs unranked."""
    ranked = order_experiments(load_retrieval_results(source))
    write_csv(output, ranked, list(ranked[0]))
    return ranked


def analyze_retrieval_errors(
    source: Path, output: Path, score_threshold: float
) -> list[dict[str, Any]]:
    """Report observed candidate failures and review flags; do not infer unseen ranks."""
    if not isfinite(score_threshold) or not -1 <= score_threshold <= 1:
        raise ValueError("Invalid score threshold")
    rows = read_csv(
        source,
        {
            "experiment_id",
            "question_id",
            "question_type",
            "expected_document_id",
            "expected_page_number",
            "rank_found",
            "top_k",
            "retrieved_sources",
            "diagnostic_sources",
        },
    )
    errors = []
    seen = set()
    for row in rows:
        identity = (row["experiment_id"], row["question_id"])
        if identity in seen:
            raise ValueError("Duplicate experiment/question result")
        seen.add(identity)
        sources = source_metadata(row["retrieved_sources"])
        diagnostic = source_metadata(row["diagnostic_sources"])
        top_k = int(row["top_k"])
        if top_k < 1 or len(sources) > top_k:
            raise ValueError("Invalid top_k/result length")
        categories = []
        evidence = []
        if row["question_type"] == "OUT_OF_SCOPE":
            if any(float(item["score"]) >= score_threshold for item in sources):
                categories.append("OUT_OF_SCOPE_CANDIDATES_ABOVE_THRESHOLD")
                evidence.append(
                    "Candidate score exceeds the stated threshold; actual refusal must be evaluated separately"
                )
        else:
            expected_id = row["expected_document_id"]
            page = int(row["expected_page_number"])
            matching = [
                (i, item)
                for i, item in enumerate(sources, 1)
                if item["document_id"] == expected_id and item["page_number"] == page
            ]
            rank = matching[0][0] if matching else None
            if (int(row["rank_found"]) if row["rank_found"] else None) != rank:
                raise ValueError("rank_found conflicts with recorded sources")
            if rank is None:
                if not any(item["document_id"] == expected_id for item in sources):
                    categories.append("EXPECTED_DOCUMENT_NOT_IN_TOP_K")
                else:
                    categories.append("DOCUMENT_FOUND_WRONG_PAGE")
                diagnostic_rank = next(
                    (
                        i
                        for i, item in enumerate(diagnostic, 1)
                        if item["document_id"] == expected_id and item["page_number"] == page
                    ),
                    None,
                )
                if diagnostic_rank is not None and diagnostic_rank > top_k:
                    categories.append("EXPECTED_SOURCE_BEYOND_TOP_K_CONFIRMED")
                    evidence.append(
                        f"Expected ID+page observed at diagnostic rank {diagnostic_rank}"
                    )
                elif not diagnostic:
                    evidence.append("No diagnostic evidence; location outside Top-K is unknown")
                else:
                    evidence.append(
                        f"Expected source not confirmed beyond Top-K within {len(diagnostic)} recorded candidates"
                    )
                if row["question_type"] in ("COMPARISON", "SYNTHESIS"):
                    categories.append("COMPARISON_SYNTHESIS_REVIEW")
                    evidence.append(
                        "Review multi-chunk evidence manually; question type alone does not prove the cause"
                    )
            if not sources or max(float(item["score"]) for item in sources) < score_threshold:
                categories.append("LOW_RETRIEVED_SIMILARITY")
            elif matching and float(matching[0][1]["score"]) < score_threshold:
                categories.append("EXPECTED_SOURCE_BELOW_THRESHOLD")
        if categories:
            errors.append(
                {
                    **{
                        key: row.get(key, "")
                        for key in (
                            "experiment_id",
                            "question_id",
                            "question_type",
                            "expected_document_id",
                            "expected_page_number",
                            "rank_found",
                            "diagnostic_rank_found",
                            "top_1_document_id",
                            "top_1_page_number",
                            "top_1_score",
                        )
                    },
                    "score_threshold": score_threshold,
                    "error_categories": ";".join(categories),
                    "evidence": "; ".join(evidence),
                }
            )
    columns = (
        "experiment_id",
        "question_id",
        "question_type",
        "expected_document_id",
        "expected_page_number",
        "rank_found",
        "diagnostic_rank_found",
        "top_1_document_id",
        "top_1_page_number",
        "top_1_score",
        "score_threshold",
        "error_categories",
        "evidence",
    )
    write_csv(output, errors, columns)
    return errors
