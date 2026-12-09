"""Durable document queue behavior with isolated SQL, files and local doubles."""

from io import BytesIO
from hashlib import sha256
from pathlib import Path
import subprocess
import sys
from threading import Event, Thread
from uuid import uuid4

import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

from app.core.enums import DocumentProcessingStatus, DocumentVisibility
from app.db.base import Base
from app.models import Document, DocumentChunk, User
from app.rag.schemas import DocumentChunk as RAGChunk, DocumentPage
from app.repositories.document_chunk_repository import DocumentChunkRepository
from app.repositories.document_repository import DocumentRepository
from app.repositories.subject_repository import SubjectRepository
from app.services.document_service import DocumentService


class MemoryStore:
    """External vector storage boundary; deterministic partial-write behavior."""

    def __init__(self):
        self.rows = {}
        self.cleanup_fails = False

    def delete_document(self, document_id):
        if self.cleanup_fails:
            raise RuntimeError("password=secret /private/server/vector")
        self.rows.pop(document_id, None)

    def add_chunks(self, chunks, embeddings):
        for chunk in chunks:
            self.rows.setdefault(chunk.document_id, []).append(chunk)


@pytest.fixture
def processing_db(tmp_path):
    engine = create_engine(f"sqlite:///{tmp_path / 'queue.sqlite'}", connect_args={"check_same_thread": False})

    @event.listens_for(engine, "connect")
    def foreign_keys(connection, record):
        connection.execute("PRAGMA foreign_keys=ON")

    Base.metadata.create_all(engine)
    factory = sessionmaker(engine, expire_on_commit=False)
    with factory() as session:
        user = User(full_name="Uploader", email="queue@example.com", password_hash="unused", role="STUDENT")
        session.add(user)
        session.commit()
        owner_id = user.id
    yield factory, owner_id
    engine.dispose()


def make_document(factory, owner_id, settings, status=DocumentProcessingStatus.UPLOADED):
    settings.upload_directory.mkdir(exist_ok=True)
    path = settings.upload_directory / f"{uuid4()}.pdf"
    path.write_bytes(b"%PDF-fixture")
    with factory() as session:
        document = Document(uploader_id=owner_id, file_name="fixture.pdf", stored_file_name=path.name,
            file_path=str(path), mime_type="application/pdf", file_size=12,
            visibility=DocumentVisibility.PRIVATE, processing_status=status)
        session.add(document)
        session.commit()
        return document.id


def queue_service(session, settings, store, indexing_factory):
    return DocumentService(DocumentRepository(session), DocumentChunkRepository(session),
        SubjectRepository(session), settings, store, indexing_factory)


def successful_factory(store, *, progress_callback=None):
    class Indexer:
        def index_pdf(self, path, document_id, **kwargs):
            for stage in ("LOADING", "CLEANING", "CHUNKING", "EMBEDDING", "STORING"):
                if progress_callback:
                    progress_callback(stage)
            store.add_chunks([RAGChunk(document_id=document_id, document_name="fixture.pdf", chunk_id=f"{document_id}:new", page_number=1,
                chunk_index=0, text="Recovered text")], [[1.0]])
    return Indexer()


def test_background_upload_returns_queued_without_resolving_models_or_store(
    client, headers, pdf_bytes, monkeypatch
):
    from app.api.rag_dependencies import get_embedding_provider, get_vector_store
    client.app.state.settings = client.app.state.settings.model_copy(update={"document_processing_enabled": True})

    def unavailable():
        raise AssertionError("Upload eagerly resolved an indexing provider")

    client.app.dependency_overrides[get_embedding_provider] = unavailable
    client.app.dependency_overrides[get_vector_store] = unavailable
    response = client.post("/api/v1/documents", headers=headers["student"], data={"visibility": "PRIVATE"},
        files={"file": ("queued.pdf", pdf_bytes, "application/pdf")})
    assert response.status_code == 201, response.text
    assert response.json()["processing_status"] == "UPLOADED"
    assert response.json()["processing_stage"] == "QUEUED"
    assert response.json()["processing_attempts"] == 0
    assert response.json()["processing_error"] is None


