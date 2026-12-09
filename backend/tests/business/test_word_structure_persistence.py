"""Authorized Word previews use persisted structure from the actual indexing pass."""

from hashlib import sha256
from pathlib import Path
from uuid import UUID

import pytest

from app.models.document import Document
from app.rag.word_document_loader import WordDocumentLoader
from tests.business.test_direct_word_upload import PARAGRAPHS, make_word_bytes, upload_word


@pytest.fixture
def settings(settings):
    return settings.model_copy(
        update={
            "document_processing_enabled": False,
            "word_documents_enabled": True,
            "ocr_enabled": False,
        }
    )


def test_successful_upload_persists_structure_and_content_is_the_only_exposing_endpoint(
    client,
    headers,
    rag_resources,
    db,
    monkeypatch,
):
    content = make_word_bytes()
    response = upload_word(client, headers, content)
    assert response.status_code == 201, response.text
    document = db.get(Document, UUID(response.json()["id"]))
    assert document.word_structure is not None
    assert document.word_structure["source_sha256"] == sha256(content).hexdigest()
    assert document.word_structure["document_id"] == str(document.id)
    assert document.word_structure["document_name"] == document.file_name

    def no_reextract(*_):
        pytest.fail("Reading a frozen snapshot must not re-extract or rerun OCR")

    monkeypatch.setattr(WordDocumentLoader, "load", no_reextract)
    monkeypatch.setattr(WordDocumentLoader, "load_with_structure", no_reextract)
    endpoint = f"/api/v1/documents/{document.id}/content"
    assert client.get(endpoint).status_code == 401
    assert client.get(endpoint, headers=headers["other"]).status_code == 403
    for role in ("student", "admin"):
        result = client.get(endpoint, headers=headers[role])
        assert result.status_code == 200, result.text
        assert result.json()["structure"] == document.word_structure
        assert result.json()["content_sha256"] == sha256(content).hexdigest()
        assert result.json()["segments"] == document.word_source_segments
        assert all(
            segment["page_number"] is None for segment in result.json()["structure"]["segments"]
        )
        assert result.headers["cache-control"] == "no-store"
    for metadata in (
        response.json(),
        client.get(f"/api/v1/documents/{document.id}", headers=headers["student"]).json(),
        client.get("/api/v1/documents", headers=headers["student"]).json()[0],
    ):
        assert "word_structure" not in metadata
        assert "structure" not in metadata
        assert "word_source_segments" not in metadata


def test_legacy_snapshot_has_no_automatic_metadata_upgrade_or_hash_backfill(
    client,
    headers,
    rag_resources,
    db,
    monkeypatch,
):
    content = make_word_bytes()
    uploaded = upload_word(client, headers, content)
    document = db.get(Document, UUID(uploaded.json()["id"]))
    document.word_structure = None
    document.content_sha256 = None
    db.commit()
    modified = document.updated_at

    def no_reextract(*_):
        pytest.fail("Existing Word snapshots must retain their original positions")

    monkeypatch.setattr(WordDocumentLoader, "load", no_reextract)
    monkeypatch.setattr(WordDocumentLoader, "load_with_structure", no_reextract)
    result = client.get(f"/api/v1/documents/{document.id}/content", headers=headers["student"])
    assert result.status_code == 200, result.text
    assert result.json()["structure"] is None
    assert result.json()["content_sha256"] == sha256(content).hexdigest()
    assert [segment["text"] for segment in result.json()["segments"]] == list(PARAGRAPHS)
    db.refresh(document)
    assert document.word_structure is None
    assert document.content_sha256 is None
    assert document.updated_at == modified


@pytest.mark.parametrize(
    "changed", ["document", "digest", "hash", "number", "offset", "anchor", "text", "physical_page"]
)
def test_content_rejects_structure_that_no_longer_matches_the_frozen_snapshot(
    client,
    headers,
    rag_resources,
    db,
    changed,
):
    uploaded = upload_word(client, headers, make_word_bytes())
    document = db.get(Document, UUID(uploaded.json()["id"]))
    assert document.word_structure is not None
    import copy

    structure = copy.deepcopy(document.word_structure)
    if changed == "document":
        structure["document_id"] = "other"
    elif changed == "digest":
        structure["source_sha256"] = "0" * 64
    elif changed == "hash":
        structure["segments"][0]["content_hash"] = "0" * 64
    elif changed == "number":
        structure["segments"][0]["segment_number"] = 2
    elif changed == "offset":
        structure["segments"][0]["source_end"] += 1
    elif changed == "anchor":
        structure["segments"][0]["anchor"] = structure["segments"][1]["anchor"]
    elif changed == "text":
        document.word_source_segments = [{"segment_number": 1, "text": "Modified source text."}]
    else:
        structure["segments"][0]["page_number"] = 1
    document.word_structure = structure
    db.commit()
    result = client.get(f"/api/v1/documents/{document.id}/content", headers=headers["student"])
    assert result.status_code == 400, result.text
    assert "Không thể đọc nội dung Word" in result.json()["detail"]
    assert document.file_path not in result.text


def test_worker_compensates_vectors_when_structure_has_wrong_original_hash(
    client,
    headers,
    rag_resources,
    db,
    monkeypatch,
):
    original = WordDocumentLoader.load_with_structure

    def wrong_hash(self, *args):
        pages, structure = original(self, *args)
        structure.source_sha256 = "0" * 64
        return pages, structure

    monkeypatch.setattr(WordDocumentLoader, "load_with_structure", wrong_hash)
    response = upload_word(client, headers, make_word_bytes())
    assert response.status_code == 201, response.text
    assert response.json()["processing_status"] == "FAILED"
    document = db.get(Document, UUID(response.json()["id"]))
    assert document.word_structure is None
    assert document.word_source_segments is None
    assert Path(document.file_path).exists()
    hits = rag_resources[1].search(rag_resources[0].embed_query("data"), 5, [str(document.id)])
    assert hits == []
