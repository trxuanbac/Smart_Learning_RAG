"""Selected-configuration RAG measurements, human scoring templates and source matches."""

import json
from math import ceil, floor
from pathlib import Path
from statistics import fmean
from tempfile import TemporaryDirectory
from time import perf_counter
from typing import Any
from app.core.config import Settings
from app.evaluation.experiment_runner import ExperimentConfig
from app.evaluation.schemas import EvaluationQuestion
from app.evaluation.performance import _MeasuredLLMProvider
from app.evaluation.research_analysis import number, source_metadata
from app.evaluation.research_io import read_csv, write_csv, write_json, sha256_file
from app.rag.llms.base import LLMProvider
from app.rag.prompt_builder import RAGPromptBuilder, INSUFFICIENT_CONTEXT_ANSWER
from app.rag.retriever import Retriever
from app.rag.schemas import RetrievedChunk
from app.rag.service import RAGService

ANSWER_COLUMNS = (
    "question_id",
    "question_type",
    "reference_answer",
    "system_answer",
    "correctness_score",
    "faithfulness_score",
    "citation_score",
    "notes",
)


class _MeasuredRetriever(Retriever):
    """Observe the real Retriever once per question without duplicating retrieval logic."""

    def __init__(self, delegate: Retriever) -> None:
        self.delegate = delegate
        self.latency_ms: float | None = None
        self.chunks: list[RetrievedChunk] = []

    def retrieve(
        self,
        question: str,
        top_k: int = 5,
        document_ids: list[str] | None = None,
        score_threshold: float | None = None,
    ) -> list[RetrievedChunk]:
        start = perf_counter()
        self.chunks = self.delegate.retrieve(
            question, top_k=top_k, document_ids=document_ids, score_threshold=score_threshold
        )
        self.latency_ms = (perf_counter() - start) * 1000
        return self.chunks


def latency_summary(values: list[float]) -> dict[str, Any]:
    """Linear-interpolated percentiles; no observations means null, not zero."""
    ordered = sorted(number(value, "latency") for value in values)

    def percentile(p: float) -> float | None:
        if not ordered:
            return None
        position = (len(ordered) - 1) * p
        lo, hi = floor(position), ceil(position)
        return ordered[lo] + (ordered[hi] - ordered[lo]) * (position - lo)

    return {
        "count": len(values),
        "average_ms": fmean(ordered) if ordered else None,
        "p50_ms": percentile(0.5),
        "p95_ms": percentile(0.95),
    }


def protect_manual_scores(path: Path) -> None:
    """Refuse to overwrite any manually entered score or note before paid calls."""
    if not path.exists():
        return
    rows = read_csv(path, set(ANSWER_COLUMNS), allow_empty=True)
    if any(
        row[name].strip()
        for row in rows
        for name in ("correctness_score", "faithfulness_score", "citation_score", "notes")
    ):
        raise ValueError(
            "Existing manual scores/notes are protected; use a different output directory"
        )


