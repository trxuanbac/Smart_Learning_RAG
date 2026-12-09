"""Answer opinions are persisted separately from answer content and research labels."""

from uuid import UUID, uuid4

import pytest
from sqlalchemy import select

from app.core.enums import (
    ConversationScope,
    DocumentProcessingStatus,
    DocumentVisibility,
    MessageRole,
)
from app.models.conversation import Conversation
from app.models.document import Document
from app.models.message import Message


@pytest.fixture
def exchange(db, accounts, subject):
    conversation = Conversation(
        user_id=accounts["student"].id,
        title="A real stored exchange",
        scope=ConversationScope.SUBJECT,
        subject_id=UUID(subject["id"]),
    )
    db.add(conversation)
    db.flush()
    question = Message(conversation_id=conversation.id, role=MessageRole.USER, content="Question")
    answer = Message(
        conversation_id=conversation.id,
        role=MessageRole.ASSISTANT,
        content="The original answer [source](source:chunk-1).",
    )
    db.add_all([question, answer])
    db.commit()
    return conversation, question, answer


def feedback_url(exchange, message=None):
    conversation, _, answer = exchange
    return f"/api/v1/conversations/{conversation.id}/messages/{(message or answer).id}/feedback"


def test_owner_can_save_edit_reload_and_remove_opinion(client, db, headers, exchange):
    conversation, _, answer = exchange
    original_content = answer.content
    url = feedback_url(exchange)
    response = client.put(url, headers=headers["student"], json={"rating": "HELPFUL"})
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    assert response.json()["feedback_rating"] == "HELPFUL"
    assert response.json()["feedback_updated_at"]
    changed = client.put(
        url,
        headers=headers["student"],
        json={"rating": "UNHELPFUL", "reason": "WRONG_SOURCES", "note": "  Nguồn chưa khớp.  "},
    )
    assert changed.status_code == 200
    assert changed.json()["feedback_reason"] == "WRONG_SOURCES"
    assert changed.json()["feedback_note"] == "Nguồn chưa khớp."
    detail = client.get(f"/api/v1/conversations/{conversation.id}", headers=headers["student"])
    assert detail.headers["cache-control"] == "no-store"
    saved = next(
        message for message in detail.json()["messages"] if message["id"] == str(answer.id)
    )
    assert saved["feedback_rating"] == "UNHELPFUL"
    assert saved["feedback_note"] == "Nguồn chưa khớp."
    db.expire_all()
    assert db.get(Message, answer.id).content == original_content
    assert client.delete(url, headers=headers["student"]).status_code == 204
    assert client.delete(url, headers=headers["student"]).status_code == 204
    db.expire_all()
    stored = db.get(Message, answer.id)
    assert stored.content == original_content
    assert stored.feedback_rating is None
    assert stored.feedback_reason is None
    assert stored.feedback_note is None
    assert stored.feedback_updated_at is None


@pytest.mark.parametrize("role", ["other", "admin", "lecturer"])
def test_other_accounts_cannot_read_or_change_opinion(client, headers, exchange, role):
    for method, kwargs in (("put", {"json": {"rating": "HELPFUL"}}), ("delete", {})):
        response = getattr(client, method)(feedback_url(exchange), headers=headers[role], **kwargs)
        assert response.status_code == 403
        assert "original answer" not in response.text


def test_cannot_rate_a_user_message_or_a_message_from_another_conversation(
    client, headers, exchange
):
    _, question, _ = exchange
    assert (
        client.put(
            feedback_url(exchange, question), headers=headers["student"], json={"rating": "HELPFUL"}
        ).status_code
        == 400
    )
    assert (
        client.delete(feedback_url(exchange, question), headers=headers["student"]).status_code
        == 400
    )
    assert (
        client.put(
            feedback_url(exchange).replace(str(exchange[2].id), str(uuid4())),
            headers=headers["student"],
            json={"rating": "HELPFUL"},
        ).status_code
        == 404
    )


