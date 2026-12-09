"""Timing plumbing tests; these measurements are not research benchmarks."""

from unittest.mock import create_autospec
from app.core.config import Settings
from app.evaluation.performance import measure_performance
from app.rag.indexing_service import DocumentIndexingService
from app.rag.retriever import Retriever
from app.rag.llms.base import LLMProvider
from app.rag.schemas import IndexingResult, RetrievedChunk


def test_optional_llm_and_actual_pipeline_calls() -> None:
    indexer = create_autospec(DocumentIndexingService, instance=True)
    indexer.index_pdf.return_value = IndexingResult(
        document_id="fixture",
        document_name="fixture.pdf",
        page_count=2,
        chunk_count=3,
        embedding_dimension=4,
    )
    retriever = create_autospec(Retriever, instance=True)
    retriever.retrieve.return_value = [
        RetrievedChunk(
            chunk_id="c",
            document_id="fixture",
            document_name="fixture.pdf",
            page_number=1,
            chunk_index=0,
            text="Fixture only",
            score=0.8,
            rank=1,
        )
    ]
    llm = create_autospec(LLMProvider, instance=True)
    llm.generate.return_value = "Fixture answer"
    settings = Settings(_env_file=None)
    row = measure_performance(
        indexer, retriever, None, settings, "fixture.pdf", "fixture", "Question?"
    )
    assert row["page_count"] == 2 and row["chunk_count"] == 3
    assert row["llm_latency_ms"] is None and row["total_rag_latency_ms"] is None
    assert row["indexing_latency_ms"] >= 0 and row["retrieval_latency_ms"] >= 0
    row = measure_performance(
        indexer, retriever, llm, settings, "fixture.pdf", "fixture", "Question?"
    )
    llm.generate.assert_called_once()
    assert row["llm_latency_ms"] >= 0
    assert row["total_rag_latency_ms"] >= row["llm_latency_ms"]
