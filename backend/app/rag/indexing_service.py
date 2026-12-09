"""Coordinate source-aware document indexing through existing RAG interfaces."""

import logging
from collections.abc import Callable
from pathlib import Path

from app.core.exceptions import DocumentIndexingError
from app.rag.chunker import DocumentChunker
from app.rag.document_loader import PDFDocumentLoader
from app.rag.embeddings.base import EmbeddingProvider
from app.rag.heading_context import enrich_pages_with_headings
from app.rag.ocr_processor import PDFOCRProcessor
from app.rag.schemas import DocumentPage, IndexingResult
from app.rag.text_cleaner import TextCleaner
from app.rag.vectorstores.base import VectorStore
from app.rag.word_document_loader import WordDocumentLoader
from app.rag.word_structure_schemas import WordStructureSidecar
from app.rag.word_structure_validation import validate_word_structure

logger = logging.getLogger(__name__)


class DocumentIndexingService:
    """Load, clean, chunk, embed and store documents through injected dependencies."""

    def __init__(
        self,
        document_loader: PDFDocumentLoader,
        text_cleaner: TextCleaner,
        document_chunker: DocumentChunker,
        embedding_provider: EmbeddingProvider,
        vector_store: VectorStore,
        *,
        ocr_processor: PDFOCRProcessor | None = None,
        progress_callback: Callable[[str], None] | None = None,
        word_document_loader: WordDocumentLoader | None = None,
        heading_context_enabled: bool = False,
    ) -> None:
        """Accept components without selecting a model or concrete vector store."""
        self._document_loader = document_loader
        self._text_cleaner = text_cleaner
        self._document_chunker = document_chunker
        self._embedding_provider = embedding_provider
        self._vector_store = vector_store
        self._ocr_processor = ocr_processor
        self._progress_callback = progress_callback
        self._word_document_loader = word_document_loader or WordDocumentLoader()
        self._heading_context_enabled = heading_context_enabled
        self._word_source_pages: list[DocumentPage] | None = None
        self._word_structure: WordStructureSidecar | None = None

    @property
    def word_structure(self) -> WordStructureSidecar | None:
        """Return a deep copy of structural evidence from the successful run."""
        if self._word_structure is None:
            return None
        return self._word_structure.model_copy(deep=True)

    @property
    def word_source_pages(self) -> list[DocumentPage] | None:
        """Return the exact Word source segments from the last successful run.

        Business persistence stores these segments with the indexed document so
        changing OCR engines, languages or settings cannot shift old citations.
        Copies protect the snapshot from mutation by service callers.
        """
        if self._word_source_pages is None:
            return None
        return [page.model_copy() for page in self._word_source_pages]

    def _report_stage(self, stage: str) -> None:
        """Report an operation before it starts; callback failures stop indexing.

        The caller owns durable progress and SQL publication. Reaching STORING
        does not mean the document is READY for application queries.
        """
        if self._progress_callback is not None:
            self._progress_callback(stage)

    def index_pdf(
        self,
        file_path: str,
        document_id: str,
        chunk_size: int = 500,
        chunk_overlap: int = 100,
    ) -> IndexingResult:
        """Index a PDF and report success only after the vector store accepts it.

        page_count counts pages contributing cleaned text. Component exceptions
        propagate to the caller. Blank documents raise DocumentIndexingError.
        Storage uses add_chunks/upsert; it does not replace an existing document
        snapshot when changed text or chunk parameters produce different IDs.
        """
        self._word_source_pages = None
        self._word_structure = None
        if not isinstance(document_id, str) or not document_id.strip():
            raise ValueError("document_id must be a nonblank string")
        document_name = Path(file_path).name
        logger.info("Indexing document_id=%s document=%s", document_id, document_name)

        self._report_stage("LOADING")
        pages = self._document_loader.load(file_path, document_id)
        if self._ocr_processor is not None:
            self._report_stage("OCR")
            pages = self._ocr_processor.process(file_path, pages, document_id=document_id)
        return self._index_pages(pages, document_id, document_name, chunk_size, chunk_overlap, "PDF")

    def index_document(
        self,
        file_path: str,
        document_id: str,
        chunk_size: int = 500,
        chunk_overlap: int = 100,
    ) -> IndexingResult:
        """Index original PDF or Word; Word locations are logical text segments.

        The existing index_pdf interface and its OCR processor remain PDF-only.
        The Word loader may OCR embedded DOCX rasters without creating a PDF.
        For Word, IndexingResult.page_count counts contributing logical segments.
        """
        self._word_source_pages = None
        self._word_structure = None
        if Path(file_path).suffix.lower() == ".pdf":
            return self.index_pdf(file_path, document_id, chunk_size, chunk_overlap)
        if not isinstance(document_id, str) or not document_id.strip():
            raise ValueError("document_id must be a nonblank string")
        self._report_stage("LOADING")
        structured_loader = getattr(self._word_document_loader, "load_with_structure", None)
        structure: WordStructureSidecar | None = None
        if callable(structured_loader):
            pages, structure = structured_loader(file_path, document_id)
            try:
                validate_word_structure(structure, pages, document_id)
            except (ValueError, TypeError, AttributeError) as exc:
                raise DocumentIndexingError("Word structure does not match its source snapshot") from exc
        else:
            # Existing injected loaders may expose only the contracted load().
            pages = self._word_document_loader.load(file_path, document_id)
        result = self._index_pages(
            pages,
            document_id,
            Path(file_path).name,
            chunk_size,
            chunk_overlap,
            "Word",
            word_structure=structure,
        )
        self._word_source_pages = [page.model_copy() for page in pages]
        self._word_structure = structure.model_copy(deep=True) if structure is not None else None
        return result

    def _index_pages(
        self,
        pages: list[DocumentPage],
        document_id: str,
        document_name: str,
        chunk_size: int,
        chunk_overlap: int,
        source_format: str,
        *,
        word_structure: WordStructureSidecar | None = None,
    ) -> IndexingResult:
        """Share cleaning, chunking and storage without rendering Word into PDF."""
        self._report_stage("CLEANING")
        cleaned_pages: list[DocumentPage] = []
        for page in pages:
            text = self._text_cleaner.clean(page.text)
            if text.strip():
                cleaned_pages.append(
                    DocumentPage(
                        document_id=page.document_id,
                        document_name=page.document_name,
                        page_number=page.page_number,
                        text=text,
                    )
                )
        if self._heading_context_enabled and cleaned_pages:
            cleaned_pages = enrich_pages_with_headings(
                cleaned_pages,
                word_structure=word_structure,
                chunk_size=chunk_size,
            )
        self._report_stage("CHUNKING")
        chunks = self._document_chunker.chunk_pages(
            cleaned_pages, chunk_size=chunk_size, chunk_overlap=chunk_overlap,
        )
        if not chunks:
            raise DocumentIndexingError(f"No indexable text found in {source_format}: {document_name}")

        self._report_stage("EMBEDDING")
        embeddings = self._embedding_provider.embed_documents([chunk.text for chunk in chunks])
        dimension = self._embedding_provider.get_dimension()
        if len(embeddings) != len(chunks) or any(len(vector) != dimension for vector in embeddings):
            raise DocumentIndexingError("Embedding count or dimension does not match the indexed chunks")
        result = IndexingResult(
            document_id=document_id,
            document_name=document_name,
            page_count=len(cleaned_pages),
            chunk_count=len(chunks),
            embedding_dimension=dimension,
        )
        self._report_stage("STORING")
        self._vector_store.add_chunks(chunks, embeddings)
        logger.info(
            "Indexing completed document_id=%s pages=%d chunks=%d dimension=%d",
            result.document_id, result.page_count, result.chunk_count, result.embedding_dimension,
        )
        return result
