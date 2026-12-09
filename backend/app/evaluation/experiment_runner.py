"""Compare retrieval configurations on an explicitly isolated experiment index."""

import csv
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from time import perf_counter
from typing import Any
import yaml
from pydantic import BaseModel, ConfigDict, Field, model_validator
from app.evaluation.metrics import (
    hit_at_k,
    hit_rate,
    reciprocal_rank,
    mean_reciprocal_rank,
    average_retrieval_latency,
    first_relevant_rank,
)
from app.evaluation.research_io import write_csv
from app.evaluation.schemas import EvaluationQuestion
from app.rag.indexing_service import DocumentIndexingService
from app.rag.retriever import Retriever
from app.rag.vectorstores.base import VectorStore


class ExperimentConfig(BaseModel):
    """A validated, reproducible character chunking/retrieval configuration."""

    model_config = ConfigDict(extra="forbid")
    experiment_id: str = Field(min_length=1, pattern=r"^[A-Za-z0-9_-]+$")
    chunk_size: int = Field(gt=0)
    chunk_overlap: int = Field(ge=0)
    top_k: int = Field(gt=0)

    @model_validator(mode="after")
    def valid_overlap(self) -> "ExperimentConfig":
        if self.chunk_overlap >= self.chunk_size:
            raise ValueError("chunk_overlap must be less than chunk_size")
        return self


def load_experiments(file_path: str | Path) -> list[ExperimentConfig]:
    """Load YAML without allowing arbitrary constructors or duplicate run IDs."""
    payload = yaml.safe_load(Path(file_path).read_text(encoding="utf-8"))
    if (
        not isinstance(payload, dict)
        or set(payload) != {"experiments"}
        or not isinstance(payload["experiments"], list)
    ):
        raise ValueError("Config must contain only an experiments list")
    configs = [ExperimentConfig.model_validate(item) for item in payload["experiments"]]
    if len({item.experiment_id for item in configs}) != len(configs):
        raise ValueError("experiment_id values must be unique")
    return configs


