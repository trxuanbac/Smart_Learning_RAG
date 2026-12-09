"""Recoverable local document queue backed by existing document records.

One worker processes at a time across processes sharing the same upload storage.
POSIX advisory locks also exclude retry/delete while a document is indexing.
Sessions and models are created inside the worker, never borrowed from requests.
"""

from collections.abc import Callable, Iterator
from contextlib import contextmanager
import fcntl
import inspect
import logging
import os
from pathlib import Path
from threading import Event, Thread
from uuid import UUID

from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.enums import DocumentProcessingStatus
from app.core.exceptions import ConflictError, NotFoundError
from app.models.document import Document
from app.models.document_chunk import DocumentChunk
from app.rag.indexing_service import DocumentIndexingService
from app.rag.schemas import DocumentChunk as RAGChunk, DocumentPage, RetrievedChunk
from app.rag.vectorstores.base import VectorStore
from app.rag.word_structure_schemas import WordStructureSidecar
from app.rag.word_structure_validation import validate_word_structure
from app.repositories.document_chunk_repository import DocumentChunkRepository
from app.repositories.document_repository import DocumentRepository
from app.services.indexing_vector_store import IndexingVectorStore
from app.services.document_integrity import verify_original_integrity

logger = logging.getLogger(__name__)

PIPELINE_STAGES = {"LOADING", "OCR", "CLEANING", "CHUNKING", "EMBEDDING", "STORING"}
PROCESSING_ERROR = "Document processing failed. You can retry processing this document."
CLEANUP_ERROR = "Incomplete document data could not be cleared. Check storage before retrying."
MISSING_FILE_ERROR = "The original document is unavailable. Upload the document again."
CHANGED_FILE_ERROR = "The original document changed after upload. Upload the original document again."


@contextmanager
def storage_lock(settings: Settings, name: str) -> Iterator[bool]:
    """Try a shared-storage lock; never remove lock files and race their inodes."""
    directory = settings.upload_directory / ".processing-locks"
    directory.mkdir(parents=True, exist_ok=True, mode=0o700)
    descriptor = os.open(directory / name, os.O_CREAT | os.O_RDWR, 0o600)
    acquired = False
    try:
        try:
            fcntl.flock(descriptor, fcntl.LOCK_EX | fcntl.LOCK_NB)
            acquired = True
        except BlockingIOError:
            pass
        yield acquired
    finally:
        if acquired:
            fcntl.flock(descriptor, fcntl.LOCK_UN)
        os.close(descriptor)


@contextmanager
def document_lock(settings: Settings, document_id: UUID) -> Iterator[None]:
    with storage_lock(settings, f"{document_id}.lock") as acquired:
        if not acquired:
            raise ConflictError("Document processing is active. Try again shortly.")
        yield


