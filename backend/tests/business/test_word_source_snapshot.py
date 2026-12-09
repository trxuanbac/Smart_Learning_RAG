"""Word citations retain the exact indexed segments when OCR settings change."""

from pathlib import Path
from hashlib import sha256
from uuid import UUID

import pytest

from app.models.document import Document
from app.rag.schemas import DocumentPage
from tests.business.test_direct_word_upload import PARAGRAPHS, make_word_bytes, upload_word
from tests.rag.test_word_image_ocr import fake_ocr, image_docx, image_reference


@pytest.fixture
def settings(settings):
    return settings.model_copy(update={
        "document_processing_enabled": False, "word_documents_enabled": True,
        "ocr_enabled": False,
    })


def test_indexing_persists_word_segments_and_preview_never_reextracts(
    client, headers, rag_resources, db, monkeypatch,
) -> None:
    from app.rag.word_document_loader import WordDocumentLoader

    response = upload_word(client, headers, make_word_bytes())
    assert response.status_code == 201, response.text
    document = db.get(Document, UUID(response.json()["id"]))
    expected = [{"segment_number": index, "text": text} for index, text in enumerate(PARAGRAPHS, 1)]
    assert document.word_source_segments == expected

    def cannot_reextract(*args, **kwargs):
        pytest.fail("Indexed Word citations must use the persisted source snapshot")

    monkeypatch.setattr(WordDocumentLoader, "load", cannot_reextract)
    client.app.state.settings = client.app.state.settings.model_copy(update={"ocr_enabled": True})
    preview = client.get(
        f"/api/v1/documents/{document.id}/content", headers=headers["student"],
    )
    assert preview.status_code == 200, preview.text
    assert preview.json()["segments"] == expected


def test_legacy_ready_word_without_snapshot_uses_native_only_ordinals(
    client, headers, rag_resources, db, settings, tmp_path: Path,
) -> None:
    source = image_docx(tmp_path / "old-original.docx", (
        f'<w:p>{image_reference()}</w:p>'
        '<w:p><w:r><w:t>Artificial intelligence uses data.</w:t></w:r></w:p>'
    ))
    response = upload_word(client, headers, source.read_bytes())
    assert response.status_code == 201, response.text
    document = db.get(Document, UUID(response.json()["id"]))
    # Represent an existing READY row from before source snapshots/OCR images.
    document.word_source_segments = None
    document.word_structure = None
    db.commit()
    client.app.state.settings = settings.model_copy(update={
        "ocr_enabled": True, "ocr_tessdata_directory": tmp_path / "absent-resources",
    })
    preview = client.get(
        f"/api/v1/documents/{document.id}/content", headers=headers["student"],
    )
    assert preview.status_code == 200, preview.text
    assert preview.json()["segments"] == [
        {"segment_number": 1, "text": "Artificial intelligence uses data."},
    ]
    assert document.word_source_segments is None


def test_source_pages_capture_original_word_text_and_reset_before_a_failed_next_run(
    rag_resources, settings, tmp_path: Path,
) -> None:
    from app.api.rag_dependencies import build_indexing_service
    from app.core.exceptions import DocumentLoadError

    source = tmp_path / "source.docx"
    source.write_bytes(make_word_bytes())
    indexer = build_indexing_service(*rag_resources, settings=settings)
    indexer.index_document(str(source), "snapshot-test")
    assert indexer.word_source_pages == [
        DocumentPage(document_id="snapshot-test", document_name="source.docx", page_number=index, text=text)
        for index, text in enumerate(PARAGRAPHS, 1)
    ]
    assert indexer.word_structure is not None
    with pytest.raises(DocumentLoadError):
        indexer.index_pdf(str(tmp_path / "missing.pdf"), "next-document")
    assert indexer.word_source_pages is None
    assert indexer.word_structure is None


def test_new_ocr_image_segments_keep_their_indexed_ordinals_after_ocr_is_disabled(
    client, headers, rag_resources, db, settings, tmp_path: Path, monkeypatch,
) -> None:
    from app.repositories.document_chunk_repository import DocumentChunkRepository

    fake_ocr(monkeypatch, "Machine learning uses data.")
    client.app.state.settings = settings.model_copy(update={"ocr_enabled": True})
    source = image_docx(tmp_path / "new-ocr.docx", (
        f'<w:p>{image_reference()}</w:p>'
        '<w:p><w:r><w:t>Artificial intelligence uses algorithms.</w:t></w:r></w:p>'
    ))
    uploaded = upload_word(client, headers, source.read_bytes())
    assert uploaded.status_code == 201, uploaded.text
    document = db.get(Document, UUID(uploaded.json()["id"]))
    assert document.word_source_segments == [
        {"segment_number": 1, "text": "\nMachine learning uses data.\n"},
        {"segment_number": 2, "text": "Artificial intelligence uses algorithms."},
    ]
    chunks = DocumentChunkRepository(db).list_for_document(document.id)
    assert [(chunk.page_number, chunk.text) for chunk in chunks] == [
        (1, "Machine learning uses data."), (2, "Artificial intelligence uses algorithms."),
    ]
    client.app.state.settings = settings.model_copy(update={"ocr_enabled": False})
    preview = client.get(
        f"/api/v1/documents/{document.id}/content", headers=headers["student"],
    )
    assert preview.status_code == 200, preview.text
    assert preview.json()["segments"] == document.word_source_segments


def test_explicit_retry_of_a_legacy_word_pins_snapshot_to_original_digest(
    client, headers, rag_resources, db,
) -> None:
    from app.core.enums import DocumentProcessingStatus

    content = make_word_bytes()
    uploaded = upload_word(client, headers, content)
    assert uploaded.status_code == 201, uploaded.text
    document = db.get(Document, UUID(uploaded.json()["id"]))
    document.content_sha256 = None
    document.word_source_segments = None
    document.processing_status = DocumentProcessingStatus.FAILED
    document.processing_stage = "FAILED"
    db.commit()
    retried = client.post(
        f"/api/v1/documents/{document.id}/retry", headers=headers["student"],
    )
    assert retried.status_code == 200, retried.text
    db.refresh(document)
    assert document.word_source_segments is not None
    assert document.content_sha256 == sha256(content).hexdigest()
