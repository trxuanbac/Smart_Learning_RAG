"""Admin metadata, SQL filtering and owner summaries without RAG providers."""

from datetime import datetime, timezone
import re
from uuid import UUID, uuid4

import pytest
from sqlalchemy import event

from app.api.rag_dependencies import get_embedding_provider, get_vector_store
from app.core.enums import DocumentProcessingStatus, DocumentVisibility
from app.models.document import Document


def add_document(
    db, owner, *, name="shared.pdf", visibility="PUBLIC", status="READY",
    size=100, created="2026-10-26T17:00:00+00:00", subject_id=None,
) -> Document:
    identifier = uuid4()
    document = Document(
        id=identifier, uploader_id=owner.id, subject_id=subject_id,
        file_name=name, stored_file_name=f"{identifier}.pdf",
        file_path=f"/unused/{identifier}.pdf", mime_type={
            "pdf": "application/pdf", "doc": "application/msword",
            "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        }[name.rsplit(".", 1)[-1].lower()],
        file_size=size, visibility=DocumentVisibility(visibility),
        processing_status=DocumentProcessingStatus(status),
        created_at=datetime.fromisoformat(created),
    )
    db.add(document)
    db.commit()
    return document


@pytest.fixture
def no_rag_providers(client):
    def forbidden_provider():
        pytest.fail("Metadata requests must not construct model/vector providers")

    client.app.dependency_overrides[get_embedding_provider] = forbidden_provider
    client.app.dependency_overrides[get_vector_store] = forbidden_provider


def test_shared_list_filters_sql_and_count_before_pagination(
    client, headers, accounts, db, subject, no_rag_providers,
) -> None:
    first = add_document(db, accounts["lecturer"], name="Same.PDF")
    second = add_document(
        db, accounts["lecturer"], name="Same.PDF", visibility="SUBJECT",
        subject_id=UUID(subject["id"]),
    )
    add_document(db, accounts["lecturer"], name="Same.PDF", visibility="PRIVATE")
    add_document(db, accounts["student"], name="Same.docx")
    add_document(db, accounts["lecturer"], name="Same.doc", status="FAILED")
    add_document(db, accounts["lecturer"], name="Same.pdf", created="2026-10-27T17:00:00+00:00")
    params = {
        "shared_only": "true", "q": "same", "uploader_id": str(accounts["lecturer"].id),
        "processing_status": "READY", "file_type": "PDF", "date_from": "2026-10-27",
        "date_to": "2026-10-27", "limit": 1,
    }
    response = client.get("/api/v1/documents", params=params, headers=headers["admin"])
    assert response.status_code == 200
    assert isinstance(response.json(), list)
    assert response.headers["X-Total-Count"] == "2"
    expected_ids = sorted([str(first.id), str(second.id)])
    assert [item["id"] for item in response.json()] == expected_ids[:1]
    page_two = client.get(
        "/api/v1/documents", params={**params, "offset": 1}, headers=headers["admin"],
    )
    assert page_two.headers["X-Total-Count"] == "2"
    assert [item["id"] for item in page_two.json()] == expected_ids[1:]


def test_calendar_date_boundaries_include_entire_vietnam_day(
    client, headers, accounts, db,
) -> None:
    add_document(db, accounts["admin"], created="2026-10-26T16:59:59+00:00")
    start = add_document(db, accounts["admin"], created="2026-10-26T17:00:00+00:00")
    end = add_document(db, accounts["admin"], created="2026-10-27T16:59:59+00:00")
    add_document(db, accounts["admin"], created="2026-10-27T17:00:00+00:00")
    response = client.get(
        "/api/v1/documents", params={"date_from": "2026-10-27", "date_to": "2026-10-27"},
        headers=headers["admin"],
    )
    assert response.status_code == 200
    assert response.headers["X-Total-Count"] == "2"
    assert [item["id"] for item in response.json()] == [str(end.id), str(start.id)]


@pytest.mark.parametrize("params", [
    {"shared_only": "true", "visibility": "PRIVATE"},
    {"date_from": "2026-10-28", "date_to": "2026-10-27"},
    {"file_type": "TXT"}, {"date_to": "2026-02-30"},
])
def test_invalid_document_filters_are_rejected(client, headers, params) -> None:
    response = client.get("/api/v1/documents", params=params, headers=headers["admin"])
    assert response.status_code == 422


@pytest.mark.parametrize("file_type", ["DOC", "DOCX"])
def test_word_type_filter_does_not_mix_doc_and_docx(
    client, headers, accounts, db, file_type,
) -> None:
    doc = add_document(db, accounts["admin"], name="lecture.DOC")
    docx = add_document(db, accounts["admin"], name="lecture.DOCX")
    response = client.get(
        "/api/v1/documents", params={"file_type": file_type}, headers=headers["admin"],
    )
    assert response.headers["X-Total-Count"] == "1"
    assert [item["id"] for item in response.json()] == [str(doc.id if file_type == "DOC" else docx.id)]


def test_admin_uploader_enrichment_is_batched_and_never_persisted(
    client, headers, accounts, db, no_rag_providers,
) -> None:
    documents = [add_document(db, accounts[role]) for role in ("student", "lecturer", "student")]
    statements = []

    def capture(connection, cursor, statement, parameters, context, executemany):
        statements.append(statement.lower())

    event.listen(db.get_bind(), "before_cursor_execute", capture)
    try:
        response = client.get("/api/v1/documents", headers=headers["admin"])
    finally:
        event.remove(db.get_bind(), "before_cursor_execute", capture)
    assert response.status_code == 200
    by_id = {item["id"]: item for item in response.json()}
    for document in documents:
        owner = accounts["student" if document.uploader_id == accounts["student"].id else "lecturer"]
        assert by_id[str(document.id)]["uploader"] == {
            "id": str(owner.id), "full_name": owner.full_name, "email": owner.email,
            "role": owner.role.value, "is_active": True,
        }
        assert "uploader" not in document.__dict__
    # Authentication may issue one user lookup; all document owners use one IN query.
    # PostgreSQL test runs qualify tables with a per-test schema ("from test_<id>.users").
    users_in = re.compile(r"from (?:\w+\.)?users\b.* in \(", re.DOTALL)
    assert len([sql for sql in statements if users_in.search(sql)]) == 1
    detail = client.get(f"/api/v1/documents/{documents[0].id}", headers=headers["admin"])
    assert detail.json()["uploader"]["email"] == accounts["student"].email


@pytest.mark.parametrize("role", ["student", "lecturer"])
def test_non_admin_uploader_identity_is_not_exposed_and_private_acl_survives(
    client, headers, accounts, db, role,
) -> None:
    shared = add_document(db, accounts["other"])
    private = add_document(db, accounts["other"], visibility="PRIVATE")
    own = add_document(db, accounts[role], visibility="PRIVATE")
    response = client.get("/api/v1/documents", headers=headers[role])
    assert response.headers["X-Total-Count"] == "2"
    assert {item["id"] for item in response.json()} == {str(shared.id), str(own.id)}
    assert all(item.get("uploader") is None for item in response.json())
    detail = client.get(f"/api/v1/documents/{shared.id}", headers=headers[role])
    assert detail.json().get("uploader") is None
    assert client.get(f"/api/v1/documents/{private.id}", headers=headers[role]).status_code == 403
    assert client.get(
        "/api/v1/documents", params={"shared_only": "true"}, headers=headers[role],
    ).headers["X-Total-Count"] == "1"


def test_private_owner_aggregates_all_statuses_inactive_accounts_and_original_sizes(
    client, headers, accounts, db, no_rag_providers,
) -> None:
    owner = accounts["other"]
    owner.is_active = False
    owner.full_name = "Duplicate Owner"
    accounts["student"].full_name = "Duplicate Owner"
    db.commit()
    for status, size in [("UPLOADED", 10), ("PROCESSING", 20), ("READY", 30), ("FAILED", 40)]:
        add_document(db, owner, visibility="PRIVATE", status=status, size=size)
    add_document(db, owner, visibility="PUBLIC", size=999)
    add_document(db, accounts["student"], visibility="PRIVATE", size=7)
    response = client.get(
        "/api/v1/documents/private-owners", params={"q": "duplicate", "limit": 1},
        headers=headers["admin"],
    )
    assert response.status_code == 200
    assert response.headers["X-Total-Count"] == "2"
    assert len(response.json()) == 1
    second = client.get(
        "/api/v1/documents/private-owners", params={"q": "duplicate", "offset": 1, "limit": 1},
        headers=headers["admin"],
    )
    assert response.json()[0]["uploader_id"] != second.json()[0]["uploader_id"]
    detail = client.get(f"/api/v1/documents/private-owners/{owner.id}", headers=headers["admin"])
    assert detail.status_code == 200
    assert detail.json() == {
        "uploader_id": str(owner.id), "full_name": "Duplicate Owner", "email": owner.email,
        "role": "STUDENT", "is_active": False, "document_count": 4, "storage_bytes": 100,
    }
    searched = client.get(
        "/api/v1/documents/private-owners", params={"q": "OTHER@EXAMPLE"}, headers=headers["admin"],
    )
    assert searched.headers["X-Total-Count"] == "1"
    assert searched.json() == [detail.json()]


def test_owner_summary_returns_zero_for_existing_user_and_404_for_missing(
    client, headers, accounts, no_rag_providers,
) -> None:
    response = client.get(
        f"/api/v1/documents/private-owners/{accounts['lecturer'].id}", headers=headers["admin"],
    )
    assert response.status_code == 200
    assert response.json()["document_count"] == 0
    assert response.json()["storage_bytes"] == 0
    assert client.get(
        f"/api/v1/documents/private-owners/{uuid4()}", headers=headers["admin"],
    ).status_code == 404
    empty = client.get("/api/v1/documents/private-owners", headers=headers["admin"])
    assert empty.json() == []
    assert empty.headers["X-Total-Count"] == "0"


@pytest.mark.parametrize("role", ["student", "lecturer"])
def test_private_owner_routes_require_admin(client, headers, accounts, role) -> None:
    for path in ("private-owners", f"private-owners/{accounts['admin'].id}"):
        assert client.get(f"/api/v1/documents/{path}", headers=headers[role]).status_code == 403


def test_users_search_is_paginated_literal_case_insensitive_and_counted(
    client, headers, accounts, db,
) -> None:
    accounts["student"].full_name = "Same searchable name"
    accounts["other"].full_name = "Same searchable name"
    accounts["student"].created_at = datetime(2026, 1, 1, tzinfo=timezone.utc)
    accounts["other"].created_at = datetime(2026, 1, 1, tzinfo=timezone.utc)
    db.commit()
    response = client.get(
        "/api/v1/users", params={"q": "SEARCHABLE", "limit": 1}, headers=headers["admin"],
    )
    assert response.status_code == 200
    assert isinstance(response.json(), list)
    assert response.headers["X-Total-Count"] == "2"
    expected = sorted([str(accounts["student"].id), str(accounts["other"].id)])
    assert [item["id"] for item in response.json()] == expected[:1]
    second = client.get(
        "/api/v1/users", params={"q": "searchable", "offset": 1, "limit": 1}, headers=headers["admin"],
    )
    assert [item["id"] for item in second.json()] == expected[1:]
    assert second.headers["X-Total-Count"] == "2"
    email = client.get("/api/v1/users", params={"q": "LECTURER@EXAMPLE"}, headers=headers["admin"])
    assert email.headers["X-Total-Count"] == "1"
    assert email.json()[0]["id"] == str(accounts["lecturer"].id)
    literal = client.get("/api/v1/users", params={"q": "%"}, headers=headers["admin"])
    assert literal.json() == []
    assert literal.headers["X-Total-Count"] == "0"


def test_admin_upload_and_retry_include_uploader_without_initializing_rag(
    client, headers, accounts, db, settings, no_rag_providers,
) -> None:
    client.app.state.settings = settings.model_copy(update={"document_processing_enabled": True})
    response = client.post(
        "/api/v1/documents", headers=headers["admin"], data={"visibility": "PRIVATE"},
        files={"file": ("new.pdf", b"%PDF-1.7\nqueued", "application/pdf")},
    )
    assert response.status_code == 201
    assert response.json()["uploader"]["email"] == accounts["admin"].email
    document = db.get(Document, UUID(response.json()["id"]))
    document.processing_status = DocumentProcessingStatus.FAILED
    db.commit()
    retried = client.post(f"/api/v1/documents/{document.id}/retry", headers=headers["admin"])
    assert retried.status_code == 200
    assert retried.json()["processing_status"] == "UPLOADED"
    assert retried.json()["uploader"]["id"] == str(accounts["admin"].id)


@pytest.mark.parametrize("key", ["date_from", "date_to"])
def test_minimum_calendar_date_is_rejected_without_server_error(client, headers, key) -> None:
    response = client.get(
        "/api/v1/documents", params={key: "0001-01-01"}, headers=headers["admin"],
    )
    assert response.status_code == 422


def test_maximum_calendar_day_retains_safe_exclusive_boundary(client, headers) -> None:
    response = client.get(
        "/api/v1/documents", params={"date_from": "9999-12-31", "date_to": "9999-12-31"},
        headers=headers["admin"],
    )
    assert response.status_code == 200
    assert response.json() == []
    assert response.headers["X-Total-Count"] == "0"


def test_status_counts_cover_shared_documents_only_and_require_admin(
    client, headers, accounts, db, subject, no_rag_providers,
) -> None:
    add_document(db, accounts["lecturer"], name="ready.pdf")
    add_document(
        db, accounts["lecturer"], name="subject.pdf", visibility="SUBJECT",
        status="PROCESSING", subject_id=UUID(subject["id"]),
    )
    add_document(db, accounts["lecturer"], name="queued.docx", status="UPLOADED")
    add_document(db, accounts["student"], name="broken.pdf", status="FAILED")
    add_document(db, accounts["student"], name="mine.pdf", visibility="PRIVATE", status="FAILED")

    response = client.get("/api/v1/documents/status-counts", headers=headers["admin"])
    assert response.status_code == 200
    assert response.json() == {
        "total": 4, "uploaded": 1, "processing": 1, "ready": 1, "failed": 1,
    }
    for role in ("lecturer", "student"):
        denied = client.get("/api/v1/documents/status-counts", headers=headers[role])
        assert denied.status_code == 403


def test_status_counts_mine_cover_only_the_callers_uploads(
    client, headers, accounts, db, subject, no_rag_providers,
) -> None:
    add_document(db, accounts["lecturer"], name="ready.pdf")
    add_document(
        db, accounts["lecturer"], name="subject.pdf", visibility="SUBJECT",
        status="PROCESSING", subject_id=UUID(subject["id"]),
    )
    add_document(db, accounts["lecturer"], name="notes.pdf", visibility="PRIVATE", status="FAILED")
    add_document(db, accounts["student"], name="other.pdf", status="UPLOADED")

    lecturer = client.get("/api/v1/documents/status-counts?mine=true", headers=headers["lecturer"])
    assert lecturer.status_code == 200
    assert lecturer.json() == {
        "total": 3, "uploaded": 0, "processing": 1, "ready": 1, "failed": 1,
    }
    student = client.get("/api/v1/documents/status-counts?mine=true", headers=headers["student"])
    assert student.json() == {
        "total": 1, "uploaded": 1, "processing": 0, "ready": 0, "failed": 0,
    }