def test_worker_recovers_interrupted_job_and_replaces_partial_artifacts(processing_db, settings):
    from app.services.document_processing import DocumentProcessingWorker
    factory, owner_id = processing_db
    identifier = make_document(factory, owner_id, settings, DocumentProcessingStatus.PROCESSING)
    with factory() as session:
        session.add(DocumentChunk(document_id=identifier, chunk_id="stale", page_number=1, chunk_index=0, text="Partial", vector_id="stale"))
        session.commit()
    store = MemoryStore()
    store.rows[str(identifier)] = ["partial-vector"]
    stages = []

    def indexer(writer, *, progress_callback):
        def report(stage):
            progress_callback(stage)
            with factory() as observer:
                stages.append(observer.get(Document, identifier).processing_stage)
        return successful_factory(writer, progress_callback=report)

    worker = DocumentProcessingWorker(factory, settings, lambda: store, indexer)
    assert worker.run_once()
    with factory() as session:
        document = session.get(Document, identifier)
        assert document.processing_status == DocumentProcessingStatus.READY
        assert document.processing_stage == "READY"
        assert document.processing_attempts == 1
        assert document.processing_error is None
        assert [chunk.text for chunk in DocumentChunkRepository(session).list_for_document(identifier)] == ["Recovered text"]
    assert stages == ["LOADING", "CLEANING", "CHUNKING", "EMBEDDING", "STORING"]
    assert [chunk.text for chunk in store.rows[str(identifier)]] == ["Recovered text"]
    assert not worker.run_once()


def test_restart_does_not_automatically_retry_failed_or_reindex_ready(processing_db, settings):
    from app.services.document_processing import DocumentProcessingWorker
    factory, owner_id = processing_db
    make_document(factory, owner_id, settings, DocumentProcessingStatus.READY)
    make_document(factory, owner_id, settings, DocumentProcessingStatus.FAILED)
    worker = DocumentProcessingWorker(factory, settings, lambda: pytest.fail("No indexing for terminal rows"), successful_factory)
    assert not worker.run_once()


@pytest.mark.parametrize("failure", ["missing_file", "partial_write", "cleanup"])
def test_worker_failure_is_terminal_and_public_metadata_hides_internal_details(processing_db, settings, failure):
    from app.services.document_processing import DocumentProcessingWorker
    factory, owner_id = processing_db
    identifier = make_document(factory, owner_id, settings)
    store = MemoryStore()
    if failure == "missing_file":
        with factory() as session:
            Path(session.get(Document, identifier).file_path).unlink()
    if failure == "cleanup":
        store.cleanup_fails = True

    def indexer(writer, *, progress_callback):
        pipeline = successful_factory(writer, progress_callback=progress_callback)
        class FailingIndexer:
            def index_pdf(self, *args, **kwargs):
                pipeline.index_pdf(*args, **kwargs)
                raise RuntimeError("password=secret /private/server/document.pdf")
        return FailingIndexer()

    worker = DocumentProcessingWorker(factory, settings, lambda: store, indexer)
    assert worker.run_once()
    with factory() as session:
        document = session.get(Document, identifier)
        assert document.processing_status == DocumentProcessingStatus.FAILED
        assert document.processing_stage == "FAILED"
        assert document.processing_attempts == 1
        assert document.processing_error
        assert "secret" not in document.processing_error
        assert "/private" not in document.processing_error
        assert DocumentChunkRepository(session).list_for_document(identifier) == []
    if failure != "cleanup":
        assert str(identifier) not in store.rows
    assert not worker.run_once()


