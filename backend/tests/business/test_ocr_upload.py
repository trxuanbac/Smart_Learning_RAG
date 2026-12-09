"""An image-only upload is indexed through the real optional OCR adapter."""

from pathlib import Path

import pymupdf
import pytest
from sqlalchemy import select

from app.models.document_chunk import DocumentChunk


@pytest.fixture
def settings(settings):
    resources = Path(__file__).resolve().parents[2] / "data" / "ocr"
    if not all((resources / f"{language}.traineddata").is_file() for language in ("eng", "vie")):
        pytest.skip("Install optional OCR data with python scripts/setup_ocr.py")
    return settings.model_copy(update={"ocr_enabled": True, "ocr_tessdata_directory": resources})


def test_image_only_upload_becomes_ready_without_changing_original_pdf(
    client,
    headers,
    rag_resources,
    db,
):
    with pymupdf.open() as rendered:
        page = rendered.new_page()
        page.insert_text((72, 100), "Artificial intelligence uses data.", fontsize=22)
        image = page.get_pixmap(matrix=pymupdf.Matrix(2, 2)).tobytes("png")
        with pymupdf.open() as scanned:
            scanned.new_page().insert_image(page.rect, stream=image)
            original = scanned.tobytes()

    response = client.post(
        "/api/v1/documents",
        headers=headers["student"],
        data={"visibility": "PRIVATE"},
        files={"file": ("Scanned AI.pdf", original, "application/pdf")},
    )
    assert response.status_code == 201, response.text
    document = response.json()
    assert document["processing_status"] == "READY"
    chunks = list(db.scalars(select(DocumentChunk)))
    assert chunks
    assert all(chunk.page_number == 1 for chunk in chunks)
    assert "Artificial intelligence" in " ".join(chunk.text for chunk in chunks)
    downloaded = client.get(f"/api/v1/documents/{document['id']}/file", headers=headers["student"])
    assert downloaded.content == original
