"""Word intake validates originals without rendering canonical PDF copies."""

from io import BytesIO
from pathlib import Path
from uuid import UUID
from zipfile import ZIP_STORED, ZipFile

import pytest
from sqlalchemy import func, select

from app.core.exceptions import DocumentLoadError
from app.models.document import Document
from app.repositories.document_chunk_repository import DocumentChunkRepository
from tests.business.test_direct_word_upload import (
    WORD_MIME,
    make_word_bytes,
    retained_files,
    upload_word,
)


@pytest.fixture
def native_word_bytes() -> bytes:
    return make_word_bytes()


@pytest.fixture
def settings(settings, tmp_path):
    """Keep tests away from application uploads and research drafts."""
    return settings.model_copy(update={
        "research_storage_path": tmp_path / "research",
        "word_documents_enabled": True,
        "document_processing_enabled": False,
    })


def test_queued_word_retains_original_metadata_without_loading_rag_resources(
    client, headers, native_word_bytes, settings, db,
) -> None:
    client.app.state.settings = settings.model_copy(update={"document_processing_enabled": True})
    response = upload_word(client, headers, native_word_bytes, name="Networks.DOCX")
    assert response.status_code == 201, response.text
    metadata = response.json()
    assert metadata["file_name"] == "Networks.DOCX"
    assert metadata["file_size"] == len(native_word_bytes)
    assert metadata["mime_type"] == WORD_MIME
    assert metadata["processing_status"] == "UPLOADED"
    original = db.get(Document, UUID(metadata["id"]))
    assert Path(original.file_path).suffix == ".docx"
    assert Path(original.file_path).read_bytes() == native_word_bytes
    assert retained_files(settings.upload_directory) == [Path(original.file_path)]
    assert client.get(f"/api/v1/documents/{metadata['id']}/content", headers=headers["student"]).status_code == 409


@pytest.mark.parametrize("limit_kind,expected_status", [("storage", 429), ("file", 400)])
def test_original_word_size_is_checked_before_publication_and_partial_bytes_are_removed(
    client, headers, native_word_bytes, settings, db, limit_kind, expected_status,
) -> None:
    client.app.state.settings = settings.model_copy(update={
        "usage_limits_enabled": limit_kind == "storage",
        "usage_max_storage_mb": 1,
        "max_upload_size_mb": 2 if limit_kind == "storage" else 1,
        "document_processing_enabled": True,
    })
    oversized = BytesIO(native_word_bytes)
    with ZipFile(oversized, "a", compression=ZIP_STORED) as archive:
        archive.writestr("word/media/large.bin", b"0" * (1024 * 1024))
    response = upload_word(client, headers, oversized.getvalue())
    assert response.status_code == expected_status, response.text
    assert db.scalar(select(func.count()).select_from(Document)) == 0
    assert retained_files(settings.upload_directory) == []


def test_disallowed_word_visibility_is_rejected_before_retaining_any_file(
    client, headers, native_word_bytes, settings, db,
) -> None:
    response = client.post(
        "/api/v1/documents", headers=headers["student"], data={"visibility": "PUBLIC"},
        files={"file": ("Source.docx", native_word_bytes, WORD_MIME)},
    )
    assert response.status_code == 403, response.text
    assert db.scalar(select(func.count()).select_from(Document)) == 0
    assert retained_files(settings.upload_directory) == []


def test_disabled_word_intake_rejects_without_retaining_an_original(
    client, headers, native_word_bytes, settings, db,
) -> None:
    client.app.state.settings = settings.model_copy(update={"word_documents_enabled": False})
    response = upload_word(client, headers, native_word_bytes)
    assert response.status_code == 400, response.text
    assert "Word" in response.json()["detail"]
    assert db.scalar(select(func.count()).select_from(Document)) == 0
    assert retained_files(settings.upload_directory) == []


def test_legacy_pdf_conversion_setting_does_not_disable_direct_word_intake(
    client, headers, native_word_bytes, settings,
) -> None:
    client.app.state.settings = settings.model_copy(update={
        "word_conversion_enabled": False, "document_processing_enabled": True,
    })
    response = upload_word(client, headers, native_word_bytes)
    assert response.status_code == 201, response.text
    assert response.json()["file_name"].endswith(".docx")