def test_retry_requires_failed_and_owner_or_admin_and_preserves_attempt_count(client, headers, accounts, db, settings):
    client.app.state.settings = settings.model_copy(update={"document_processing_enabled": True})
    document = Document(uploader_id=accounts["lecturer"].id, file_name="retry.pdf", stored_file_name="retry.pdf",
        file_path=str(settings.upload_directory / "retry.pdf"), mime_type="application/pdf", file_size=12,
        visibility=DocumentVisibility.PUBLIC, processing_status=DocumentProcessingStatus.FAILED,
        processing_stage="FAILED", processing_error="Safe previous failure", processing_attempts=2)
    db.add(document)
    db.commit()
    endpoint = f"/api/v1/documents/{document.id}/retry"
    assert client.post(endpoint, headers=headers["student"]).status_code == 403
    response = client.post(endpoint, headers=headers["lecturer"])
    assert response.status_code == 200, response.text
    assert response.json()["processing_status"] == "UPLOADED"
    assert response.json()["processing_stage"] == "QUEUED"
    assert response.json()["processing_error"] is None
    assert response.json()["processing_attempts"] == 2
    assert client.post(endpoint, headers=headers["admin"]).status_code == 409
    db.refresh(document)
    document.processing_status = DocumentProcessingStatus.FAILED
    db.commit()
    assert client.post(endpoint, headers=headers["admin"]).status_code == 200


def test_parallel_workers_and_delete_cannot_resurrect_or_duplicate_an_active_document(processing_db, settings):
    from app.core.exceptions import ConflictError
    from app.services.document_processing import DocumentProcessingWorker
    factory, owner_id = processing_db
    identifier = make_document(factory, owner_id, settings)
    started, release = Event(), Event()
    store = MemoryStore()

    def blocked_indexer(writer, *, progress_callback):
        pipeline = successful_factory(writer, progress_callback=progress_callback)
        class BlockedIndexer:
            def index_pdf(self, *args, **kwargs):
                started.set()
                assert release.wait(5)
                pipeline.index_pdf(*args, **kwargs)
        return BlockedIndexer()

    first = DocumentProcessingWorker(factory, settings, lambda: store, blocked_indexer)
    second = DocumentProcessingWorker(factory, settings, lambda: store, successful_factory)
    thread = Thread(target=first.run_once)
    thread.start()
    try:
        assert started.wait(5)
        assert not second.run_once()
        # A distinct interpreter must observe the same advisory lock.
        probe = subprocess.run([sys.executable, "-c", """
import fcntl, os, sys
fd = os.open(sys.argv[1], os.O_RDWR)
try:
    fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
except BlockingIOError:
    print('busy')
else:
    print('free')
os.close(fd)
""", str(settings.upload_directory / ".processing-locks" / "worker.lock")],
            check=True, capture_output=True, text=True, timeout=5)
        assert probe.stdout.strip() == "busy"
        with factory() as session:
            service = queue_service(session, settings, store, successful_factory)
            with pytest.raises(ConflictError):
                service.delete(identifier, session.get(User, owner_id))
            assert session.get(Document, identifier) is not None
    finally:
        release.set()
        thread.join(5)
    assert not thread.is_alive()
    with factory() as session:
        service = queue_service(session, settings, store, successful_factory)
        service.delete(identifier, session.get(User, owner_id))
        assert session.get(Document, identifier) is None
    assert not second.run_once()
    assert str(identifier) not in store.rows


def test_queued_delete_then_worker_scan_cannot_recreate_removed_document(processing_db, settings):
    from app.services.document_processing import DocumentProcessingWorker
    factory, owner_id = processing_db
    identifier = make_document(factory, owner_id, settings)
    store = MemoryStore()
    with factory() as session:
        queue_service(session, settings, store, successful_factory).delete(identifier, session.get(User, owner_id))
    assert not DocumentProcessingWorker(factory, settings, lambda: store, successful_factory).run_once()
    assert not store.rows


