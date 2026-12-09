"""Progress represents real pipeline boundaries, never a completed SQL publish."""

from pathlib import Path

import pymupdf
import pytest

from app.api.rag_dependencies import build_indexing_service
from app.core.config import Settings
from app.core.exceptions import EmbeddingError
from app.rag.chunker import DocumentChunker
from app.rag.document_loader import PDFDocumentLoader
from app.rag.embeddings.sentence_transformer import SentenceTransformerEmbeddingProvider
from app.rag.indexing_service import DocumentIndexingService
from app.rag.ocr_processor import PDFOCRProcessor
from app.rag.text_cleaner import TextCleaner
from app.rag.vectorstores.chroma import ChromaVectorStore

type ProgressResources = tuple[
    Settings, Path, SentenceTransformerEmbeddingProvider, ChromaVectorStore,
]


@pytest.fixture
def progress_resources(tmp_path: Path, local_model: tuple[Path, int]) -> ProgressResources:
    settings = Settings(
        _env_file=None,
        embedding_model_name=str(local_model[0]),
        embedding_cache_dir=tmp_path / "models",
        chroma_persist_directory=tmp_path / "chroma",
        ocr_enabled=False,
    )
    path = tmp_path / "lesson.pdf"
    with pymupdf.open() as pdf:
        pdf.new_page().insert_htmlbox(
            pymupdf.Rect(40, 40, 550, 200), "<p>Trí tuệ nhân tạo và học máy.</p>",
        )
        pdf.save(path)
    return settings, path, SentenceTransformerEmbeddingProvider(settings), ChromaVectorStore(settings)


@pytest.mark.parametrize("with_ocr", [False, True])
def test_reports_actual_stage_order_and_keeps_ready_for_sql_publication(
    progress_resources: ProgressResources, with_ocr: bool,
) -> None:
    settings, path, embedding, store = progress_resources
    stages: list[str] = []
    service = DocumentIndexingService(
        PDFDocumentLoader(), TextCleaner(), DocumentChunker(), embedding, store,
        ocr_processor=PDFOCRProcessor() if with_ocr else None,
        progress_callback=stages.append,
    )
    result = service.index_pdf(str(path), "progress-document")
    assert stages == (
        ["LOADING", "OCR", "CLEANING", "CHUNKING", "EMBEDDING", "STORING"]
        if with_ocr else ["LOADING", "CLEANING", "CHUNKING", "EMBEDDING", "STORING"]
    )
    hits = store.search(embedding.embed_query("Trí tuệ nhân tạo"), 5, ["progress-document"])
    assert len(hits) == result.chunk_count == 1
    assert "Trí tuệ nhân tạo" in hits[0].text


def test_embedding_failure_never_reports_storage_or_completion(
    progress_resources: ProgressResources, tmp_path: Path,
) -> None:
    settings, path, _, store = progress_resources
    stages: list[str] = []
    unavailable = SentenceTransformerEmbeddingProvider(
        settings.model_copy(update={"embedding_model_name": str(tmp_path / "unavailable-model")}),
    )
    service = DocumentIndexingService(
        PDFDocumentLoader(), TextCleaner(), DocumentChunker(), unavailable, store,
        progress_callback=stages.append,
    )
    with pytest.raises(EmbeddingError):
        service.index_pdf(str(path), "failed-document")
    assert stages == ["LOADING", "CLEANING", "CHUNKING", "EMBEDDING"]
    assert store.search([1.0, 0.0], 5) == []


def test_progress_persistence_failure_stops_before_vector_write(
    progress_resources: ProgressResources,
) -> None:
    _, path, embedding, store = progress_resources

    def record(stage: str) -> None:
        if stage == "STORING":
            raise RuntimeError("Progress transaction unavailable")

    service = DocumentIndexingService(
        PDFDocumentLoader(), TextCleaner(), DocumentChunker(), embedding, store,
        progress_callback=record,
    )
    with pytest.raises(RuntimeError, match="Progress transaction unavailable"):
        service.index_pdf(str(path), "stopped-document")
    assert store.search(embedding.embed_query("Trí tuệ nhân tạo"), 5) == []


def test_api_factory_forwards_progress_without_changing_index_pdf(
    progress_resources: ProgressResources,
) -> None:
    settings, path, embedding, store = progress_resources
    stages: list[str] = []
    service = build_indexing_service(
        embedding, store, settings=settings, progress_callback=stages.append,
    )
    result = service.index_pdf(str(path), "factory-document", 500, 100)
    assert result.chunk_count == 1
    assert stages == ["LOADING", "CLEANING", "CHUNKING", "EMBEDDING", "STORING"]


def test_invalid_document_id_does_not_begin_processing(
    progress_resources: ProgressResources,
) -> None:
    _, path, embedding, store = progress_resources
    stages: list[str] = []
    service = DocumentIndexingService(
        PDFDocumentLoader(), TextCleaner(), DocumentChunker(), embedding, store,
        progress_callback=stages.append,
    )
    with pytest.raises(ValueError, match="document_id"):
        service.index_pdf(str(path), " ")
    assert stages == []
