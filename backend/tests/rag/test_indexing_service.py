"""Integration tests joining real PDF, cleaning, chunks, embeddings and Chroma."""

import os
from pathlib import Path
import subprocess
import sys

import pymupdf
import pytest

from app.core.config import Settings
from app.core.exceptions import DocumentIndexingError, DocumentLoadError, EmbeddingError, VectorStoreError
from app.rag.chunker import DocumentChunker
from app.rag.document_loader import PDFDocumentLoader
from app.rag.embeddings.sentence_transformer import SentenceTransformerEmbeddingProvider
from app.rag.indexing_service import DocumentIndexingService
from app.rag.schemas import DocumentChunk, IndexingResult
from app.rag.text_cleaner import TextCleaner
from app.rag.vectorstores.chroma import ChromaVectorStore

pytestmark = pytest.mark.integration
BACKEND_DIR = Path(__file__).resolve().parents[2]


@pytest.fixture
def sample_pdf(tmp_path: Path) -> Path:
    """Create a Vietnamese PDF with raw spacing and a blank middle page."""
    path = tmp_path / "giao_trinh_ai.pdf"
    with pymupdf.open() as document:
        document.new_page().insert_htmlbox(
            pymupdf.Rect(40, 40, 550, 300),
            "<pre>  Trí   tuệ nhân tạo là gì?\n\nKhái niệm về trí tuệ nhân tạo.</pre>",
        )
        document.new_page()
        document.new_page().insert_htmlbox(
            pymupdf.Rect(40, 40, 550, 300), "<p>Hôm nay trời có mưa không?</p>",
        )
        document.save(path)
    return path


@pytest.fixture
def settings(tmp_path: Path, local_model: tuple[Path, int]) -> Settings:
    return Settings(
        _env_file=None, embedding_model_name=str(local_model[0]), embedding_batch_size=2,
        embedding_cache_dir=tmp_path / "model-cache", chroma_persist_directory=tmp_path / "chroma",
    )


@pytest.fixture
def embedding_provider(settings: Settings) -> SentenceTransformerEmbeddingProvider:
    return SentenceTransformerEmbeddingProvider(settings)


@pytest.fixture
def vector_store(settings: Settings) -> ChromaVectorStore:
    return ChromaVectorStore(settings)


@pytest.fixture
def service(
    embedding_provider: SentenceTransformerEmbeddingProvider, vector_store: ChromaVectorStore,
) -> DocumentIndexingService:
    return DocumentIndexingService(
        document_loader=PDFDocumentLoader(), text_cleaner=TextCleaner(),
        document_chunker=DocumentChunker(), embedding_provider=embedding_provider,
        vector_store=vector_store,
    )


def test_indexes_pdf_and_returns_source_aware_persistent_chunks(
    service: DocumentIndexingService, sample_pdf: Path,
    embedding_provider: SentenceTransformerEmbeddingProvider,
    vector_store: ChromaVectorStore, settings: Settings, local_model: tuple[Path, int],
) -> None:
    result = service.index_pdf(str(sample_pdf), "sample-001")
    assert isinstance(result, IndexingResult)
    assert result.model_dump() == {
        "document_id": "sample-001", "document_name": "giao_trinh_ai.pdf",
        "page_count": 2, "chunk_count": 2, "embedding_dimension": local_model[1],
    }
    query = embedding_provider.embed_query("Trí tuệ nhân tạo là gì?")
    reopened = ChromaVectorStore(settings)
    hits = reopened.search(query, top_k=10, document_ids=["sample-001"])
    assert len(hits) == result.chunk_count
    assert {hit.page_number for hit in hits} == {1, 3}
    assert {hit.chunk_index for hit in hits} == {0, 1}
    assert all(hit.document_id == "sample-001" and hit.document_name == sample_pdf.name for hit in hits)
    assert all(hit.text == hit.text.strip() and "  " not in hit.text for hit in hits)
    assert any("Trí tuệ nhân tạo là gì?" in hit.text for hit in hits)
    assert any("Hôm nay trời có mưa không?" in hit.text for hit in hits)