def process_document(
    session: Session,
    settings: Settings,
    store_factory: Callable[[], VectorStore],
    indexing_factory: Callable[..., DocumentIndexingService],
    document_id: UUID,
) -> bool:
    """Rebuild a queued original while the caller holds its document lock."""
    document = session.get(Document, document_id, populate_existing=True)
    if document is None or document.processing_status not in (
        DocumentProcessingStatus.UPLOADED, DocumentProcessingStatus.PROCESSING
    ):
        return False
    document.processing_status = DocumentProcessingStatus.PROCESSING
    document.processing_stage = "CLEANUP"
    document.processing_error = None
    document.processing_attempts = (document.processing_attempts or 0) + 1
    session.commit()
    chunks = DocumentChunkRepository(session)
    store = None
    cleanup_completed = False
    missing_file = False
    changed_file = False
    source_checked = False
    try:
        path = Path(document.file_path).resolve()
        if not path.is_relative_to(settings.upload_directory.resolve()):
            missing_file = True
            raise FileNotFoundError("Original document is unavailable")

        def verify_source(expected_digest: str | None) -> str:
            nonlocal missing_file, changed_file
            try:
                return verify_original_integrity(path, document.file_size, expected_digest)
            except NotFoundError:
                missing_file = True
                raise
            except ConflictError:
                changed_file = True
                raise

        # Verify before resolving storage or deleting recoverable artifacts.
        # With a legacy NULL digest, this also pins a baseline for this attempt.
        original_digest = verify_source(document.content_sha256)
        source_checked = True
        store = store_factory()
        store.delete_document(str(document_id))
        chunks.delete_document(document_id)
        session.commit()
        cleanup_completed = True

        def report(stage: str) -> None:
            if stage not in PIPELINE_STAGES:
                raise ValueError("Unknown document processing stage")
            document.processing_stage = stage
            session.commit()

        captured = IndexingVectorStore(store, document.file_name)
        # Optional callback is additive: direct service clients may still supply
        # the original one-argument indexing factory.
        try:
            inspect.signature(indexing_factory).bind(captured, progress_callback=report)
        except (TypeError, ValueError):
            indexer = indexing_factory(captured)
        else:
            indexer = indexing_factory(captured, progress_callback=report)
        index = indexer.index_document if path.suffix.lower() in {".doc", ".docx"} else indexer.index_pdf
        index(
            str(path), str(document_id), chunk_size=settings.rag_chunk_size,
            chunk_overlap=settings.rag_chunk_overlap,
        )
        source_pages = getattr(indexer, "word_source_pages", None)
        structure = getattr(indexer, "word_structure", None)
        document.word_source_segments = None
        document.word_structure = None
        if path.suffix.lower() in {".doc", ".docx"} and source_pages is not None:
            if not isinstance(source_pages, list) or any(
                not isinstance(page, DocumentPage)
                or page.document_id != str(document_id) or page.page_number != ordinal
                for ordinal, page in enumerate(source_pages, 1)
            ):
                raise ValueError("Word source snapshot does not match its indexed document")
            document.word_source_segments = [
                {"segment_number": page.page_number, "text": page.text}
                for page in source_pages
            ]
            if structure is not None:
                if not isinstance(structure, WordStructureSidecar):
                    raise ValueError("Word structure must use the versioned sidecar schema")
                validate_word_structure(
                    structure, source_pages, str(document_id), source_sha256=original_digest,
                )
                snapshot = structure.model_copy(update={"document_name": document.file_name}, deep=True)
                document.word_structure = snapshot.model_dump(mode="json")
            if document.content_sha256 is None:
                document.content_sha256 = original_digest
        elif path.suffix.lower() in {".doc", ".docx"} and structure is not None:
            raise ValueError("Word structure requires the matching frozen source pages")
        for chunk in captured.chunks:
            chunks.add(DocumentChunk(
                document_id=document_id, chunk_id=chunk.chunk_id,
                page_number=chunk.page_number, chunk_index=chunk.chunk_index,
                text=chunk.text, vector_id=chunk.chunk_id,
            ))
        # Do not publish vectors/text from an original changed during extraction,
        # OCR or embedding. The exception path removes all partial new artifacts.
        verify_source(original_digest)
        document.processing_status = DocumentProcessingStatus.READY
        document.processing_stage = "READY"
        document.processing_error = None
        session.commit()
    except Exception:
        logger.exception("Document processing failed: document_id=%s", document_id)
        session.rollback()
        cleanup_failed = source_checked and not cleanup_completed
        if store is not None:
            try:
                store.delete_document(str(document_id))
            except Exception:
                cleanup_failed = True
                logger.exception("Document vector cleanup failed: document_id=%s", document_id)
        # SQL failure may prevent publishing FAILED. Let it escape so the worker
        # leaves PROCESSING durable and retries recovery after DB availability.
        if source_checked:
            chunks.delete_document(document_id)
        document = session.get(Document, document_id, populate_existing=True)
        if document is not None:
            document.processing_status = DocumentProcessingStatus.FAILED
            document.processing_stage = "FAILED"
            document.processing_error = (
                CLEANUP_ERROR if cleanup_failed else MISSING_FILE_ERROR if missing_file
                else CHANGED_FILE_ERROR if changed_file else PROCESSING_ERROR
            )
        session.commit()
    return True


