"""Allowance guards run after permissions and before expensive work."""

from uuid import uuid4
from app.core.enums import DocumentProcessingStatus, DocumentVisibility
from app.core.exceptions import LLMError
from app.models.document import Document
from app.rag.schemas import RAGAnswer


def setup_chat(client, db, settings, accounts, headers):
    from app.api.rag_dependencies import get_rag_service

    document = Document(
        uploader_id=accounts["student"].id,
        file_name="fixture.pdf",
        stored_file_name=f"{uuid4()}.pdf",
        file_path=str(settings.upload_directory / "fixture.pdf"),
        mime_type="application/pdf",
        file_size=100,
        visibility=DocumentVisibility.PRIVATE,
        processing_status=DocumentProcessingStatus.READY,
    )
    db.add(document)
    db.commit()
    response = client.post(
        "/api/v1/conversations",
        headers=headers["student"],
        json={
            "title": "Quota fixture",
            "scope": "PRIVATE_DOCUMENT",
            "document_id": str(document.id),
        },
    )
    assert response.status_code == 201
    settings = settings.model_copy(
        update={"usage_limits_enabled": True, "usage_daily_chat_limit": 1}
    )
    client.app.state.settings = settings

    class FakeRAG:
        supports_streaming = False
        calls = 0
        failed = False

        def ask(self, **kwargs):
            self.calls += 1
            if self.failed:
                raise LLMError("Language generation failed; please try again later")
            return RAGAnswer(answer="Fixture only.", sources=[])

    rag = FakeRAG()
    client.app.dependency_overrides[get_rag_service] = lambda: rag
    return response.json()["id"], rag


def test_chat_allowance_429_prevents_second_provider_call(client, db, settings, accounts, headers):
    identifier, rag = setup_chat(client, db, settings, accounts, headers)
    path = f"/api/v1/conversations/{identifier}/messages"
    assert (
        client.post(path, headers=headers["student"], json={"content": "Define AI?"}).status_code
        == 201
    )
    result = client.post(path, headers=headers["student"], json={"content": "Define AI again?"})
    assert result.status_code == 429
    assert int(result.headers["retry-after"]) >= 1
    assert rag.calls == 1
    assert (
        len(
            client.get(f"/api/v1/conversations/{identifier}", headers=headers["student"]).json()[
                "messages"
            ]
        )
        == 2
    )


def test_failed_generation_still_consumes_allowance_but_not_messages(
    client, db, settings, accounts, headers
):
    identifier, rag = setup_chat(client, db, settings, accounts, headers)
    rag.failed = True
    path = f"/api/v1/conversations/{identifier}/messages"
    assert (
        client.post(path, headers=headers["student"], json={"content": "Define AI?"}).status_code
        == 502
    )
    assert (
        client.post(path, headers=headers["student"], json={"content": "Define AI?"}).status_code
        == 429
    )
    assert rag.calls == 1
    assert (
        client.get(f"/api/v1/conversations/{identifier}", headers=headers["student"]).json()[
            "messages"
        ]
        == []
    )


def test_unauthorized_request_does_not_consume_victim_allowance(
    client, db, settings, accounts, headers
):
    identifier, rag = setup_chat(client, db, settings, accounts, headers)
    path = f"/api/v1/conversations/{identifier}/messages"
    assert (
        client.post(path, headers=headers["other"], json={"content": "Private?"}).status_code == 403
    )
    assert (
        client.post(path, headers=headers["student"], json={"content": "Define AI?"}).status_code
        == 201
    )
    assert rag.calls == 1
    assert not (settings.upload_directory / ".usage" / f"{accounts['other'].id}.json").exists()


def test_usage_snapshot_and_operational_metrics_require_correct_authorization(
    client, db, settings, accounts, headers
):
    identifier, rag = setup_chat(client, db, settings, accounts, headers)
    assert client.get("/api/v1/auth/usage").status_code == 401
    assert client.get("/api/v1/operations/metrics", headers=headers["student"]).status_code == 403
    own = client.get("/api/v1/auth/usage", headers=headers["student"])
    assert own.status_code == 200 and own.headers["cache-control"] == "no-store"
    assert own.json()["documents"]["used"] == 1
    assert own.json()["storage_bytes"]["used"] == 100
    assert "user_id" not in own.text
    metrics = client.get("/api/v1/operations/metrics", headers=headers["admin"])
    assert metrics.status_code == 200
    assert metrics.json()["completed_requests"] > 0
    assert "authorization" not in metrics.text.lower()


def test_upload_storage_quota_removes_partial_file_without_saving_record(
    client, db, settings, accounts, headers, rag_resources, pdf_bytes
):
    from sqlalchemy import func, select

    existing = Document(
        uploader_id=accounts["student"].id,
        file_name="existing.pdf",
        stored_file_name=f"{uuid4()}.pdf",
        file_path=str(settings.upload_directory / "existing.pdf"),
        mime_type="application/pdf",
        file_size=1048500,
        visibility=DocumentVisibility.PRIVATE,
        processing_status=DocumentProcessingStatus.FAILED,
    )
    db.add(existing)
    db.commit()
    client.app.state.settings = settings.model_copy(
        update={"usage_limits_enabled": True, "usage_max_storage_mb": 1, "usage_max_documents": 2}
    )
    result = client.post(
        "/api/v1/documents",
        headers=headers["student"],
        files={"file": ("fixture.pdf", pdf_bytes, "application/pdf")},
        data={"visibility": "PRIVATE"},
    )
    assert result.status_code == 429
    assert db.scalar(select(func.count(Document.id))) == 1
    assert list(settings.upload_directory.glob("*.pdf")) == []


def test_upload_document_count_checks_failed_records(
    client, db, settings, accounts, headers, rag_resources, pdf_bytes
):
    document = Document(
        uploader_id=accounts["student"].id,
        file_name="existing.pdf",
        stored_file_name=f"{uuid4()}.pdf",
        file_path=str(settings.upload_directory / "existing.pdf"),
        mime_type="application/pdf",
        file_size=100,
        visibility=DocumentVisibility.PRIVATE,
        processing_status=DocumentProcessingStatus.FAILED,
    )
    db.add(document)
    db.commit()
    client.app.state.settings = settings.model_copy(
        update={"usage_limits_enabled": True, "usage_max_documents": 1}
    )
    result = client.post(
        "/api/v1/documents",
        headers=headers["student"],
        files={"file": ("fixture.pdf", pdf_bytes, "application/pdf")},
        data={"visibility": "PRIVATE"},
    )
    assert result.status_code == 429
