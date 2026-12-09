"""Original Word sources remain Word through indexing, download and answers.

These tests use isolated SQL/Chroma and local embeddings. Language generation is
replaced by an explicitly synthetic provider, never an external API call.
"""

import json
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from uuid import UUID
from zipfile import ZIP_DEFLATED, ZipFile

import pytest
from sqlalchemy import func, select

from app.api.rag_dependencies import get_llm_provider
from app.models.document import Document
from app.rag.llms.base import LLMProvider
from app.repositories.document_chunk_repository import DocumentChunkRepository

WORD_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
PARAGRAPHS = (
    "Artificial intelligence and machine learning use data and algorithms.",
    # The isolated BoW model knows "data"; keep a nonzero local test vector
    # while retaining real Vietnamese text in this separate source segment.
    "Trí tuệ nhân tạo sử dụng dữ liệu (data) để hỗ trợ học tập và trao đổi kiến thức.",
)


@pytest.fixture
def settings(settings, tmp_path):
    return settings.model_copy(update={
        "research_storage_path": tmp_path / "research",
        "word_documents_enabled": True,
        "document_processing_enabled": False,
    })


def make_word_bytes() -> bytes:
    """Create real OOXML paragraphs with English and Vietnamese source text."""
    content = BytesIO()
    with ZipFile(content, "w", ZIP_DEFLATED) as archive:
        archive.writestr("[Content_Types].xml", (
            '<?xml version="1.0" encoding="UTF-8"?>'
            '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
            '<Default Extension="xml" ContentType="application/xml"/>'
            '<Override PartName="/word/document.xml" '
            'ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
            '</Types>'
        ))
        archive.writestr("_rels/.rels", (
            '<?xml version="1.0" encoding="UTF-8"?>'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" '
            'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" '
            'Target="word/document.xml"/>'
            '</Relationships>'
        ))
        archive.writestr("word/document.xml", (
            '<?xml version="1.0" encoding="UTF-8"?>'
            '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
            '<w:body>'
            + "".join(f"<w:p><w:r><w:t>{text}</w:t></w:r></w:p>" for text in PARAGRAPHS)
            + '<w:sectPr/></w:body></w:document>'
        ))
    return content.getvalue()


@pytest.fixture
def native_word_bytes() -> bytes:
    return make_word_bytes()


def upload_word(client, headers, content: bytes, *, name: str = "Giáo trình.docx"):
    return client.post(
        "/api/v1/documents", headers=headers["student"],
        data={"visibility": "PRIVATE"}, files={"file": (name, content, WORD_MIME)},
    )


def retained_files(directory: Path) -> list[Path]:
    return [
        path for path in directory.rglob("*")
        if path.is_file()
        and not any(part in {".processing-locks", ".usage"} for part in path.parts)
    ]


def test_native_docx_is_stored_indexed_and_downloaded_without_a_pdf(
    client, headers, rag_resources, native_word_bytes, db, settings, monkeypatch,
) -> None:
    from app.services.document_converter import WordDocumentConverter

    def forbidden_conversion(*args, **kwargs):
        pytest.fail("Direct Word uploads must never invoke PDF conversion")

    monkeypatch.setattr(WordDocumentConverter, "convert_to_pdf", forbidden_conversion)
    response = upload_word(client, headers, native_word_bytes)
    assert response.status_code == 201, response.text
    metadata = response.json()
    assert metadata["file_name"] == "Giáo trình.docx"
    assert metadata["mime_type"] == WORD_MIME
    assert metadata["file_size"] == len(native_word_bytes)
    assert metadata["processing_status"] == "READY"
    assert "file_path" not in metadata

    identifier = UUID(metadata["id"])
    record = db.get(Document, identifier)
    assert record is not None
    original = Path(record.file_path)
    assert original.suffix == ".docx"
    assert original.read_bytes() == native_word_bytes
    assert retained_files(settings.upload_directory) == [original]
    chunks = DocumentChunkRepository(db).list_for_document(identifier)
    assert [chunk.page_number for chunk in chunks] == [1, 2]
    assert [chunk.chunk_index for chunk in chunks] == [0, 1]
    assert [chunk.text for chunk in chunks] == list(PARAGRAPHS)
    retrieved = rag_resources[1].search(
        rag_resources[0].embed_query("Artificial intelligence"), 5, [metadata["id"]],
    )
    assert retrieved and all(chunk.document_name == "Giáo trình.docx" for chunk in retrieved)

    endpoint = f"/api/v1/documents/{identifier}/file"
    assert client.get(endpoint).status_code == 401
    assert client.get(endpoint, headers=headers["other"]).status_code == 403
    original_response = client.get(endpoint, headers=headers["student"])
    assert original_response.status_code == 200
    assert original_response.content == native_word_bytes
    assert original_response.headers["content-type"] == WORD_MIME
    assert ".docx" in original_response.headers["content-disposition"]
    assert original_response.headers["x-content-type-options"] == "nosniff"
    assert original_response.headers["cache-control"] == "no-store"


