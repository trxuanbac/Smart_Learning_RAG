"""Summaries of actual human scores, source matches and exact OOS refusals."""

from pathlib import Path
from statistics import fmean
from typing import Any
from app.evaluation.generation_evaluator import ANSWER_COLUMNS
from app.evaluation.research_analysis import number
from app.evaluation.research_io import read_csv
from app.rag.prompt_builder import INSUFFICIENT_CONTEXT_ANSWER


def summarize_manual_answers(path: Path, generation_csv: Path | None = None) -> dict[str, Any]:
    """Aggregate filled rubric cells only; blank cells remain unscored."""
    rows = read_csv(path, set(ANSWER_COLUMNS), allow_empty=True)
    if len({row["question_id"] for row in rows}) != len(rows) or any(
        not row["question_id"].strip() for row in rows
    ):
        raise ValueError("Duplicate/blank manual question_id")
    if any(
        row["question_type"] not in {"FACTUAL", "DEFINITION", "COMPARISON", "SYNTHESIS"}
        for row in rows
    ):
        raise ValueError("Manual answer rubric covers in-scope questions only")
    if generation_csv is not None and rows:
        answers = read_csv(generation_csv, {"question_id", "reference_answer", "system_answer"})
        expected = {row["question_id"]: row for row in answers}
        if {row["question_id"] for row in rows} != set(expected):
            raise ValueError("Manual score template does not match generated questions")
        for row in rows:
            if any(
                row[key] != expected[row["question_id"]][key]
                for key in ("reference_answer", "system_answer")
            ):
                raise ValueError("Manual score references a different generated answer")
    summary: dict[str, Any] = {"total_questions": len(rows)}
    for name in ("correctness_score", "faithfulness_score", "citation_score"):
        values = []
        for row in rows:
            if not row[name].strip():
                continue
            value = number(row[name], name, maximum=2)
            if not value.is_integer():
                raise ValueError("Rubric scores must be integers 0, 1 or 2")
            values.append(int(value))
        summary[name] = {
            "count": len(values),
            "average": fmean(values) if values else None,
            "distribution": {point: values.count(point) for point in (0, 1, 2)},
        }
    return summary


def citation_statistics(path: Path) -> dict[str, Any]:
    rows = read_csv(path, {"question_id", "document_citation_correct", "page_citation_correct"})
    if len({row["question_id"] for row in rows}) != len(rows):
        raise ValueError("Duplicate citation question_id")
    documents = []
    pages = []
    for row in rows:
        doc = number(row["document_citation_correct"], "document citation", maximum=1)
        page = number(row["page_citation_correct"], "page citation", maximum=1)
        if not doc.is_integer() or not page.is_integer() or page > doc:
            raise ValueError("Page correctness requires document correctness; both must be 0/1")
        documents.append(doc)
        pages.append(page)
    return {
        "total_questions": len(rows),
        "document_citation_accuracy": fmean(documents),
        "page_citation_accuracy": fmean(pages),
    }


def out_of_scope_statistics(path: Path) -> dict[str, Any]:
    rows = read_csv(
        path,
        {
            "question_id",
            "system_answer",
            "rejected_correctly",
            "retrieved_count",
            "max_similarity_score",
        },
    )
    if len({row["question_id"] for row in rows}) != len(rows):
        raise ValueError("Duplicate OOS question_id")
    rejected = []
    for row in rows:
        value = row["rejected_correctly"].strip().lower()
        if value not in {"true", "false", "1", "0"}:
            raise ValueError("rejected_correctly must be an explicit boolean")
        correct = value in {"true", "1"}
        if correct != (row["system_answer"].strip() == INSUFFICIENT_CONTEXT_ANSWER):
            raise ValueError("OOS flag conflicts with the documented exact-refusal rule")
        count = number(row["retrieved_count"], "retrieved_count")
        if not count.is_integer():
            raise ValueError("retrieved_count must be an integer")
        if count and not row["max_similarity_score"].strip():
            raise ValueError("Missing similarity score for nonempty retrieval")
        if row["max_similarity_score"].strip():
            from math import isfinite

            score = float(row["max_similarity_score"])
            if not isfinite(score) or not -1 <= score <= 1:
                raise ValueError("Invalid cosine score")
        rejected.append(int(correct))
    return {
        "total_questions": len(rows),
        "rejected_questions": sum(rejected),
        "out_of_scope_rejection_rate": fmean(rejected),
    }