def test_interruption_after_vector_write_is_recovered_by_a_new_worker(processing_db, settings):
    from app.services.document_processing import DocumentProcessingWorker
    factory, owner_id = processing_db
    identifier = make_document(factory, owner_id, settings)
    store = MemoryStore()

    class ProcessInterrupted(BaseException):
        pass

    def interrupted_factory(writer, *, progress_callback):
        pipeline = successful_factory(writer, progress_callback=progress_callback)
        class InterruptedIndexer:
            def index_pdf(self, *args, **kwargs):
                pipeline.index_pdf(*args, **kwargs)
                raise ProcessInterrupted()
        return InterruptedIndexer()

    with pytest.raises(ProcessInterrupted):
        DocumentProcessingWorker(factory, settings, lambda: store, interrupted_factory).run_once()
    with factory() as session:
        assert session.get(Document, identifier).processing_status == DocumentProcessingStatus.PROCESSING
    assert str(identifier) in store.rows
    assert DocumentProcessingWorker(factory, settings, lambda: store, successful_factory).run_once()
    with factory() as session:
        document = session.get(Document, identifier)
        assert document.processing_status == DocumentProcessingStatus.READY
        assert document.processing_attempts == 2
        assert len(DocumentChunkRepository(session).list_for_document(identifier)) == 1
    assert len(store.rows[str(identifier)]) == 1


@pytest.fixture(params=[".pdf", ".docx"])
def queued_original(request, processing_db, settings, pdf_bytes):
    """Use the actual upload path so the queued row has its upload-time digest."""
    from tests.business.test_direct_word_upload import WORD_MIME, make_word_bytes

    factory, owner_id = processing_db
    configuration = settings.model_copy(update={"document_processing_enabled": True})
    is_word = request.param == ".docx"
    content = make_word_bytes() if is_word else pdf_bytes
    name = "Original" + request.param
    mime = WORD_MIME if is_word else "application/pdf"
    with factory() as session:
        service = queue_service(session, configuration, MemoryStore(), successful_factory)
        document = service.upload(
            BytesIO(content), name, mime, DocumentVisibility.PRIVATE, None,
            session.get(User, owner_id),
        )
        identifier, path = document.id, Path(document.file_path)
    return factory, configuration, identifier, path, content


def preserving_factory(writer, *, progress_callback=None, change_source=False):
    """Exercise worker state/compensation without loading an embedding model."""
    pipeline = successful_factory(writer, progress_callback=progress_callback)

    class Indexer:
        word_source_pages = None

        def index_pdf(self, path, document_id, **kwargs):
            pipeline.index_pdf(path, document_id, **kwargs)
            if Path(path).suffix == ".docx":
                self.word_source_pages = [DocumentPage(
                    document_id=document_id, document_name="Original.docx",
                    page_number=1, text="Recovered text",
                )]
            if change_source:
                content = Path(path).read_bytes()
                Path(path).write_bytes(content[:-1] + bytes([content[-1] ^ 1]))

        index_document = index_pdf

    return Indexer()


def test_worker_rejects_queued_original_tampering_before_cleaning_existing_artifacts(
    queued_original,
) -> None:
    from app.services.document_processing import DocumentProcessingWorker

    factory, settings, identifier, path, original = queued_original
    changed = original[:-1] + bytes([original[-1] ^ 1])
    path.write_bytes(changed)
    store = MemoryStore()
    store.rows[str(identifier)] = ["previous-vector"]
    with factory() as session:
        session.add(DocumentChunk(
            document_id=identifier, chunk_id="previous-chunk", page_number=1,
            chunk_index=0, text="Previous source", vector_id="previous-chunk",
        ))
        session.commit()

    assert DocumentProcessingWorker(factory, settings, lambda: store, preserving_factory).run_once()

    with factory() as session:
        document = session.get(Document, identifier)
        assert document.processing_status == DocumentProcessingStatus.FAILED
        assert document.processing_error
        assert "changed" in document.processing_error.lower()
        assert document.content_sha256 == sha256(original).hexdigest()
        assert document.word_source_segments is None
        chunks = DocumentChunkRepository(session).list_for_document(identifier)
        assert [chunk.text for chunk in chunks] == ["Previous source"]
    assert store.rows[str(identifier)] == ["previous-vector"]
    assert path.read_bytes() == changed


