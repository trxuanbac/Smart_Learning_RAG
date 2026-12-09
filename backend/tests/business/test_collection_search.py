"""Search totals and mutation policies remain within authorized collections."""

from datetime import datetime, timezone
from app.core.enums import ConversationScope, DocumentVisibility, DocumentProcessingStatus
from app.models.conversation import Conversation
from app.models.document import Document


def add_document(db, owner, name, visibility=DocumentVisibility.PRIVATE):
    document = Document(
        uploader_id=owner.id,
        file_name=name,
        stored_file_name=name,
        file_path="unread-test.pdf",
        mime_type="application/pdf",
        file_size=10,
        visibility=visibility,
        processing_status=DocumentProcessingStatus.READY,
    )
    db.add(document)
    db.commit()
    return document


def test_document_search_is_literal_and_counts_authorized_filtered_rows(
    client,
    headers,
    accounts,
    db,
):
    owner = accounts["student"]
    first = add_document(db, owner, "Chapter 100%_complete\\draft.pdf")
    add_document(db, owner, "Chapter 100 percent complete draft.pdf")
    add_document(db, accounts["other"], "Chapter 100%_complete\\secret.pdf")
    add_document(
        db, accounts["lecturer"], "Shared 100%_complete\\notes.pdf", DocumentVisibility.PUBLIC
    )
    response = client.get(
        "/api/v1/documents",
        headers=headers["student"],
        params={
            "q": "100%_complete\\",
            "visibility": "PRIVATE",
            "limit": 1,
        },
    )
    assert response.status_code == 200
    assert response.headers.get("X-Total-Count") == "1"
    assert [item["id"] for item in response.json()] == [str(first.id)]
    beyond = client.get(
        "/api/v1/documents",
        headers=headers["student"],
        params={
            "q": "CHAPTER",
            "visibility": "PRIVATE",
            "limit": 1,
            "offset": 9,
        },
    )
    assert beyond.json() == []
    assert beyond.headers.get("X-Total-Count") == "2"
    hidden = client.get(
        "/api/v1/documents",
        headers=headers["other"],
        params={
            "q": "draft",
            "uploader_id": str(owner.id),
        },
    )
    assert hidden.json() == []
    assert hidden.headers.get("X-Total-Count") == "0"


def test_conversation_search_scope_and_counts_only_owner(client, headers, accounts, db):
    document = add_document(db, accounts["student"], "notes.pdf")
    for owner, title, scope in (
        ("student", "Lesson 100%_complete\\", ConversationScope.DOCUMENT),
        ("student", "Lesson 100 percent", ConversationScope.PRIVATE_DOCUMENT),
        ("other", "Lesson 100%_complete\\ secret", ConversationScope.DOCUMENT),
    ):
        db.add(
            Conversation(
                user_id=accounts[owner].id, title=title, scope=scope, document_id=document.id
            )
        )
    db.commit()
    response = client.get(
        "/api/v1/conversations",
        headers=headers["student"],
        params={
            "q": "100%_complete\\",
            "limit": 1,
        },
    )
    assert response.headers.get("X-Total-Count") == "1"
    assert [item["title"] for item in response.json()] == ["Lesson 100%_complete\\"]
    scoped = client.get(
        "/api/v1/conversations",
        headers=headers["student"],
        params={
            "q": "LESSON",
            "scope": "PRIVATE_DOCUMENT",
            "offset": 10,
        },
    )
    assert scoped.json() == []
    assert scoped.headers.get("X-Total-Count") == "1"
    assert (
        client.get("/api/v1/conversations", headers=headers["admin"]).headers.get("X-Total-Count")
        == "0"
    )


def test_rename_only_owner_trimmed_title_updates_timestamp(client, headers, accounts, db):
    document = add_document(db, accounts["student"], "notes.pdf")
    conversation = Conversation(
        user_id=accounts["student"].id,
        title="Old",
        scope=ConversationScope.DOCUMENT,
        document_id=document.id,
        updated_at=datetime(2000, 1, 1, tzinfo=timezone.utc),
    )
    db.add(conversation)
    db.commit()
    path = f"/api/v1/conversations/{conversation.id}"
    for role in ("other", "admin"):
        assert (
            client.patch(path, headers=headers[role], json={"title": "Stolen"}).status_code == 403
        )
    for payload in (
        {"title": "  "},
        {"title": "x" * 201},
        {"title": "New", "scope": "SUBJECT"},
        {"title": "New", "user_id": str(accounts["other"].id)},
    ):
        assert client.patch(path, headers=headers["student"], json=payload).status_code == 422
    response = client.patch(path, headers=headers["student"], json={"title": "  Ôn tập mới  "})
    assert response.status_code == 200, response.text
    assert response.json()["title"] == "Ôn tập mới"
    assert response.json()["user_id"] == str(accounts["student"].id)
    assert response.json()["document_id"] == str(document.id)
    assert response.json()["updated_at"].startswith("20")
    assert not response.json()["updated_at"].startswith("2000")