class ExperimentRunner:
    """Reindex the same corpus per configuration, without LLM or expected-ID filters."""

    def __init__(
        self,
        indexing_service: DocumentIndexingService,
        retriever: Retriever,
        vector_store: VectorStore,
        *,
        isolated_index: bool = False,
        diagnostic_top_k: int | None = None,
    ) -> None:
        self._indexer, self._retriever, self._store = (
            indexing_service,
            retriever,
            vector_store,
        )
        self._isolated_index = isolated_index
        if diagnostic_top_k is not None and diagnostic_top_k <= 0:
            raise ValueError("diagnostic_top_k must be positive")
        self._diagnostic_top_k = diagnostic_top_k

    def run(
        self,
        documents: dict[str, str],
        questions: list[EvaluationQuestion],
        experiments: list[ExperimentConfig],
        output_directory: str | Path,
    ) -> list[dict[str, Any]]:
        """MRR is truncated at configured top_k; unavailable Hit@k is null, not zero."""
        if not questions:
            raise ValueError("Evaluation dataset is empty")
        if not self._isolated_index:
            raise ValueError("An explicitly isolated experiment index is required")
        if not documents or not experiments:
            raise ValueError("Documents and experiments must not be empty")
        if len({q.question_id for q in questions}) != len(questions):
            raise ValueError("question_id values must be unique")
        if len({c.experiment_id for c in experiments}) != len(experiments):
            raise ValueError("experiment_id values must be unique")
        rows: list[dict[str, Any]] = []
        audit: list[dict[str, Any]] = []
        details: list[dict[str, Any]] = []
        for config in experiments:
            self._store.clear()
            for document_id, file_path in documents.items():
                self._indexer.index_pdf(
                    file_path=file_path,
                    document_id=document_id,
                    chunk_size=config.chunk_size,
                    chunk_overlap=config.chunk_overlap,
                )
            hits: dict[int, list[int]] = {1: [], 3: [], 5: []}
            reciprocals, latencies = [], []
            for question in questions:
                start = perf_counter()
                chunks = self._retriever.retrieve(question.question, top_k=config.top_k)
                latencies.append((perf_counter() - start) * 1000)
                rank = None
                question_hits: dict[str, int | None] = {f"hit_at_{k}": None for k in hits}
                rr: float | None = None
                if question.question_type != "OUT_OF_SCOPE":
                    assert (
                        question.expected_document_id is not None
                        and question.expected_page_number is not None
                    )
                    rank = first_relevant_rank(
                        chunks, question.expected_document_id, question.expected_page_number
                    )
                    for k in hits:
                        if config.top_k >= k:
                            hits[k].append(
                                hit_at_k(
                                    chunks,
                                    question.expected_document_id,
                                    question.expected_page_number,
                                    k,
                                )
                            )
                            question_hits[f"hit_at_{k}"] = hits[k][-1]
                    reciprocals.append(
                        reciprocal_rank(
                            chunks,
                            question.expected_document_id,
                            question.expected_page_number,
                        )
                    )
                    rr = reciprocals[-1]
                diagnostic = []
                diagnostic_rank = None
                # Separate diagnostic query; never changes measured top_k or its latency.
                if (
                    self._diagnostic_top_k is not None
                    and self._diagnostic_top_k > config.top_k
                    and rank is None
                    and question.question_type != "OUT_OF_SCOPE"
                ):
                    diagnostic = self._retriever.retrieve(
                        question.question, top_k=self._diagnostic_top_k
                    )
                    diagnostic_rank = first_relevant_rank(
                        diagnostic, question.expected_document_id, question.expected_page_number
                    )
                top = chunks[0] if chunks else None
                details.append(
                    {
                        "experiment_id": config.experiment_id,
                        "question_id": question.question_id,
                        "question_type": question.question_type,
                        "expected_document_id": question.expected_document_id,
                        "expected_page_number": question.expected_page_number,
                        "rank_found": rank,
                        **question_hits,
                        "reciprocal_rank": rr,
                        "latency_ms": latencies[-1],
                        "top_1_document_id": top.document_id if top else None,
                        "top_1_document_name": top.document_name if top else None,
                        "top_1_page_number": top.page_number if top else None,
                        "top_1_score": top.score if top else None,
                        "top_k": config.top_k,
                        "retrieved_sources": json.dumps(
                            [chunk.model_dump(exclude={"text"}) for chunk in chunks],
                            ensure_ascii=False,
                            allow_nan=False,
                        ),
                        "diagnostic_top_k": self._diagnostic_top_k if diagnostic else None,
                        "diagnostic_rank_found": diagnostic_rank,
                        "diagnostic_sources": json.dumps(
                            [chunk.model_dump(exclude={"text"}) for chunk in diagnostic],
                            ensure_ascii=False,
                            allow_nan=False,
                        ),
                    }
                )
                audit.append(
                    {
                        "experiment_id": config.experiment_id,
                        "question_id": question.question_id,
                        "latency_ms": latencies[-1],
                        "sources": [chunk.model_dump() for chunk in chunks],
                        "diagnostic_sources": [chunk.model_dump() for chunk in diagnostic],
                    }
                )
            rows.append(
                {
                    **config.model_dump(),
                    "total_questions": len(questions),
                    "scored_questions": len(reciprocals),
                    "out_of_scope_questions": len(questions) - len(reciprocals),
                    **{
                        f"hit_at_{k}": hit_rate(values) if values else None
                        for k, values in hits.items()
                    },
                    "mrr": mean_reciprocal_rank(reciprocals) if reciprocals else None,
                    "average_latency_ms": average_retrieval_latency(latencies),
                }
            )
        directory = Path(output_directory)
        directory.mkdir(parents=True, exist_ok=True)
        with TemporaryDirectory(dir=directory, prefix=".experiments-") as temporary:
            csv_path = Path(temporary) / "experiment_results.csv"
            audit_path = Path(temporary) / "experiment_audit.json"
            with csv_path.open("w", encoding="utf-8", newline="") as stream:
                writer = csv.DictWriter(stream, fieldnames=list(rows[0]))
                writer.writeheader()
                writer.writerows(rows)
            audit_path.write_text(
                json.dumps(
                    {
                        "policy": "Exact document_id + page; OUT_OF_SCOPE excluded from hits/MRR, included in latency; MRR@top_k; Hit@k null when top_k < k; latency includes cold initialization.",
                        "documents": documents,
                        "runs": audit,
                    },
                    ensure_ascii=False,
                    indent=2,
                    allow_nan=False,
                ),
                encoding="utf-8",
            )
            research_path = Path(temporary) / "retrieval_experiments.csv"
            details_path = Path(temporary) / "retrieval_details.csv"
            write_csv(research_path, rows, list(rows[0]))
            write_csv(details_path, details, list(details[0]))
            csv_path.replace(directory / csv_path.name)
            audit_path.replace(directory / audit_path.name)
            research_path.replace(directory / research_path.name)
            details_path.replace(directory / details_path.name)
        return rows
