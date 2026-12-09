"""Run a separately reviewed, location-aware retrieval study without an LLM."""

from __future__ import annotations

import json
from pathlib import Path
from tempfile import TemporaryDirectory

from app.core.config import Settings
from app.core.exceptions import EvaluationDatasetError
from app.evaluation.evaluator import RetrievalEvaluator
from app.evaluation.schemas import RetrievalEvaluationSummary
from app.evaluation.supplemental_dataset import load_supplemental_dataset, verify_supplemental_inputs
from app.rag.retriever import Retriever


def evaluate_supplemental_retrieval(
    retriever: Retriever,
    dataset_path: str | Path,
    protocol_path: str | Path,
    corpus_directory: str | Path,
    output_directory: str | Path,
    *,
    top_k: int = 5,
    settings: Settings | None = None,
) -> RetrievalEvaluationSummary:
    """Publish measured reports in a NEW directory after all retrieval succeeds.

    Only the fixed whole-corpus ID list constrains retrieval. Reference answers,
    expected per-question documents and requested answer languages never enter
    the retriever. The protocol's REVIEWED flag is a human assertion, not an
    independent certification supplied by this program.
    """
    loaded = load_supplemental_dataset(dataset_path, protocol_path, corpus_directory, settings=settings)
    configuration = settings or Settings()
    if loaded.protocol.label_status != "REVIEWED":
        raise EvaluationDatasetError("Human label review is required before running a supplemental study")
    output = Path(output_directory)
    if output.exists():
        raise EvaluationDatasetError("Results directory already exists; choose a new run directory")
    output.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(prefix=".supplemental-", dir=output.parent) as temporary:
        staging = Path(temporary) / "results"
        summary = RetrievalEvaluator(retriever).evaluate(
            loaded.questions, top_k=top_k, output_directory=staging,
            document_ids=[source.document_id for source in loaded.protocol.sources],
        )
        verify_supplemental_inputs(loaded, dataset_path, protocol_path, corpus_directory)
        summary.source_matching = "exact document_id + declared PAGE/SEGMENT locator; filenames are not compared"
        (staging / "retrieval_summary.json").write_text(summary.model_dump_json(indent=2) + "\n", encoding="utf-8")
        snapshot = {
            "protocol": loaded.protocol.model_dump(mode="json"),
            "protocol_sha256": loaded.protocol_sha256,
            "runtime_settings": {
                name: getattr(configuration, name) for name in (
                    "embedding_model_name", "embedding_batch_size", "rag_chunk_size",
                    "rag_chunk_overlap", "rag_hybrid_enabled", "rag_lexical_max_chunks",
                )
            },
            "generation_performed": False,
            "language_policy": "question_language is annotation; answer_language is recorded for future generation, unused in retrieval",
            "index_provenance": "IDs refer to the configured index; file validation does not independently prove its contents or freshness",
            "metrics_policy": "Supplemental study only; do not merge with historical PDF-only results",
        }
        (staging / "supplemental_protocol_snapshot.json").write_text(
            json.dumps(snapshot, ensure_ascii=False, indent=2) + "\n", encoding="utf-8",
        )
        # Rename is atomic on this filesystem. A newly existing output wins;
        # never replace a previous nonempty run or its academic evidence.
        if output.exists():
            raise EvaluationDatasetError("Results directory already exists; choose a new run directory")
        staging.rename(output)
    return summary