@pytest.mark.parametrize("has_upload_digest", [True, False])
def test_worker_cannot_publish_ready_when_original_changes_during_indexing(
    queued_original, has_upload_digest,
) -> None:
    from app.services.document_processing import DocumentProcessingWorker

    factory, settings, identifier, path, original = queued_original
    if not has_upload_digest:
        with factory() as session:
            session.get(Document, identifier).content_sha256 = None
            session.commit()
    store = MemoryStore()

    def changing_factory(writer, *, progress_callback=None):
        return preserving_factory(writer, progress_callback=progress_callback, change_source=True)

    assert DocumentProcessingWorker(factory, settings, lambda: store, changing_factory).run_once()

    with factory() as session:
        document = session.get(Document, identifier)
        assert document.processing_status == DocumentProcessingStatus.FAILED
        assert "changed" in document.processing_error.lower()
        expected_digest = sha256(original).hexdigest() if has_upload_digest else None
        assert document.content_sha256 == expected_digest
        assert document.word_source_segments is None
        assert DocumentChunkRepository(session).list_for_document(identifier) == []
    assert str(identifier) not in store.rows
    assert path.exists() and len(path.read_bytes()) == len(original)
    assert path.read_bytes() != original


def test_worker_accepts_unchanged_original_without_rewriting_it(queued_original) -> None:
    from app.services.document_processing import DocumentProcessingWorker

    factory, settings, identifier, path, original = queued_original
    before = path.read_bytes(), path.stat().st_mtime_ns
    store = MemoryStore()

    assert DocumentProcessingWorker(factory, settings, lambda: store, preserving_factory).run_once()

    with factory() as session:
        document = session.get(Document, identifier)
        assert document.processing_status == DocumentProcessingStatus.READY
        assert document.content_sha256 == sha256(original).hexdigest()
        assert [chunk.text for chunk in DocumentChunkRepository(session).list_for_document(identifier)] == ["Recovered text"]
    assert (path.read_bytes(), path.stat().st_mtime_ns) == before
    assert len(store.rows[str(identifier)]) == 1


def test_sql_publication_failure_removes_partial_vectors_and_chunks(processing_db, settings):
    from app.services.document_processing import DocumentProcessingWorker
    factory, owner_id = processing_db
    identifier = make_document(factory, owner_id, settings)
    store = MemoryStore()

    def duplicate_factory(writer, *, progress_callback):
        pipeline = successful_factory(writer, progress_callback=progress_callback)
        class DuplicateIndexer:
            def index_pdf(self, *args, **kwargs):
                pipeline.index_pdf(*args, **kwargs)
                pipeline.index_pdf(*args, **kwargs)
        return DuplicateIndexer()

    assert DocumentProcessingWorker(factory, settings, lambda: store, duplicate_factory).run_once()
    with factory() as session:
        assert session.get(Document, identifier).processing_status == DocumentProcessingStatus.FAILED
        assert DocumentChunkRepository(session).list_for_document(identifier) == []
    assert str(identifier) not in store.rows


def test_request_session_can_close_before_worker_processes_persisted_upload(processing_db, settings):
    from app.services.document_processing import DocumentProcessingWorker
    factory, owner_id = processing_db
    store = MemoryStore()
    background = settings.model_copy(update={"document_processing_enabled": True})
    with factory() as request_session:
        document = queue_service(request_session, background, store, successful_factory).upload(
            BytesIO(b"%PDF-fixture"), "closed-session.pdf", "application/pdf",
            DocumentVisibility.PRIVATE, None, request_session.get(User, owner_id),
        )
        identifier = document.id
    assert DocumentProcessingWorker(factory, settings, lambda: store, successful_factory).run_once()
    with factory() as observer:
        assert observer.get(Document, identifier).processing_status == DocumentProcessingStatus.READY