def test_passes_chunk_parameters_to_the_pipeline(
    service: DocumentIndexingService, sample_pdf: Path,
    embedding_provider: SentenceTransformerEmbeddingProvider, vector_store: ChromaVectorStore,
) -> None:
    result = service.index_pdf(str(sample_pdf), "small-chunks", chunk_size=24, chunk_overlap=6)
    hits = vector_store.search(embedding_provider.embed_query("Trí tuệ nhân tạo"), 100)
    assert result.chunk_count == len(hits) > 2
    assert all(len(hit.text) <= 24 for hit in hits)
    assert sorted(hit.chunk_index for hit in hits) == list(range(result.chunk_count))


def test_repeated_indexing_is_idempotent_and_preserves_other_documents(
    service: DocumentIndexingService, sample_pdf: Path,
    embedding_provider: SentenceTransformerEmbeddingProvider, vector_store: ChromaVectorStore,
) -> None:
    service.index_pdf(str(sample_pdf), "other")
    first = service.index_pdf(str(sample_pdf), "sample-001")
    second = service.index_pdf(str(sample_pdf), "sample-001")
    query = embedding_provider.embed_query("Trí tuệ nhân tạo")
    assert first == second
    assert len(vector_store.search(query, 100)) == 4
    assert len(vector_store.search(query, 100, ["sample-001"])) == 2
    assert len(vector_store.search(query, 100, ["other"])) == 2


def test_missing_pdf_does_not_change_existing_index(
    service: DocumentIndexingService, sample_pdf: Path,
    embedding_provider: SentenceTransformerEmbeddingProvider, vector_store: ChromaVectorStore,
) -> None:
    service.index_pdf(str(sample_pdf), "existing")
    with pytest.raises(DocumentLoadError):
        service.index_pdf(str(sample_pdf.parent / "missing.pdf"), "existing")
    query = embedding_provider.embed_query("Trí tuệ nhân tạo")
    assert len(vector_store.search(query, 100, ["existing"])) == 2


def test_blank_pdf_fails_without_loading_an_embedding_model(
    tmp_path: Path, vector_store: ChromaVectorStore,
) -> None:
    path = tmp_path / "blank.pdf"
    with pymupdf.open() as document:
        document.new_page()
        document.save(path)
    provider = SentenceTransformerEmbeddingProvider(
        Settings(_env_file=None, embedding_model_name=str(tmp_path / "missing-model")),
    )
    service = DocumentIndexingService(
        PDFDocumentLoader(), TextCleaner(), DocumentChunker(), provider, vector_store,
    )
    with pytest.raises(DocumentIndexingError, match="No indexable text"):
        service.index_pdf(str(path), "blank")
    assert vector_store.search([1.0, 0.0], 5) == []


def test_embedding_failure_leaves_vector_store_empty(
    tmp_path: Path, sample_pdf: Path, vector_store: ChromaVectorStore,
) -> None:
    provider = SentenceTransformerEmbeddingProvider(
        Settings(_env_file=None, embedding_model_name=str(tmp_path / "missing-model")),
    )
    service = DocumentIndexingService(
        PDFDocumentLoader(), TextCleaner(), DocumentChunker(), provider, vector_store,
    )
    with pytest.raises(EmbeddingError):
        service.index_pdf(str(sample_pdf), "failed")
    assert vector_store.search([1.0, 0.0], 5) == []


def test_store_failure_is_propagated_without_deleting_existing_data(
    service: DocumentIndexingService, sample_pdf: Path, vector_store: ChromaVectorStore,
) -> None:
    vector_store.add_chunks(
        [DocumentChunk(
            chunk_id="existing", document_id="existing", document_name="existing.pdf",
            page_number=1, chunk_index=0, text="Nội dung cũ.",
        )],
        [[1.0, 0.0]],
    )
    with pytest.raises(VectorStoreError):
        service.index_pdf(str(sample_pdf), "new-document")
    assert [hit.chunk_id for hit in vector_store.search([1.0, 0.0], 10)] == ["existing"]


