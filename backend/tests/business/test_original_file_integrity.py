"""Original downloads stay byte-identical and Word previews disclose text fidelity."""

from pathlib import Path
from uuid import UUID

import pytest

from app.core.enums import DocumentProcessingStatus
from app.models.document import Document
from tests.business.test_direct_word_upload import PARAGRAPHS, WORD_MIME, make_word_bytes


@pytest.fixture
def queued_client(client):
    client.app.state.settings = client.app.state.settings.model_copy(update={
        "document_processing_enabled": True,
    })
    return client


def store_original(client, headers, content: bytes, suffix: str):
    mime = WORD_MIME if suffix == ".docx" else "application/pdf"
    response = client.post(
        "/api/v1/documents", headers=headers["student"],
        data={"visibility": "PRIVATE"},
        files={"file": (f"Bản gốc{suffix}", content, mime)},
    )
    assert response.status_code == 201, response.text
    return UUID(response.json()["id"])


def ready_snapshot(document: Document, db) -> None:
    document.processing_status = DocumentProcessingStatus.READY
    document.processing_stage = "READY"
    document.word_source_segments = [
        {"segment_number": number, "text": text}
        for number, text in enumerate(PARAGRAPHS, 1)
    ]
    db.commit()


@pytest.mark.parametrize("suffix", [".pdf", ".docx"])
@pytest.mark.parametrize("alteration", ["same_size", "different_size"])
def test_changed_original_cannot_be_downloaded_as_the_uploaded_source(
    queued_client, headers, pdf_bytes, db, suffix, alteration,
) -> None:
    original = make_word_bytes() if suffix == ".docx" else pdf_bytes
    identifier = store_original(queued_client, headers, original, suffix)
    document = db.get(Document, identifier)
    path = Path(document.file_path)
    changed = original[:-1] + bytes([original[-1] ^ 1])
    if alteration == "different_size":
        changed += b"altered"
    path.write_bytes(changed)
    before = path.read_bytes(), path.stat().st_mtime_ns

    response = queued_client.get(
        f"/api/v1/documents/{identifier}/file", headers=headers["student"],
    )

    assert response.status_code == 409, response.text
    assert "gốc" in response.json()["detail"]
    assert str(path) not in response.text
    assert document.content_sha256 not in response.text
    assert (path.read_bytes(), path.stat().st_mtime_ns) == before


@pytest.mark.parametrize("snapshot", [False, True])
def test_changed_word_cannot_supply_a_stale_or_reextracted_source_preview(
    queued_client, headers, db, snapshot,
) -> None:
    original = make_word_bytes()
    identifier = store_original(queued_client, headers, original, ".docx")
    document = db.get(Document, identifier)
    ready_snapshot(document, db)
    if not snapshot:
        document.word_source_segments = None
        db.commit()
    path = Path(document.file_path)
    # Keep the ZIP structurally readable and the length unchanged. Changing a
    # timestamp in the central header must still invalidate the uploaded hash.
    changed = bytearray(original)
    changed[10] ^= 1
    path.write_bytes(changed)

    response = queued_client.get(
        f"/api/v1/documents/{identifier}/content", headers=headers["student"],
    )

    assert response.status_code == 409, response.text
    assert "gốc" in response.json()["detail"]
    assert str(path) not in response.text
    assert path.read_bytes() == bytes(changed)


@pytest.mark.parametrize("suffix", [".pdf", ".docx"])
def test_unchanged_download_is_original_bytes_with_private_access_controls(
    queued_client, headers, pdf_bytes, db, suffix,
) -> None:
    original = make_word_bytes() if suffix == ".docx" else pdf_bytes
    identifier = store_original(queued_client, headers, original, suffix)
    document = db.get(Document, identifier)
    path = Path(document.file_path)
    before = path.read_bytes(), path.stat().st_mtime_ns
    endpoint = f"/api/v1/documents/{identifier}/file"

    assert queued_client.get(endpoint).status_code == 401
    assert queued_client.get(endpoint, headers=headers["other"]).status_code == 403
    response = queued_client.get(endpoint, headers=headers["student"])

    assert response.status_code == 200, response.text
    assert response.content == original
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["x-content-type-options"] == "nosniff"
    assert suffix in response.headers["content-disposition"]
    assert (path.read_bytes(), path.stat().st_mtime_ns) == before


def test_word_preview_discloses_extracted_text_and_never_claims_physical_pages(
    queued_client, headers, db,
) -> None:
    identifier = store_original(queued_client, headers, make_word_bytes(), ".docx")
    document = db.get(Document, identifier)
    ready_snapshot(document, db)
    response = queued_client.get(
        f"/api/v1/documents/{identifier}/content", headers=headers["student"],
    )

    assert response.status_code == 200, response.text
    content = response.json()
    assert content["fidelity"] == "EXTRACTED_TEXT"
    assert content["physical_page_numbers_available"] is False
    assert content["location_type"] == "SEGMENT"
    assert content["segments"] == document.word_source_segments
    assert response.headers["cache-control"] == "no-store"


def test_legacy_read_does_not_backfill_a_missing_original_upload_checksum(
    queued_client, headers, db,
) -> None:
    original = make_word_bytes()
    identifier = store_original(queued_client, headers, original, ".docx")
    document = db.get(Document, identifier)
    document.content_sha256 = None
    ready_snapshot(document, db)
    path = Path(document.file_path)
    before = path.read_bytes(), path.stat().st_mtime_ns

    download = queued_client.get(
        f"/api/v1/documents/{identifier}/file", headers=headers["student"],
    )
    preview = queued_client.get(
        f"/api/v1/documents/{identifier}/content", headers=headers["student"],
    )

    assert download.status_code == 200 and download.content == original
    assert preview.status_code == 200, preview.text
    db.refresh(document)
    assert document.content_sha256 is None
    assert preview.json()["physical_page_numbers_available"] is False
    assert (path.read_bytes(), path.stat().st_mtime_ns) == before