def test_shutdown_retains_active_lock_and_leaves_later_job_durable(processing_db, settings):
    from app.services.document_processing import DocumentProcessingWorker
    factory, owner_id = processing_db
    first_id = make_document(factory, owner_id, settings)
    second_id = make_document(factory, owner_id, settings)
    # created_at may have second precision in SQLite; force deterministic queue order.
    from datetime import datetime, timezone
    with factory() as session:
        session.get(Document, first_id).created_at = datetime(2020, 1, 1, tzinfo=timezone.utc)
        session.commit()
    started, release, indexed = Event(), Event(), Event()
    store = MemoryStore()

    def blocked_factory(writer, *, progress_callback):
        pipeline = successful_factory(writer, progress_callback=progress_callback)
        class BlockedIndexer:
            def index_pdf(self, *args, **kwargs):
                started.set()
                assert release.wait(5)
                pipeline.index_pdf(*args, **kwargs)
                indexed.set()
        return BlockedIndexer()

    worker = DocumentProcessingWorker(factory,
        settings.model_copy(update={"document_processing_shutdown_seconds": 0}), lambda: store, blocked_factory)
    worker.start()
    try:
        assert started.wait(5)
        worker.close()
        competitor = DocumentProcessingWorker(factory, settings, lambda: store, successful_factory)
        assert not competitor.run_once()
        with factory() as observer:
            assert observer.get(Document, first_id).processing_status == DocumentProcessingStatus.PROCESSING
            assert observer.get(Document, second_id).processing_status == DocumentProcessingStatus.UPLOADED
    finally:
        release.set()
        assert indexed.wait(5)
        worker.settings = settings.model_copy(update={"document_processing_shutdown_seconds": 5})
        worker.close()
    with factory() as observer:
        assert observer.get(Document, first_id).processing_status == DocumentProcessingStatus.READY
        assert observer.get(Document, second_id).processing_status == DocumentProcessingStatus.UPLOADED
    assert competitor.run_once()
    with factory() as observer:
        assert observer.get(Document, second_id).processing_status == DocumentProcessingStatus.READY


@pytest.mark.parametrize("action", ["retry", "delete"])
def test_concurrent_delete_returns_not_found_instead_of_using_stale_metadata(processing_db, settings, monkeypatch, action):
    from app.core.exceptions import NotFoundError
    factory, owner_id = processing_db
    identifier = make_document(factory, owner_id, settings, DocumentProcessingStatus.FAILED)
    store = MemoryStore()
    with factory() as session:
        service = queue_service(session, settings, store, successful_factory)
        get_before_lock = service.get

        def read_then_delete(document_id, user):
            document = get_before_lock(document_id, user)
            with factory() as concurrent:
                queue_service(concurrent, settings, store, successful_factory).delete(
                    document_id, concurrent.get(User, owner_id))
            return document

        monkeypatch.setattr(service, "get", read_then_delete)
        with pytest.raises(NotFoundError):
            getattr(service, action)(identifier, session.get(User, owner_id))
    with factory() as observer:
        assert observer.get(Document, identifier) is None
    assert not store.rows


def ready_document_with_artifacts(factory, owner_id, settings, store):
    identifier = make_document(factory, owner_id, settings, DocumentProcessingStatus.READY)
    with factory() as session:
        session.add(DocumentChunk(document_id=identifier, chunk_id=f"{identifier}:old", page_number=1,
            chunk_index=0, text="Original text", vector_id=f"{identifier}:old"))
        session.commit()
    store.rows[str(identifier)] = ["original-vector"]
    return identifier


