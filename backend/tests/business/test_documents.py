"""PDF-to-Chroma API integration with real extraction, chunking and local embedding."""

from pathlib import Path
import uuid
import pytest
from app.models import Document
from app.repositories.document_chunk_repository import DocumentChunkRepository


def upload(
    client, headers, pdf_bytes, role="student", visibility="PRIVATE", subject_id=None
):
    data = {"visibility": visibility}
    if subject_id:
        data["subject_id"] = subject_id
    return client.post(
        "/api/v1/documents",
        headers=headers[role],
        data=data,
        files={"file": ("Giáo trình.pdf", pdf_bytes, "application/pdf")},
    )


def test_private_upload_persists_chunks_and_protects_access(
    client, headers, rag_resources, pdf_bytes, db
) -> None:
    response = upload(client, headers, pdf_bytes)
    assert response.status_code == 201, response.text
    data = response.json()
    assert data["processing_status"] == "READY"
    assert "file_path" not in data
    identifier = data["id"]
    chunks = DocumentChunkRepository(db).list_for_document(uuid.UUID(identifier))
    assert chunks and chunks[0].text
    assert chunks[0].vector_id == chunks[0].chunk_id
    assert (
        client.get(
            f"/api/v1/documents/{identifier}", headers=headers["other"]
        ).status_code
        == 403
    )
    assert (
        client.get(
            f"/api/v1/documents/{identifier}/file", headers=headers["other"]
        ).status_code
        == 403
    )
    assert client.get(
        f"/api/v1/documents/{identifier}/file", headers=headers["student"]
    ).content.startswith(b"%PDF")
    assert client.get("/api/v1/documents", headers=headers["other"]).json() == []
    assert (
        client.get(
            f"/api/v1/documents/{identifier}", headers=headers["admin"]
        ).status_code
        == 200
    )
    results = rag_resources[1].search(
        rag_resources[0].embed_query("Artificial intelligence"), 5, [identifier]
    )
    assert results[0].document_name == "Giáo trình.pdf"


def test_role_visibility_rules_and_filters(
    client, headers, rag_resources, pdf_bytes, subject
) -> None:
    assert upload(client, headers, pdf_bytes, visibility="PUBLIC").status_code == 403
    assert (
        upload(
            client, headers, pdf_bytes, visibility="SUBJECT", subject_id=subject["id"]
        ).status_code
        == 403
    )
    assert (
        upload(
            client, headers, pdf_bytes, role="lecturer", visibility="PUBLIC"
        ).status_code
        == 403
    )
    assert (
        upload(
            client, headers, pdf_bytes, role="lecturer", visibility="SUBJECT"
        ).status_code
        == 400
    )
    assert (
        upload(client, headers, pdf_bytes, subject_id=subject["id"]).status_code == 400
    )
    response = upload(
        client,
        headers,
        pdf_bytes,
        role="lecturer",
        visibility="SUBJECT",
        subject_id=subject["id"],
    )
    assert response.status_code == 201
    assert (
        client.get(
            "/api/v1/documents",
            headers=headers["student"],
            params={"subject_id": subject["id"], "processing_status": "READY"},
        ).json()[0]["id"]
        == response.json()["id"]
    )
    assert (
        client.delete(
            f"/api/v1/documents/{response.json()['id']}", headers=headers["student"]
        ).status_code
        == 403
    )
    assert (
        upload(
            client, headers, pdf_bytes, role="admin", visibility="PUBLIC"
        ).status_code
        == 201
    )


def test_delete_removes_all_artifacts(
    client, headers, rag_resources, pdf_bytes, db
) -> None:
    response = upload(client, headers, pdf_bytes)
    identifier = uuid.UUID(response.json()["id"])
    path = Path(db.get(Document, identifier).file_path)
    assert path.exists()
    assert (
        client.delete(
            f"/api/v1/documents/{identifier}", headers=headers["student"]
        ).status_code
        == 204
    )
    assert not path.exists()
    assert db.get(Document, identifier) is None
    assert DocumentChunkRepository(db).list_for_document(identifier) == []
    assert (
        rag_resources[1].search(
            rag_resources[0].embed_query("Artificial intelligence"),
            5,
            [str(identifier)],
        )
        == []
    )


@pytest.mark.parametrize(
    "name,content", [("bad.txt", b"text"), ("bad.pdf", b"not pdf"), ("empty.pdf", b"")]
)
def test_invalid_uploads_are_rejected(
    client, headers, rag_resources, name, content
) -> None:
    response = client.post(
        "/api/v1/documents",
        headers=headers["student"],
        data={"visibility": "PRIVATE"},
        files={"file": (name, content, "application/pdf")},
    )
    assert response.status_code == 400


def test_indexing_failure_is_failed_without_chunks(
    client, headers, rag_resources, db
) -> None:
    response = upload(client, headers, b"%PDF-1.7\nbroken")
    assert response.status_code == 201
    assert response.json()["processing_status"] == "FAILED"
    assert (
        DocumentChunkRepository(db).list_for_document(uuid.UUID(response.json()["id"]))
        == []
    )