def test_word_text_preview_repeats_original_file_authorization(
    client, headers, rag_resources, native_word_bytes,
) -> None:
    uploaded = upload_word(client, headers, native_word_bytes)
    assert uploaded.status_code == 201, uploaded.text
    endpoint = f"/api/v1/documents/{uploaded.json()['id']}/content"
    assert client.get(endpoint).status_code == 401
    assert client.get(endpoint, headers=headers["other"]).status_code == 403
    result = client.get(endpoint, headers=headers["student"])
    assert result.status_code == 200, result.text
    payload = result.json()
    assert payload.pop("content_sha256") == sha256(native_word_bytes).hexdigest()
    structure = payload.pop("structure")
    assert structure["source_sha256"] == sha256(native_word_bytes).hexdigest()
    assert structure["document_id"] == uploaded.json()["id"]
    assert structure["location_type"] == "SEGMENT"
    assert all(segment["page_number"] is None for segment in structure["segments"])
    assert payload == {
        "document_id": uploaded.json()["id"],
        "document_name": "Giáo trình.docx",
        "location_type": "SEGMENT",
        "fidelity": "EXTRACTED_TEXT",
        "physical_page_numbers_available": False,
        "segments": [
            {"segment_number": index, "text": text}
            for index, text in enumerate(PARAGRAPHS, 1)
        ],
    }
    assert result.headers["cache-control"] == "no-store"
    assert "file_path" not in result.text
    for text in PARAGRAPHS:
        assert text in json.dumps(result.json(), ensure_ascii=False)


def test_word_content_endpoint_keeps_pdf_viewer_responsibility_separate(
    client, headers, rag_resources, pdf_bytes,
) -> None:
    from tests.business.test_documents import upload

    uploaded = upload(client, headers, pdf_bytes)
    assert uploaded.status_code == 201, uploaded.text
    endpoint = f"/api/v1/documents/{uploaded.json()['id']}/content"
    response = client.get(endpoint, headers=headers["student"])
    assert response.status_code == 400, response.text
    assert "Word" in response.json()["detail"]


def test_unreadable_original_word_returns_safe_content_error(
    client, headers, rag_resources, native_word_bytes, db,
) -> None:
    uploaded = upload_word(client, headers, native_word_bytes)
    assert uploaded.status_code == 201, uploaded.text
    document = db.get(Document, UUID(uploaded.json()["id"]))
    Path(document.file_path).write_bytes(b"Damaged fixture after successful indexing")
    response = client.get(f"/api/v1/documents/{document.id}/content", headers=headers["student"])
    assert response.status_code == 409, response.text
    assert "gốc" in response.json()["detail"]
    assert document.file_path not in response.text
    assert "Traceback" not in response.text


def test_docx_does_not_need_office_executable(
    client, headers, rag_resources, native_word_bytes, settings,
) -> None:
    client.app.state.settings = settings.model_copy(update={
        "libreoffice_binary": "/missing-direct-word-test-soffice",
    })
    response = upload_word(client, headers, native_word_bytes)
    assert response.status_code == 201, response.text
    assert response.json()["file_name"].endswith(".docx")
    assert response.json()["processing_status"] == "READY"


def test_word_research_selection_rejects_segment_numbers_as_physical_pdf_pages(
    client, headers, rag_resources, native_word_bytes, settings,
) -> None:
    uploaded = upload_word(client, headers, native_word_bytes)
    assert uploaded.status_code == 201, uploaded.text
    identifier = uploaded.json()["id"]
    documents = client.get("/api/v1/research/documents", headers=headers["admin"])
    assert documents.status_code == 200, documents.text
    assert all(document["id"] != identifier for document in documents.json())
    created = client.post("/api/v1/research/datasets", headers=headers["admin"], json={
        "name": "Do not treat Word segments as PDF pages", "document_ids": [identifier],
    })
    assert created.status_code == 400, created.text
    detail = created.json()["detail"]
    assert "PDF" in detail and "Word" in detail
    assert client.get("/api/v1/research/datasets", headers=headers["admin"]).json() == []


@pytest.mark.parametrize("question", [
    "What does artificial intelligence use?",
    "Tóm tắt nội dung chính của tài liệu.",
])
def test_direct_word_questions_and_whole_document_summaries_keep_original_sources(
    client, headers, rag_resources, native_word_bytes, question,
) -> None:
    class SyntheticWordProvider(LLMProvider):
        def __init__(self) -> None:
            self.contexts: list[dict] = []

        def generate(self, system_prompt: str, user_prompt: str) -> str:
            context = json.loads(user_prompt)
            self.contexts.append(context)
            source = context["CONTEXT"][0]
            return f"Artificial intelligence uses data and algorithms. [Source](source:{source['chunk_id']})"

    uploaded = upload_word(client, headers, native_word_bytes)
    assert uploaded.status_code == 201, uploaded.text
    identifier = uploaded.json()["id"]
    conversation = client.post("/api/v1/conversations", headers=headers["student"], json={
        "scope": "PRIVATE_DOCUMENT", "document_id": identifier,
    })
    assert conversation.status_code == 201, conversation.text
    provider = SyntheticWordProvider()
    client.app.dependency_overrides[get_llm_provider] = lambda: provider
    response = client.post(
        f"/api/v1/conversations/{conversation.json()['id']}/messages",
        headers=headers["student"], json={"content": question, "answer_language": "en"},
    )
    assert response.status_code == 201, response.text
    message = response.json()["assistant_message"]
    assert message["evidence_status"] == "CITED"
    assert message["sources"]
    assert all(source["document_name"] == "Giáo trình.docx" for source in message["sources"])
    assert all(source["location_type"] == "SEGMENT" for source in message["sources"])
    assert provider.contexts
    assert all(
        chunk["document_name"] == "Giáo trình.docx"
        for context in provider.contexts for chunk in context["CONTEXT"]
    )
    if "Tóm tắt" in question:
        assert "pages containing text" not in message["content"]
        assert "segment" in message["content"].lower() or "section" in message["content"].lower()


def test_malformed_word_cannot_leave_a_record_or_retained_source(
    client, headers, settings, db,
) -> None:
    response = upload_word(client, headers, b"Not a Word document")
    assert response.status_code == 400, response.text
    assert db.scalar(select(func.count()).select_from(Document)) == 0
    assert retained_files(settings.upload_directory) == []
