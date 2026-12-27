"""Execute retrieval, measure latency and export source-based evaluation reports."""

import csv
from datetime import datetime, timezone
import json
import logging
from pathlib import Path
from tempfile import TemporaryDirectory
from time import perf_counter

from app.core.exceptions import RetrievalEvaluationError
from app.evaluation.metrics import (
    average_retrieval_latency,
    first_relevant_rank,
    hit_at_k,
    hit_rate,
    mean_reciprocal_rank,
    reciprocal_rank,
)
from app.evaluation.schemas import (
    EvaluationQuestion,
    RetrievalEvaluationResult,
    RetrievalEvaluationSummary,
)
from app.rag.retriever import Retriever

logger = logging.getLogger(__name__)
DEFAULT_RESULTS_DIRECTORY = Path(__file__).resolve().parents[2] / "data" / "evaluation" / "results"


class RetrievalEvaluator:
    """Evaluate an injected Retriever without constraining it to expected sources."""

    def __init__(self, retriever: Retriever) -> None:
        """Accept the retrieval pipeline to execute for every evaluation question."""
        self._retriever = retriever

    def evaluate(
        self,
        questions: list[EvaluationQuestion],
        top_k: int = 5,
        output_directory: str | Path = DEFAULT_RESULTS_DIRECTORY,
        *,
        document_ids: list[str] | None = None,
    ) -> RetrievalEvaluationSummary:
        """Run every question before publishing reports; never replace failures with misses.

        Hit/MRR use in-scope questions only. Latency includes every actual call,
        including OUT_OF_SCOPE and any cold model initialization in that call.
        """
        if not questions:
            raise ValueError(
                "Evaluation dataset is empty; add verified questions before evaluation"
            )
        if isinstance(top_k, bool) or not isinstance(top_k, int) or top_k < 5:
            raise ValueError("top_k must be an integer >= 5 to measure Hit@5")
        if len({question.question_id for question in questions}) != len(questions):
            raise ValueError("Evaluation question_id values must be unique")
        if document_ids is not None and (
            not document_ids
            or any(not isinstance(identity, str) or not identity.strip() for identity in document_ids)
            or len(set(document_ids)) != len(document_ids)
        ):
            raise ValueError("Evaluation corpus document_ids must be nonempty and unique")

        rows: list[RetrievalEvaluationResult] = []
        for question in questions:
            start = perf_counter()
            try:
                # Never filter by the expected ID: it would leak the ground truth.
                if document_ids is None:
                    chunks = self._retriever.retrieve(question.question, top_k=top_k)
                else:
                    # The fixed study corpus is shared by ALL questions, never
                    # narrowed to a question's expected source.
                    chunks = self._retriever.retrieve(
                        question.question, top_k=top_k, document_ids=list(document_ids),
                    )
            except Exception as exc:
                raise RetrievalEvaluationError(
                    f"Retrieval failed for question_id={question.question_id}"
                ) from exc
            latency_ms = (perf_counter() - start) * 1000.0
            is_scored = question.question_type != "OUT_OF_SCOPE"
            hit_1: int | None = None
            hit_3: int | None = None
            hit_5: int | None = None
            rr: float | None = None
            relevant_rank: int | None = None
            if is_scored:
                if question.expected_document_id is None or question.expected_page_number is None:
                    raise RetrievalEvaluationError(
                        f"Missing expected source for question_id={question.question_id}"
                    )
                document_id = question.expected_document_id
                page = question.expected_page_number
                hit_1 = hit_at_k(chunks, document_id, page, 1)
                hit_3 = hit_at_k(chunks, document_id, page, 3)
                hit_5 = hit_at_k(chunks, document_id, page, 5)
                rr = reciprocal_rank(chunks, document_id, page)
                relevant_rank = first_relevant_rank(chunks, document_id, page)
            top_1 = chunks[0] if chunks else None
            rows.append(
                RetrievalEvaluationResult(
                    question_id=question.question_id,
                    question=question.question,
                    expected_document_id=question.expected_document_id,
                    expected_page_number=question.expected_page_number,
                    top_1_document_id=top_1.document_id if top_1 else None,
                    top_1_page_number=top_1.page_number if top_1 else None,
                    hit_at_1=hit_1,
                    hit_at_3=hit_3,
                    hit_at_5=hit_5,
                    reciprocal_rank=rr,
                    latency_ms=latency_ms,
                    question_type=question.question_type,
                    is_scored=is_scored,
                    retrieved_count=len(chunks),
                    first_relevant_rank=relevant_rank,
                    retrieved_sources=[
                        {
                            "rank": chunk.rank,
                            "chunk_id": chunk.chunk_id,
                            "document_id": chunk.document_id,
                            "page_number": chunk.page_number,
                            "score": chunk.score,
                        }
                        for chunk in chunks
                    ],
                )
            )
            logger.info("Evaluated question_id=%s retrieved=%d", question.question_id, len(chunks))

        scored = [row for row in rows if row.is_scored]
        # Nearest rank, including out-of-scope questions and cold starts.
        durations = sorted(row.latency_ms for row in rows)
        summary = RetrievalEvaluationSummary(
            generated_at_utc=datetime.now(timezone.utc),
            top_k=top_k,
            total_questions=len(rows),
            scored_questions=len(scored),
            out_of_scope_questions=len(rows) - len(scored),
            hit_at_1=hit_rate([row.hit_at_1 for row in scored if row.hit_at_1 is not None])
            if scored
            else None,
            hit_at_3=hit_rate([row.hit_at_3 for row in scored if row.hit_at_3 is not None])
            if scored
            else None,
            hit_at_5=hit_rate([row.hit_at_5 for row in scored if row.hit_at_5 is not None])
            if scored
            else None,
            mrr=mean_reciprocal_rank(
                [row.reciprocal_rank for row in scored if row.reciprocal_rank is not None]
            )
            if scored
            else None,
            average_retrieval_latency_ms=average_retrieval_latency(
                [row.latency_ms for row in rows]
            ),
            p50_retrieval_latency_ms=durations[(50 * len(rows) - 1) // 100],
            p95_retrieval_latency_ms=durations[(95 * len(rows) - 1) // 100],
            latency_question_count=len(rows),
        )
        self._write_reports(rows, summary, Path(output_directory))
        logger.info(
            "Retrieval evaluation completed: questions=%d scored=%d", len(rows), len(scored)
        )
        return summary

    @staticmethod
    def _write_reports(
        rows: list[RetrievalEvaluationResult],
        summary: RetrievalEvaluationSummary,
        directory: Path,
    ) -> None:
        """Stage both reports after retrieval completes, then replace each target file."""
        try:
            directory.mkdir(parents=True, exist_ok=True)
            with TemporaryDirectory(prefix=".retrieval-", dir=directory) as temporary:
                staging = Path(temporary)
                csv_path = staging / "retrieval_results.csv"
                json_path = staging / "retrieval_summary.json"
                with csv_path.open("w", encoding="utf-8", newline="") as stream:
                    writer = csv.DictWriter(
                        stream, fieldnames=list(RetrievalEvaluationResult.model_fields)
                    )
                    writer.writeheader()
                    for row in rows:
                        record = row.model_dump()
                        record["retrieved_sources"] = json.dumps(
                            row.retrieved_sources, ensure_ascii=False, allow_nan=False
                        )
                        writer.writerow(record)
                json_path.write_text(
                    json.dumps(
                        summary.model_dump(mode="json"),
                        ensure_ascii=False,
                        indent=2,
                        allow_nan=False,
                    )
                    + "\n",
                    encoding="utf-8",
                )
                csv_path.replace(directory / csv_path.name)
                json_path.replace(directory / json_path.name)
        except (OSError, ValueError) as exc:
            raise RetrievalEvaluationError(
                f"Unable to write retrieval reports to {directory}"
            ) from exc
