"""Compose lazy providers at the API boundary; core services keep abstractions."""

from functools import lru_cache
from collections.abc import Callable
from fastapi import Depends
from app.api.dependencies import get_configuration
from app.core.config import Settings
from app.rag.chunker import DocumentChunker
from app.rag.document_loader import PDFDocumentLoader
from app.rag.word_document_loader import WordDocumentLoader
from app.rag.embeddings.base import EmbeddingProvider
from app.rag.embeddings.sentence_transformer import SentenceTransformerEmbeddingProvider
from app.rag.indexing_service import DocumentIndexingService
from app.rag.ocr_processor import PDFOCRProcessor
from app.rag.llms.base import LLMProvider
from app.rag.llms.factory import create_llm_provider
from app.rag.prompt_builder import RAGPromptBuilder
from app.rag.reranker import CrossEncoderReranker, HybridAcademicReranker, Reranker
from app.rag.retriever import Retriever
from app.rag.service import RAGService
from app.rag.text_cleaner import TextCleaner
from app.rag.vectorstores.base import VectorStore
from app.rag.vectorstores.chroma import ChromaVectorStore


@lru_cache(maxsize=4)
def _embedding(model_name: str, cache_dir: str, batch_size: int) -> EmbeddingProvider:
    return SentenceTransformerEmbeddingProvider(
        Settings(
            _env_file=None,
            embedding_model_name=model_name,
            embedding_cache_dir=cache_dir,
            embedding_batch_size=batch_size,
        )
    )


def get_embedding_provider(
    settings: Settings = Depends(get_configuration),
) -> EmbeddingProvider:
    return _embedding(
        settings.embedding_model_name,
        str(settings.embedding_cache_dir),
        settings.embedding_batch_size,
    )


@lru_cache(maxsize=4)
def _store(directory: str) -> VectorStore:
    return ChromaVectorStore(Settings(_env_file=None, chroma_persist_directory=directory))


def get_vector_store(settings: Settings = Depends(get_configuration)) -> VectorStore:
    return _store(str(settings.chroma_persist_directory))


def get_llm_provider(settings: Settings = Depends(get_configuration)) -> LLMProvider:
    return create_llm_provider(settings)


@lru_cache(maxsize=4)
def _reranker(enabled: bool, model_name: str, cache_dir: str, batch_size: int) -> Reranker | None:
    if not enabled:
        return None
    cleaned = model_name.strip()
    if cleaned:
        return CrossEncoderReranker(
            cleaned,
            cache_dir=cache_dir,
            batch_size=min(32, batch_size),
            preserve_cosine_score=True,
        )
    return HybridAcademicReranker(preserve_cosine_score=True)


def get_reranker(settings: Settings = Depends(get_configuration)) -> Reranker | None:
    return _reranker(
        settings.rag_reranker_enabled,
        settings.rag_reranker_model_name,
        str(settings.embedding_cache_dir),
        settings.embedding_batch_size,
    )


def get_rag_service(
    embedding: EmbeddingProvider = Depends(get_embedding_provider),
    store: VectorStore = Depends(get_vector_store),
    llm: LLMProvider = Depends(get_llm_provider),
    settings: Settings = Depends(get_configuration),
) -> RAGService:
    retriever = Retriever(
        embedding,
        store,
        hybrid_enabled=settings.rag_hybrid_enabled,
        lexical_max_chunks=settings.rag_lexical_max_chunks,
    )
    reranker = get_reranker(settings)
    return RAGService(retriever, llm, RAGPromptBuilder(), settings=settings, reranker=reranker)


def build_indexing_service(
    embedding: EmbeddingProvider,
    store: VectorStore,
    *,
    settings: Settings | None = None,
    progress_callback: Callable[[str], None] | None = None,
) -> DocumentIndexingService:
    processor = None
    if settings is not None and settings.ocr_enabled:
        processor = PDFOCRProcessor(
            languages=settings.ocr_languages,
            tessdata_directory=settings.ocr_tessdata_directory,
            dpi=settings.ocr_dpi,
            max_pages=settings.ocr_max_pages,
        )
    return DocumentIndexingService(
        PDFDocumentLoader(),
        TextCleaner(),
        DocumentChunker(),
        embedding,
        store,
        ocr_processor=processor,
        progress_callback=progress_callback,
        word_document_loader=WordDocumentLoader(settings),
        heading_context_enabled=bool(settings and settings.rag_heading_context_enabled),
    )