@pytest.mark.parametrize(("size", "overlap"), [(0, 0), (10, -1), (10, 10)])
def test_invalid_chunk_parameters_do_not_write(
    service: DocumentIndexingService, sample_pdf: Path,
    vector_store: ChromaVectorStore, size: int, overlap: int,
) -> None:
    with pytest.raises(ValueError):
        service.index_pdf(str(sample_pdf), "invalid", size, overlap)
    assert vector_store.search([1.0, 0.0], 5) == []


@pytest.mark.parametrize("document_id", ["", " \t"])
def test_rejects_blank_document_id(service: DocumentIndexingService, sample_pdf: Path, document_id: str) -> None:
    with pytest.raises(ValueError, match="document_id"):
        service.index_pdf(str(sample_pdf), document_id)


def run_cli(file_path: Path, settings: Settings) -> subprocess.CompletedProcess[str]:
    """Run the real composition script with isolated model and storage settings."""
    environment = os.environ.copy()
    environment.pop("PYTHONPATH", None)
    environment.update(
        EMBEDDING_MODEL_NAME=settings.embedding_model_name, EMBEDDING_BATCH_SIZE="2",
        EMBEDDING_CACHE_DIR=str(settings.embedding_cache_dir),
        CHROMA_PERSIST_DIRECTORY=str(settings.chroma_persist_directory), HF_HUB_OFFLINE="1",
    )
    return subprocess.run(
        [sys.executable, str(BACKEND_DIR / "scripts/index_document.py"), str(file_path),
         "--document-id", "cli-001", "--chunk-size", "500", "--chunk-overlap", "100"],
        cwd=file_path.parent, env=environment, text=True, capture_output=True, check=False,
    )


def test_cli_indexes_into_configured_storage(
    sample_pdf: Path, settings: Settings, local_model: tuple[Path, int],
) -> None:
    result = run_cli(sample_pdf, settings)
    assert result.returncode == 0, result.stderr
    assert "Document: giao_trinh_ai.pdf" in result.stdout
    assert "Pages: 2" in result.stdout
    assert "Chunks: 2" in result.stdout
    assert f"Embedding dimension: {local_model[1]}" in result.stdout
    assert "Indexing completed." in result.stdout
    provider = SentenceTransformerEmbeddingProvider(settings)
    hits = ChromaVectorStore(settings).search(provider.embed_query("Trí tuệ nhân tạo"), 10, ["cli-001"])
    assert len(hits) == 2


def test_cli_does_not_report_completion_when_indexing_fails(tmp_path: Path, settings: Settings) -> None:
    result = run_cli(tmp_path / "missing.pdf", settings)
    assert result.returncode == 1
    assert "Error:" in result.stderr
    assert "does not exist" in result.stderr
    assert "Indexing completed." not in result.stdout
    assert "Traceback" not in result.stderr


def test_inconsistent_embedding_count_is_rejected_before_storage(
    service: DocumentIndexingService, sample_pdf: Path,
    embedding_provider: SentenceTransformerEmbeddingProvider,
    vector_store: ChromaVectorStore, monkeypatch: pytest.MonkeyPatch,
) -> None:
    original_embed = embedding_provider.embed_documents

    def omit_last_vector(texts: list[str]) -> list[list[float]]:
        return original_embed(texts)[:-1]

    monkeypatch.setattr(embedding_provider, "embed_documents", omit_last_vector)
    with pytest.raises(DocumentIndexingError, match="Embedding count or dimension"):
        service.index_pdf(str(sample_pdf), "inconsistent")
    assert vector_store.search([1.0, 0.0], 5) == []