@pytest.mark.parametrize(
    "payload",
    [
        {"rating": "TRUE"},
        {"rating": "HELPFUL", "reason": "INCORRECT"},
        {"rating": "HELPFUL", "note": "A helpful explanation"},
        {"rating": "UNHELPFUL", "reason": "UNKNOWN"},
        {"rating": "UNHELPFUL", "note": "x" * 1001},
        {"rating": "UNHELPFUL", "accuracy": 1},
    ],
)
def test_rejects_invalid_opinions_without_storing_them(client, db, headers, exchange, payload):
    assert (
        client.put(feedback_url(exchange), headers=headers["student"], json=payload).status_code
        == 422
    )
    assert db.scalar(select(Message).where(Message.id == exchange[2].id)).feedback_rating is None


def test_feedback_requires_authentication(client, exchange):
    assert client.put(feedback_url(exchange), json={"rating": "HELPFUL"}).status_code == 401


def test_positive_edit_clears_previous_negative_details(client, headers, exchange):
    url = feedback_url(exchange)
    assert (
        client.put(
            url,
            headers=headers["student"],
            json={"rating": "UNHELPFUL", "reason": "OTHER", "note": "Kiểm tra lại."},
        ).status_code
        == 200
    )
    response = client.put(url, headers=headers["student"], json={"rating": "HELPFUL"})
    assert response.status_code == 200
    assert response.json()["feedback_reason"] is None
    assert response.json()["feedback_note"] is None


def test_message_identity_must_belong_to_the_requested_owned_conversation(
    client, db, accounts, headers, exchange
):
    conversation, _, _ = exchange
    another = Conversation(
        user_id=accounts["student"].id,
        title="Another",
        scope=ConversationScope.SUBJECT,
        subject_id=conversation.subject_id,
    )
    db.add(another)
    db.flush()
    answer = Message(
        conversation_id=another.id, role=MessageRole.ASSISTANT, content="A different private answer"
    )
    db.add(answer)
    db.commit()
    response = client.put(
        feedback_url(exchange, answer), headers=headers["student"], json={"rating": "HELPFUL"}
    )
    assert response.status_code == 404
    assert "different private answer" not in response.text
    assert answer.feedback_rating is None


def test_a_negative_opinion_can_be_saved_without_optional_details(client, headers, exchange):
    response = client.put(
        feedback_url(exchange),
        headers=headers["student"],
        json={"rating": "UNHELPFUL", "note": "   "},
    )
    assert response.status_code == 200
    assert response.json()["feedback_rating"] == "UNHELPFUL"
    assert response.json()["feedback_note"] is None


def test_feedback_respects_document_access_revoked_after_the_answer_was_saved(
    client, db, accounts, headers
):
    document = Document(
        uploader_id=accounts["lecturer"].id,
        subject_id=None,
        file_name="Private after sharing.pdf",
        stored_file_name="isolated-fixture.pdf",
        file_path="/tmp/isolated-fixture.pdf",
        mime_type="application/pdf",
        file_size=100,
        visibility=DocumentVisibility.PUBLIC,
        processing_status=DocumentProcessingStatus.READY,
    )
    db.add(document)
    db.flush()
    conversation = Conversation(
        user_id=accounts["student"].id,
        title="An earlier public source",
        scope=ConversationScope.DOCUMENT,
        document_id=document.id,
    )
    db.add(conversation)
    db.flush()
    answer = Message(
        conversation_id=conversation.id,
        role=MessageRole.ASSISTANT,
        content="Content from the now private source.",
        feedback_rating="HELPFUL",
    )
    db.add(answer)
    document.visibility = DocumentVisibility.PRIVATE
    db.commit()
    detail = client.get(f"/api/v1/conversations/{conversation.id}", headers=headers["student"])
    assert detail.status_code == 403
    url = f"/api/v1/conversations/{conversation.id}/messages/{answer.id}/feedback"
    for method, kwargs in (("put", {"json": {"rating": "UNHELPFUL"}}), ("delete", {})):
        response = getattr(client, method)(url, headers=headers["student"], **kwargs)
        assert response.status_code == 403
        assert answer.content not in response.text
        db.expire_all()
        assert db.get(Message, answer.id).feedback_rating == "HELPFUL"