def test_vector_write_failure_compensates_partial_index(
    client, headers, rag_resources, pdf_bytes, db, monkeypatch
) -> None:
    from app.core.exceptions import VectorStoreError

    store = rag_resources[1]
    original = store.add_chunks

    def partial_write(chunks, embeddings):
        original(chunks, embeddings)
        raise VectorStoreError("Simulated failure after vector write")

    monkeypatch.setattr(store, "add_chunks", partial_write)
    response = upload(client, headers, pdf_bytes)
    assert response.status_code == 201
    assert response.json()["processing_status"] == "FAILED"
    identifier = response.json()["id"]
    assert DocumentChunkRepository(db).list_for_document(uuid.UUID(identifier)) == []
    assert (
        store.search(
            rag_resources[0].embed_query("Artificial intelligence"), 5, [identifier]
        )
        == []
    )


def test_vector_delete_failure_preserves_file_and_sql(
    client, headers, rag_resources, pdf_bytes, db, monkeypatch
) -> None:
    from app.core.exceptions import VectorStoreError

    document = upload(client, headers, pdf_bytes).json()
    identifier = uuid.UUID(document["id"])
    path = Path(db.get(Document, identifier).file_path)

    def fail_delete(document_id):
        raise VectorStoreError("Simulated storage outage")

    monkeypatch.setattr(rag_resources[1], "delete_document", fail_delete)
    assert (
        client.delete(
            f"/api/v1/documents/{identifier}", headers=headers["student"]
        ).status_code
        == 500
    )
    assert path.exists()
    assert db.get(Document, identifier).processing_status.value == "FAILED"
    assert db.get(Document, identifier).processing_error
    assert DocumentChunkRepository(db).list_for_document(identifier)


def test_database_delete_failure_restores_file_and_marks_failed(
    client, headers, rag_resources, pdf_bytes, db, monkeypatch
) -> None:
    from app.repositories.document_repository import DocumentRepository
    from app.core.exceptions import ApplicationError

    document = upload(client, headers, pdf_bytes).json()
    identifier = uuid.UUID(document["id"])
    path = Path(db.get(Document, identifier).file_path)

    def fail_delete(self, record):
        raise ApplicationError("Simulated SQL deletion failure")

    monkeypatch.setattr(DocumentRepository, "delete", fail_delete)
    assert (
        client.delete(
            f"/api/v1/documents/{identifier}", headers=headers["student"]
        ).status_code
        == 500
    )
    assert path.exists()
    assert db.get(Document, identifier).processing_status.value == "FAILED"


@pytest.mark.parametrize('name', ['../../escape.pdf', r'C:\\temp\\escape.pdf'])
def test_unsafe_names_are_reduced_to_display_basename_and_unique_storage(
    client, headers, rag_resources, pdf_bytes, db, settings, name
) -> None:
    records = []
    for index in range(2):
        response = client.post('/api/v1/documents', headers=headers['student'],
            data={'visibility': 'PRIVATE'}, files={'file': (name, pdf_bytes + f'\n% distinct upload {index}'.encode(), 'application/pdf')})
        assert response.status_code == 201
        assert response.json()['file_name'] == 'escape.pdf'
        records.append(db.get(Document, uuid.UUID(response.json()['id'])))
    assert records[0].stored_file_name != records[1].stored_file_name
    assert all(Path(item.file_path).parent == settings.upload_directory for item in records)
    assert all(uuid.UUID(Path(item.file_path).stem) for item in records)


def test_oversized_and_wrong_mime_uploads_leave_no_artifacts(
    client, headers, rag_resources, pdf_bytes, settings, db
) -> None:
    from sqlalchemy import select
    payload = b'%PDF-' + b'x' * (settings.max_upload_size_mb * 1024 * 1024)
    for content, mime in ((pdf_bytes, 'text/plain'), (payload, 'application/pdf')):
        response = client.post('/api/v1/documents', headers=headers['student'],
            data={'visibility': 'PRIVATE'}, files={'file': ('file.pdf', content, mime)})
        assert response.status_code == 400
    assert list(db.scalars(select(Document))) == []
    assert list(settings.upload_directory.glob('*.pdf')) == []