@pytest.mark.parametrize("content_type", ["application/pdf", "text/plain", "application/msword"])
def test_word_mime_must_match_the_original_document_extension(
    client, headers, native_word_bytes, settings, db, content_type,
) -> None:
    response = client.post(
        "/api/v1/documents", headers=headers["student"], data={"visibility": "PRIVATE"},
        files={"file": ("Source.docx", native_word_bytes, content_type)},
    )
    assert response.status_code == 400, response.text
    assert db.scalar(select(func.count()).select_from(Document)) == 0
    assert retained_files(settings.upload_directory) == []


def test_native_docx_intake_does_not_wait_for_the_obsolete_pdf_conversion_slot(
    client, headers, native_word_bytes, settings,
) -> None:
    from app.services.document_processing import storage_lock

    client.app.state.settings = settings.model_copy(update={"document_processing_enabled": True})
    with storage_lock(settings, "word-conversion.lock") as acquired:
        assert acquired
        response = upload_word(client, headers, native_word_bytes)
    assert response.status_code == 201, response.text
    assert response.json()["file_name"].endswith(".docx")


@pytest.mark.parametrize("stem_length,expected_status", [(250, 201), (251, 400)])
def test_word_filename_limit_applies_to_its_original_extension(
    client, headers, native_word_bytes, settings, db, stem_length, expected_status,
) -> None:
    client.app.state.settings = settings.model_copy(update={"document_processing_enabled": True})
    name = "x" * stem_length + ".docx"
    response = upload_word(client, headers, native_word_bytes, name=name)
    assert response.status_code == expected_status, response.text
    if expected_status == 201:
        assert response.json()["file_name"] == name
        assert response.json()["file_size"] == len(native_word_bytes)
        assert response.json()["mime_type"] == WORD_MIME
    else:
        assert db.scalar(select(func.count()).select_from(Document)) == 0
        assert retained_files(settings.upload_directory) == []


def test_failed_word_indexing_retains_original_and_retry_rebuilds_it(
    client, headers, native_word_bytes, rag_resources, db, monkeypatch,
) -> None:
    from app.rag.word_document_loader import WordDocumentLoader

    original_load = WordDocumentLoader.load_with_structure

    def unavailable(*args, **kwargs):
        raise DocumentLoadError("Synthetic transient Word reader failure")

    monkeypatch.setattr(WordDocumentLoader, "load_with_structure", unavailable)
    response = upload_word(client, headers, native_word_bytes)
    assert response.status_code == 201, response.text
    metadata = response.json()
    assert metadata["processing_status"] == "FAILED"
    identifier = UUID(metadata["id"])
    record = db.get(Document, identifier)
    assert Path(record.file_path).read_bytes() == native_word_bytes
    assert DocumentChunkRepository(db).list_for_document(identifier) == []
    assert rag_resources[1].search(rag_resources[0].embed_query("Artificial intelligence"), 5, [metadata["id"]]) == []
    monkeypatch.setattr(WordDocumentLoader, "load_with_structure", original_load)
    retried = client.post(f"/api/v1/documents/{identifier}/retry", headers=headers["student"])
    assert retried.status_code == 200, retried.text
    assert retried.json()["processing_status"] == "READY"
    assert retried.json()["file_name"].endswith(".docx")
    assert Path(record.file_path).read_bytes() == native_word_bytes
    assert DocumentChunkRepository(db).list_for_document(identifier)


def test_delete_word_removes_original_chunks_and_vectors(
    client, headers, native_word_bytes, rag_resources, db,
) -> None:
    uploaded = upload_word(client, headers, native_word_bytes)
    assert uploaded.status_code == 201, uploaded.text
    identifier = UUID(uploaded.json()["id"])
    record = db.get(Document, identifier)
    original = Path(record.file_path)
    assert original.is_file()
    endpoint = f"/api/v1/documents/{identifier}"
    assert client.delete(endpoint, headers=headers["other"]).status_code == 403
    assert original.is_file()
    deleted = client.delete(endpoint, headers=headers["student"])
    assert deleted.status_code == 204, deleted.text
    assert not original.exists()
    assert db.get(Document, identifier) is None
    assert DocumentChunkRepository(db).list_for_document(identifier) == []
    assert rag_resources[1].search(rag_resources[0].embed_query("Artificial intelligence"), 5, [str(identifier)]) == []
