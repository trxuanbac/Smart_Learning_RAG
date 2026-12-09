"""Measure injected real pipeline components without creating synthetic benchmarks."""

from datetime import datetime, timezone
from time import perf_counter
from app.core.config import Settings
from app.rag.indexing_service import DocumentIndexingService
from app.rag.retriever import Retriever
from app.rag.llms.base import LLMProvider
from app.rag.prompt_builder import RAGPromptBuilder
from app.rag.service import RAGService


class _MeasuredLLMProvider(LLMProvider):
    """Time only calls actually made by RAGService, preserving provider behavior."""

    def __init__(self, delegate: LLMProvider) -> None:
        self.delegate = delegate
        self.latency_ms: float | None = None

    def generate(self, system_prompt: str, user_prompt: str) -> str:
        """Accumulate all real attempts, including a failed repair request."""
        start = perf_counter()
        try:
            return self.delegate.generate(system_prompt, user_prompt)
        finally:
            self.latency_ms = (self.latency_ms or 0.0) + (perf_counter() - start) * 1000


def measure_performance(
    indexing_service: DocumentIndexingService,
    retriever: Retriever,
    llm_provider: LLMProvider | None,
    settings: Settings,
    file_path: str,
    document_id: str,
    question: str,
) -> dict[str, str | int | float | None]:
    """Index once, time retrieval, optionally time RAG with a second retrieval.

    Indexing includes lazy model load; retrieval includes query embedding. Total
    RAG includes its own retrieval and LLM, excluding upload/network/SQL. A missing
    LLM time means disabled or no qualifying context, never a measured zero.
    """
    if not question.strip() or len(question) > settings.rag_max_question_characters:
        raise ValueError("Question is empty or exceeds the configured limit")
    start = perf_counter()
    result = indexing_service.index_pdf(
        file_path,
        document_id,
        chunk_size=settings.rag_chunk_size,
        chunk_overlap=settings.rag_chunk_overlap,
    )
    indexing_ms = (perf_counter() - start) * 1000
    start = perf_counter()
    sources = retriever.retrieve(
        question,
        top_k=settings.rag_top_k,
        document_ids=[document_id],
        score_threshold=settings.rag_score_threshold,
    )
    retrieval_ms = (perf_counter() - start) * 1000
    llm_ms = rag_ms = None
    if llm_provider is not None:
        measured_llm = _MeasuredLLMProvider(llm_provider)
        service = RAGService(retriever, measured_llm, RAGPromptBuilder(), settings=settings)
        start = perf_counter()
        service.ask(
            question,
            top_k=settings.rag_top_k,
            document_ids=[document_id],
            score_threshold=settings.rag_score_threshold,
        )
        rag_ms = (perf_counter() - start) * 1000
        llm_ms = measured_llm.latency_ms
    return {
        "measured_at_utc": datetime.now(timezone.utc).isoformat(),
        "document_id": document_id,
        "document_name": result.document_name,
        "page_count": result.page_count,
        "chunk_count": result.chunk_count,
        "embedding_dimension": result.embedding_dimension,
        "chunk_size": settings.rag_chunk_size,
        "chunk_overlap": settings.rag_chunk_overlap,
        "top_k": settings.rag_top_k,
        "score_threshold": settings.rag_score_threshold,
        "embedding_model": settings.embedding_model_name,
        "llm_model": settings.llm_model_name if llm_provider is not None else None,
        "retrieved_count": len(sources),
        "indexing_latency_ms": indexing_ms,
        "retrieval_latency_ms": retrieval_ms,
        "llm_latency_ms": llm_ms,
        "total_rag_latency_ms": rag_ms,
    }