def test_deleting_cited_document_cascades_sources_and_direct_history(
    client, headers, rag_resources, pdf_bytes, db, subject
) -> None:
    from unittest.mock import create_autospec
    from sqlalchemy import select
    from app.api.rag_dependencies import get_llm_provider
    from app.rag.llms.base import LLMProvider
    from app.models import Conversation, Message, MessageSource
    llm = create_autospec(LLMProvider, instance=True)
    llm.generate.return_value = 'From context'
    client.app.dependency_overrides[get_llm_provider] = lambda: llm
    document = upload(client, headers, pdf_bytes, role='lecturer', visibility='SUBJECT', subject_id=subject['id']).json()
    conversations = {}
    for scope in ('DOCUMENT', 'SUBJECT'):
        payload = {'scope': scope, **({'document_id': document['id']} if scope == 'DOCUMENT' else {'subject_id': subject['id']})}
        conversation = client.post('/api/v1/conversations', headers=headers['student'], json=payload).json()
        conversations[scope] = uuid.UUID(conversation['id'])
        assert client.post(f"/api/v1/conversations/{conversation['id']}/messages", headers=headers['student'],
            json={'content': 'Artificial intelligence?'}).status_code == 201
    assert len(list(db.scalars(select(MessageSource)))) == 2
    assert client.delete(f"/api/v1/documents/{document['id']}", headers=headers['lecturer']).status_code == 204
    assert list(db.scalars(select(MessageSource))) == []
    assert list(db.scalars(select(Conversation.id))) == [conversations['SUBJECT']]
    assert len(list(db.scalars(select(Message)))) == 2


def test_control_characters_in_display_name_are_rejected(
    client, headers, rag_resources, pdf_bytes
) -> None:
    # httpx escapes control characters in filenames as percent text. Send raw
    # multipart to exercise the actual server boundary, not the client's sanitizer.
    body = (b'--audit-boundary\r\nContent-Disposition: form-data; name="visibility"\r\n\r\nPRIVATE\r\n'
        b'--audit-boundary\r\nContent-Disposition: form-data; name="file"; filename="bad\x00.pdf"\r\n'
        b'Content-Type: application/pdf\r\n\r\n' + pdf_bytes + b'\r\n--audit-boundary--\r\n')
    response = client.post('/api/v1/documents',
        headers={**headers['student'], 'Content-Type': 'multipart/form-data; boundary=audit-boundary'}, content=body)
    assert response.status_code == 400


def test_patch_document_metadata_preserves_indexed_chunks_and_enforces_roles(
    client, headers, rag_resources, pdf_bytes, db, subject
) -> None:
    from sqlalchemy import select
    from app.models.audit_event import AuditEvent
    from app.repositories.document_chunk_repository import DocumentChunkRepository

    created = upload(client, headers, pdf_bytes, role="lecturer", visibility="PRIVATE").json()
    doc_id = uuid.UUID(created["id"])
    chunks_before = [chunk.chunk_id for chunk in DocumentChunkRepository(db).list_for_document(doc_id)]
    assert chunks_before

    # Student cannot hijack another user's document or elevate their own to PUBLIC
    student_doc = upload(client, headers, pdf_bytes, role="student", visibility="PRIVATE").json()
    assert (
        client.patch(
            f"/api/v1/documents/{student_doc['id']}",
            headers=headers["student"],
            json={"visibility": "PUBLIC", "subject_id": None},
        ).status_code
        == 403
    )
    assert (
        client.patch(
            f"/api/v1/documents/{created['id']}",
            headers=headers["student"],
            json={"visibility": "PRIVATE", "subject_id": None},
        ).status_code
        == 403
    )

    # SUBJECT requires subject_id
    assert (
        client.patch(
            f"/api/v1/documents/{created['id']}",
            headers=headers["admin"],
            json={"visibility": "SUBJECT", "subject_id": None},
        ).status_code
        == 400
    )

    # Admin moves lecturer's PRIVATE document into SUBJECT scope without re-indexing
    patched = client.patch(
        f"/api/v1/documents/{created['id']}",
        headers=headers["admin"],
        json={"visibility": "SUBJECT", "subject_id": subject["id"]},
    )
    assert patched.status_code == 200, patched.text
    body = patched.json()
    assert body["visibility"] == "SUBJECT"
    assert body["subject_id"] == subject["id"]
    chunks_after = [chunk.chunk_id for chunk in DocumentChunkRepository(db).list_for_document(doc_id)]
    assert chunks_after == chunks_before
    events = list(db.scalars(select(AuditEvent).where(AuditEvent.action == "document.update")))
    assert any(event.target_id == str(doc_id) for event in events)


def test_withdrawing_subject_document_revokes_student_access(
    client, headers, pdf_bytes, subject, rag_resources,
) -> None:
    created = upload(client, headers, pdf_bytes, role="lecturer",
                     visibility="SUBJECT", subject_id=subject["id"])
    assert created.status_code == 201
    path = "/api/v1/documents/" + created.json()["id"]
    student = headers["student"]
    assert client.get(path + "/file", headers=student).status_code == 200
    private = {"visibility": "PRIVATE"}
    assert client.patch(path, headers=student, json=private).status_code == 403
    updated = client.patch(path, headers=headers["lecturer"], json=private)
    assert updated.status_code == 200
    assert updated.json()["subject_id"] is None
    for suffix in ("", "/file"):
        assert client.get(path + suffix, headers=student).status_code == 403
    visible = client.get("/api/v1/documents", headers=student)
    assert visible.status_code == 200
    assert all(row["id"] != created.json()["id"] for row in visible.json())
    assert client.get(path + "/file", headers=headers["lecturer"]).status_code == 200