def evaluate_answers(
    questions: list[EvaluationQuestion],
    retriever: Retriever,
    llm_provider: LLMProvider,
    settings: Settings,
    config: ExperimentConfig,
    output_directory: Path,
    metadata: dict[str, Any],
    *,
    out_of_scope: bool = False,
) -> list[dict[str, Any]]:
    """Measure actual RAG answers; never automatically fill human correctness scores."""
    selected = [q for q in questions if (q.question_type == "OUT_OF_SCOPE") == out_of_scope]
    if not selected:
        raise ValueError("WAITING_FOR_DATA: no questions for the selected evaluation mode")
    if len({q.question_id for q in questions}) != len(questions):
        raise ValueError("Duplicate question_id")
    if config.top_k > 20:
        raise ValueError("Selected top_k exceeds the current RAGService limit of 20")
    if not out_of_scope and (output_directory / "citation_results.csv").exists():
        raise ValueError(
            "Existing citation results refer to the previous answers; use a fresh output directory"
        )
    if not out_of_scope:
        protect_manual_scores(output_directory / "answer_evaluation.csv")
    observed = _MeasuredRetriever(retriever)
    measured_llm = _MeasuredLLMProvider(llm_provider)
    rag = RAGService(observed, measured_llm, RAGPromptBuilder(), settings=settings)
    rows = []
    manual = []
    audit = []
    for question in selected:
        measured_llm.latency_ms = None
        observed.latency_ms = None
        observed.chunks = []
        start = perf_counter()
        answer = rag.ask(
            question.question, top_k=config.top_k, score_threshold=settings.rag_score_threshold
        )
        elapsed = (perf_counter() - start) * 1000
        sources = [chunk.model_dump() for chunk in answer.sources]
        common = {
            "question_id": question.question_id,
            "question": question.question,
            "system_answer": answer.answer,
        }
        timing = {
            "latency_ms": elapsed,
            "retrieval_latency_ms": observed.latency_ms,
            "llm_latency_ms": measured_llm.latency_ms,
        }
        if out_of_scope:
            row = {
                **common,
                "retrieved_count": len(observed.chunks),
                "max_similarity_score": max(
                    (chunk.score for chunk in observed.chunks), default=None
                ),
                "rejected_correctly": answer.answer.strip() == INSUFFICIENT_CONTEXT_ANSWER,
                **timing,
            }
        else:
            row = {
                **common,
                "reference_answer": question.reference_answer,
                "retrieved_documents": json.dumps(
                    list(dict.fromkeys(chunk.document_id for chunk in answer.sources)),
                    ensure_ascii=False,
                ),
                "retrieved_pages": json.dumps(
                    [
                        {"document_id": chunk.document_id, "page_number": chunk.page_number}
                        for chunk in answer.sources
                    ],
                    ensure_ascii=False,
                ),
                **timing,
            }
            manual.append(
                {
                    "question_id": question.question_id,
                    "question_type": question.question_type,
                    "reference_answer": question.reference_answer,
                    "system_answer": answer.answer,
                    "correctness_score": "",
                    "faithfulness_score": "",
                    "citation_score": "",
                    "notes": "",
                }
            )
        row.update(
            {
                "question_type": question.question_type,
                "experiment_id": config.experiment_id,
                "sources": json.dumps(sources, ensure_ascii=False, allow_nan=False),
            }
        )
        rows.append(row)
        audit.append(
            {
                "question_id": question.question_id,
                "question_type": question.question_type,
                "sources": sources,
                "filtered_retrieval_sources": [chunk.model_dump() for chunk in observed.chunks],
                **timing,
            }
        )
    prefix = "out_of_scope" if out_of_scope else "generation"
    performance = {
        name: latency_summary([float(row[name]) for row in rows if row[name] is not None])
        for name in ("retrieval_latency_ms", "llm_latency_ms", "latency_ms")
    }
    summary = {
        "total_questions": len(rows),
        "experiment_id": config.experiment_id,
        "performance": performance,
    }
    if out_of_scope:
        summary.update(
            {
                "rejected_questions": sum(row["rejected_correctly"] for row in rows),
                "out_of_scope_rejection_rate": fmean(
                    int(row["rejected_correctly"]) for row in rows
                ),
                "rule": "strip(system_answer) equals exact INSUFFICIENT_CONTEXT_ANSWER; no paraphrase guessing",
                "max_similarity_policy": "maximum among post-threshold retrieval chunks; null when none",
            }
        )
    output_directory.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=output_directory, prefix=".answers-") as temporary:
        directory = Path(temporary)
        write_csv(directory / f"{prefix}_results.csv", rows, list(rows[0]))
        write_json(directory / f"{prefix}_summary.json", summary)
        write_json(
            directory / f"{prefix}_audit.json",
            {
                "manifest": metadata,
                "configuration": config.model_dump(),
                "runs": audit,
                "results_sha256": sha256_file(directory / f"{prefix}_results.csv"),
            },
        )
        if not out_of_scope:
            write_csv(directory / "answer_evaluation.csv", manual, ANSWER_COLUMNS)
        for path in directory.iterdir():
            path.replace(output_directory / path.name)
    return rows


def evaluate_citations(
    questions: list[EvaluationQuestion], generation_csv: Path, output: Path
) -> list[dict[str, Any]]:
    """Source-match accuracy: document hit and exact document+page hit per question.

    This is not semantic faithfulness; that remains a separate human score.
    Missing sources count as incorrect, not as excluded observations.
    """
    expected = {q.question_id: q for q in questions if q.question_type != "OUT_OF_SCOPE"}
    if not expected:
        raise ValueError("WAITING_FOR_DATA: no questions with expected source")
    answers = read_csv(
        generation_csv, {"question_id", "reference_answer", "system_answer", "sources"}
    )
    if len({row["question_id"] for row in answers}) != len(answers) or {
        row["question_id"] for row in answers
    } != set(expected):
        raise ValueError("Generation results must cover each in-scope question exactly once")
    rows = []
    for answer in answers:
        question = expected[answer["question_id"]]
        if answer["reference_answer"] != question.reference_answer:
            raise ValueError("Reference answers changed after generation")
        sources = source_metadata(answer["sources"])
        doc_hit = any(source["document_id"] == question.expected_document_id for source in sources)
        page_hit = any(
            source["document_id"] == question.expected_document_id
            and source["page_number"] == question.expected_page_number
            for source in sources
        )
        rows.append(
            {
                "question_id": question.question_id,
                "expected_document_id": question.expected_document_id,
                "expected_page_number": question.expected_page_number,
                "document_citation_correct": int(doc_hit),
                "page_citation_correct": int(page_hit),
                "retrieved_count": len(sources),
                "sources": answer["sources"],
            }
        )
    summary = {
        "total_questions": len(rows),
        "generation_results_sha256": sha256_file(generation_csv),
        "document_citation_accuracy": fmean(row["document_citation_correct"] for row in rows),
        "page_citation_accuracy": fmean(row["page_citation_correct"] for row in rows),
        "policy": "any returned source matches expected ID; page accuracy requires ID+page; empty sources incorrect; not semantic support accuracy",
    }
    write_csv(output, rows, list(rows[0]))
    summary["citation_results_sha256"] = sha256_file(output)
    write_json(output.with_name("citation_summary.json"), summary)
    return rows