def test_delete_marker_commit_failure_preserves_ready_document_artifacts(processing_db, settings, monkeypatch):
    from sqlalchemy.exc import OperationalError
    factory, owner_id = processing_db
    store = MemoryStore()
    identifier = ready_document_with_artifacts(factory, owner_id, settings, store)
    with factory() as session:
        def fail_commit():
            raise OperationalError("COMMIT", {}, RuntimeError("simulated persistent outage"))
        monkeypatch.setattr(session, "commit", fail_commit)
        with pytest.raises(OperationalError):
            queue_service(session, settings, store, successful_factory).delete(identifier, session.get(User, owner_id))
    with factory() as observer:
        document = observer.get(Document, identifier)
        assert document.processing_status == DocumentProcessingStatus.READY
        assert Path(document.file_path).is_file()
        assert len(DocumentChunkRepository(observer).list_for_document(identifier)) == 1
    assert store.rows[str(identifier)] == ["original-vector"]


def test_delete_database_outage_after_vector_removal_leaves_recoverable_processing_marker(processing_db, settings, monkeypatch):
    from sqlalchemy.exc import OperationalError
    from app.services.document_processing import DocumentProcessingWorker
    factory, owner_id = processing_db
    store = MemoryStore()
    identifier = ready_document_with_artifacts(factory, owner_id, settings, store)
    original_delete = store.delete_document
    with factory() as session:
        def fail_commit():
            raise OperationalError("COMMIT", {}, RuntimeError("simulated persistent outage"))

        def delete_then_database_outage(document_id):
            original_delete(document_id)
            monkeypatch.setattr(session, "commit", fail_commit)

        monkeypatch.setattr(store, "delete_document", delete_then_database_outage)
        with pytest.raises(OperationalError):
            queue_service(session, settings, store, successful_factory).delete(identifier, session.get(User, owner_id))
    with factory() as observer:
        document = observer.get(Document, identifier)
        assert document.processing_status == DocumentProcessingStatus.PROCESSING
        assert Path(document.file_path).is_file()
        assert len(DocumentChunkRepository(observer).list_for_document(identifier)) == 1
    assert str(identifier) not in store.rows
    monkeypatch.setattr(store, "delete_document", original_delete)
    assert DocumentProcessingWorker(factory, settings, lambda: store, successful_factory).run_once()
    with factory() as observer:
        assert observer.get(Document, identifier).processing_status == DocumentProcessingStatus.READY
    assert len(store.rows[str(identifier)]) == 1


@pytest.mark.parametrize("boundary", ["vector_removal", "sql_flush"])
def test_delete_process_crash_after_vector_removal_leaves_original_pdf_recoverable(processing_db, settings, monkeypatch, boundary):
    from app.services.document_processing import DocumentProcessingWorker
    factory, owner_id = processing_db
    store = MemoryStore()
    identifier = ready_document_with_artifacts(factory, owner_id, settings, store)
    original_delete = store.delete_document

    class ProcessCrashed(BaseException):
        pass

    def delete_then_crash(document_id):
        original_delete(document_id)
        raise ProcessCrashed()

    if boundary == "vector_removal":
        monkeypatch.setattr(store, "delete_document", delete_then_crash)
    else:
        original_sql_delete = DocumentRepository.delete

        def flush_then_crash(repository, document):
            original_sql_delete(repository, document)
            raise ProcessCrashed()

        monkeypatch.setattr(DocumentRepository, "delete", flush_then_crash)
    with factory() as session:
        with pytest.raises(ProcessCrashed):
            queue_service(session, settings, store, successful_factory).delete(identifier, session.get(User, owner_id))
    with factory() as observer:
        document = observer.get(Document, identifier)
        assert document.processing_status == DocumentProcessingStatus.PROCESSING
        assert Path(document.file_path).is_file()
    assert str(identifier) not in store.rows
    monkeypatch.setattr(store, "delete_document", original_delete)
    assert DocumentProcessingWorker(factory, settings, lambda: store, successful_factory).run_once()
    with factory() as observer:
        assert observer.get(Document, identifier).processing_status == DocumentProcessingStatus.READY
    assert len(store.rows[str(identifier)]) == 1