class DocumentProcessingWorker:
    """Bounded single worker; SQL state survives process interruption and restart."""

    def __init__(
        self,
        session_factory: Callable[[], Session],
        settings: Settings,
        store_factory: Callable[[], VectorStore],
        indexing_factory: Callable[..., DocumentIndexingService],
    ) -> None:
        self.session_factory = session_factory
        self.settings = settings
        self.store_factory = store_factory
        self.indexing_factory = indexing_factory
        self._stop = Event()
        self._wake = Event()
        self._thread: Thread | None = None

    def start(self) -> None:
        if self._thread is None:
            self._thread = Thread(target=self._run, name="document-processing", daemon=True)
            self._thread.start()

    def notify(self) -> None:
        """Wake a poller; SQL remains the queue even if notifications are lost."""
        self._wake.set()

    def close(self) -> None:
        self._stop.set()
        self._wake.set()
        if self._thread is not None:
            self._thread.join(self.settings.document_processing_shutdown_seconds)
            if self._thread.is_alive():
                logger.info("Document processing is finishing; interrupted work remains recoverable")

    def run_once(self) -> bool:
        """Try one durable job; the leader lock covers its complete attempt."""
        if self._stop.is_set():
            return False
        with storage_lock(self.settings, "worker.lock") as acquired:
            if not acquired or self._stop.is_set():
                return False
            with self.session_factory() as session:
                for document_id in DocumentRepository(session).pending_ids():
                    if self._stop.is_set():
                        return False
                    try:
                        with document_lock(self.settings, document_id):
                            return process_document(
                                session, self.settings, self.store_factory,
                                self.indexing_factory, document_id,
                            )
                    except ConflictError:
                        continue
        return False

    def _run(self) -> None:
        while not self._stop.is_set():
            self._wake.clear()
            try:
                if self.run_once():
                    continue
            except Exception:
                logger.exception("Document queue scan failed; durable state is retained")
            self._wake.wait(self.settings.document_processing_poll_seconds)


class LazyVectorStore(VectorStore):
    """Delay Chroma construction for metadata/queue requests."""

    def __init__(self, factory: Callable[[], VectorStore]) -> None:
        self.factory = factory
        self._delegate: VectorStore | None = None

    @property
    def delegate(self) -> VectorStore:
        if self._delegate is None:
            self._delegate = self.factory()
        return self._delegate

    def add_chunks(self, chunks: list[RAGChunk], embeddings: list[list[float]]) -> None:
        self.delegate.add_chunks(chunks, embeddings)

    def search(
        self, query_embedding: list[float], top_k: int,
        document_ids: list[str] | None = None,
    ) -> list[RetrievedChunk]:
        return self.delegate.search(query_embedding, top_k, document_ids)

    def delete_document(self, document_id: str) -> None:
        self.delegate.delete_document(document_id)

    def clear(self) -> None:
        self.delegate.clear()


def create_document_worker(settings: Settings) -> DocumentProcessingWorker:
    """Compose providers lazily; constructing a worker never loads a model."""
    from app.api.rag_dependencies import (
        build_indexing_service, get_embedding_provider, get_vector_store,
    )
    from app.db.session import get_session_factory

    def indexing_factory(
        writer: VectorStore, *, progress_callback: Callable[[str], None],
    ) -> DocumentIndexingService:
        return build_indexing_service(
            get_embedding_provider(settings), writer, settings=settings,
            progress_callback=progress_callback,
        )

    return DocumentProcessingWorker(
        get_session_factory(settings), settings, lambda: get_vector_store(settings),
        indexing_factory,
    )
