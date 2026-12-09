"""Discover and index the user's PDFs with stable identities and isolated storage."""

from pathlib import Path
from typing import Any
from unicodedata import normalize
from uuid import NAMESPACE_URL, uuid5
import pymupdf
from app.core.config import BACKEND_DIR, Settings
from app.evaluation.research_io import write_csv
from app.rag.indexing_service import DocumentIndexingService
from app.rag.embeddings.base import EmbeddingProvider
from app.rag.vectorstores.base import VectorStore

RESEARCH_DIRECTORY = BACKEND_DIR / "data/research"
DOCUMENTS_DIRECTORY = RESEARCH_DIRECTORY / "documents"
RESULTS_DIRECTORY = RESEARCH_DIRECTORY / "results"
DATASET_PATH = RESEARCH_DIRECTORY / "evaluation/questions.csv"
EXPERIMENTS_PATH = RESEARCH_DIRECTORY / "evaluation/experiments.yaml"
INDEX_DIRECTORY = RESEARCH_DIRECTORY / "chroma"


def discover_research_documents(directory: str | Path = DOCUMENTS_DIRECTORY) -> dict[str, str]:
    """Use normalized relative filenames, not content hashes, as UUID5 identity.

    Editing a PDF keeps its ID; renaming/moving it changes identity. SHA256 in
    manifests detects content changes independently. No documents are downloaded.
    """
    root = Path(directory).resolve()
    if not root.is_dir():
        raise ValueError(f"WAITING_FOR_DATA: PDF directory does not exist: {root}")
    documents = {}
    for path in sorted(root.rglob("*"), key=lambda p: p.relative_to(root).as_posix()):
        if not path.is_file() or path.suffix.lower() != ".pdf":
            continue
        if not path.resolve().is_relative_to(root):
            raise ValueError("Research PDFs must stay within the supplied corpus directory")
        name = normalize("NFC", path.relative_to(root).as_posix())
        identifier = str(uuid5(NAMESPACE_URL, "smart-learning-rag:research:" + name))
        if identifier in documents:
            raise ValueError("Two research paths normalize to the same document ID")
        documents[identifier] = str(path)
    return documents


def validate_index_directory(directory: Path, application_directory: Path) -> None:
    """Reject identical, nested and parent application index paths before deletion."""
    target, app = directory.resolve(), application_directory.resolve()
    if target == app or target.is_relative_to(app) or app.is_relative_to(target):
        raise ValueError("Research and application Chroma directories must be disjoint")


def build_research_indexer(
    settings: Settings, directory: Path
) -> tuple[DocumentIndexingService, EmbeddingProvider, VectorStore]:
    """Compose existing providers only after CLI preflight succeeds."""
    validate_index_directory(directory, settings.chroma_persist_directory)
    from app.rag.embeddings.sentence_transformer import SentenceTransformerEmbeddingProvider
    from app.rag.vectorstores.chroma import ChromaVectorStore
    from app.rag.document_loader import PDFDocumentLoader
    from app.rag.text_cleaner import TextCleaner
    from app.rag.chunker import DocumentChunker

    embedding = SentenceTransformerEmbeddingProvider(settings)
    store = ChromaVectorStore(settings.model_copy(update={"chroma_persist_directory": directory}))
    return (
        DocumentIndexingService(
            PDFDocumentLoader(), TextCleaner(), DocumentChunker(), embedding, store
        ),
        embedding,
        store,
    )


def index_research_documents(
    documents: dict[str, str],
    indexer: DocumentIndexingService,
    output: Path,
    chunk_size: int,
    chunk_overlap: int,
) -> list[dict[str, Any]]:
    """Write the mapping only after every PDF was indexed successfully; no LLM."""
    if not documents:
        raise ValueError("WAITING_FOR_DATA: no research PDFs found")
    rows = []
    for identifier, path in documents.items():
        result = indexer.index_pdf(
            path, identifier, chunk_size=chunk_size, chunk_overlap=chunk_overlap
        )
        with pymupdf.open(path) as document:
            total_pages = document.page_count
        rows.append(
            {
                "document_id": result.document_id,
                "document_name": result.document_name,
                "page_count": total_pages,
                "chunk_count": result.chunk_count,
                "text_page_count": result.page_count,
            }
        )
    write_csv(
        output,
        rows,
        ("document_id", "document_name", "page_count", "chunk_count", "text_page_count"),
    )
    return rows
