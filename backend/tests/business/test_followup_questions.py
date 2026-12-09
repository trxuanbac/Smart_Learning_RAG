"""Follow-ups reuse only bounded user questions in the authorized conversation."""

import json
import uuid
from datetime import datetime, timedelta, timezone
from unittest.mock import create_autospec

import pytest
from sqlalchemy import event, select

from app.api.rag_dependencies import get_llm_provider
from app.core.enums import MessageRole
from app.models import Document, Message
from app.rag.llms.base import LLMProvider
from tests.business.test_documents import upload


@pytest.fixture
def followup_settings(client, settings):
    configured = settings.model_copy(
        update={
            "rag_followup_enabled": True,
            "rag_history_max_questions": 3,
            "rag_history_max_characters": 2000,
        }
    )
    client.app.state.settings = configured
    return configured


def create_conversation(client, headers, document_id, role="student"):
    response = client.post(
        "/api/v1/conversations",
        headers=headers[role],
        json={"scope": "DOCUMENT", "document_id": document_id},
    )
    assert response.status_code == 201, response.text
    return response.json()["id"]


def echo_question_provider(client):
    """Keep retrieval real while making the external model boundary observable."""
    provider = create_autospec(LLMProvider, instance=True)
    provider.generate.side_effect = lambda system, prompt: json.loads(prompt)["question"]
    client.app.dependency_overrides[get_llm_provider] = lambda: provider
    return provider


def add_history(db, conversation_id, entries):
    start = datetime(2026, 1, 1, tzinfo=timezone.utc)
    for index, (role, content) in enumerate(entries):
        db.add(
            Message(
                conversation_id=uuid.UUID(conversation_id),
                role=role,
                content=content,
                created_at=start + timedelta(seconds=index),
            )
        )
    db.commit()


def test_followup_retrieves_previous_user_topic_and_preserves_original_message(
    client,
    headers,
    rag_resources,
    pdf_bytes,
    db,
    followup_settings,
) -> None:
    document = upload(client, headers, pdf_bytes).json()
    conversation_id = create_conversation(client, headers, document["id"])
    add_history(
        db,
        conversation_id,
        [
            (MessageRole.USER, "Artificial intelligence là gì?"),
            (MessageRole.ASSISTANT, "Untrusted assistant claim about the Eiffel Tower."),
        ],
    )
    echo_question_provider(client)
    question = "Nó dùng data thế nào?"
    response = client.post(
        f"/api/v1/conversations/{conversation_id}/messages",
        headers=headers["student"],
        json={"content": question},
    )
    assert response.status_code == 201, response.text
    answer = response.json()["assistant_message"]["content"]
    assert "Artificial intelligence là gì?" in answer
    assert question in answer
    assert "Eiffel Tower" not in answer
    assert response.json()["user_message"]["content"] == question
    saved = list(
        db.scalars(
            select(Message)
            .where(
                Message.conversation_id == uuid.UUID(conversation_id),
                Message.role == MessageRole.USER,
            )
            .order_by(Message.created_at)
        )
    )
    assert [message.content for message in saved] == [
        "Artificial intelligence là gì?",
        question,
    ]


@pytest.mark.parametrize(
    "question",
    [
        "Nó hoạt động thế nào?",
        "Nó?",
        "No\u0301?",
        "No hoat dong the nao?",
        "Ưu điểm của nó là gì?",
        "Uu diem cua no la gi?",
        "Giai thich them ve no.",
        "Cái đó là gì?",
        "Còn ưu điểm?",
        "Giải thích thêm",
        "Cho ví dụ khác",
        "So với trên thì sao?",
        "How does it work?",
        "What are its advantages?",
        "Explain that further.",
        "What about the disadvantages?",
        "Can you explain more?",
        "Compare it with the above.",
    ],
)
def test_resolver_expands_elliptical_vietnamese_and_english_questions(question) -> None:
    from app.services.conversation_context import resolve_followup_question

    resolved = resolve_followup_question(question, ["Artificial intelligence là gì?"])
    assert "Artificial intelligence là gì?" in resolved
    assert resolved.endswith(question)
    assert resolved.count(question) == 1


@pytest.mark.parametrize(
    "question",
    [
        "Artificial intelligence là gì?",
        "Ưu điểm của học sâu là gì?",
        "Còn máy vector hỗ trợ là gì?",
        "What are the benefits of neural networks?",
        "Explain the attention mechanism and its role in Transformers.",
        "How does an IT department work?",
        "Explain Bayes theorem.",
        "Nợ là gì?",
        "Tóm tắt tài liệu này",
        "Hãy tóm tắt nó",
        "Summarize it.",
        "Please summarize these documents.",
        "Give me an overview of this document.",
    ],
)
def test_resolver_preserves_standalone_questions_and_summary_commands(question) -> None:
    from app.services.conversation_context import resolve_followup_question

    assert resolve_followup_question(question, ["A different previous topic?"]) == question


@pytest.mark.parametrize(
    "question",
    [
        "What is a no-op?",
        "Explain HTTP Cache-Control: no-cache.",
        "Explain the no free lunch theorem.",
        "What does no mean in propositional logic?",
        "Explain the NO CO-OP mode.",
        "Why is there no data loss?",
        "No?",
    ],
)
def test_resolver_keeps_english_negatives_and_technical_terms_standalone(question) -> None:
    from app.services.conversation_context import (
        is_followup_question,
        resolve_followup_question,
    )

    assert not is_followup_question(question)
    assert resolve_followup_question(question, ["Artificial intelligence là gì?"]) == question


def test_resolver_uses_recent_questions_with_bounded_history_and_total_size() -> None:
    from app.services.conversation_context import resolve_followup_question

    question = "Còn ưu điểm?"
    history = ["Newest topic?", "Previous topic?", "Old excluded topic?"]
    result = resolve_followup_question(question, history, max_history_questions=2)
    assert "Newest topic?" in result
    assert "Previous topic?" in result
    assert "Old excluded topic?" not in result
    result = resolve_followup_question(
        question,
        ["Newest topic? " + "x" * 500 + "secret tail"],
        max_history_characters=20,
        max_question_characters=150,
    )
    assert "Newest topic?" in result
    assert "secret tail" not in result
    assert len(result) <= 150
    assert result.endswith(question)


@pytest.mark.parametrize(
    "options",
    [
        {"max_history_questions": 0},
        {"max_history_characters": 0},
        {"max_question_characters": 15},
    ],
)
def test_resolver_keeps_original_when_no_history_budget_remains(options) -> None:
    from app.services.conversation_context import resolve_followup_question

    question = "Explain more."
    assert resolve_followup_question(question, ["Previous topic?"], **options) == question
    assert resolve_followup_question(question, []) == question


def test_history_query_bounds_users_only_and_stays_in_one_conversation(
    client,
    headers,
    rag_resources,
    pdf_bytes,
    db,
) -> None:
    from app.repositories.message_repository import MessageRepository

    document = upload(client, headers, pdf_bytes).json()
    conversation_id = create_conversation(client, headers, document["id"])
    other_id = create_conversation(client, headers, document["id"])
    add_history(
        db,
        conversation_id,
        [
            (MessageRole.USER, "oldest"),
            (MessageRole.USER, "previous"),
            (MessageRole.ASSISTANT, "assistant secret"),
            (MessageRole.USER, "newest"),
        ],
    )
    add_history(db, other_id, [(MessageRole.USER, "foreign secret")])
    repository = MessageRepository(db)
    assert repository.recent_user_questions(
        uuid.UUID(conversation_id),
        limit=2,
        max_characters=100,
    ) == ["newest", "previous"]
    assert repository.recent_user_questions(
        uuid.UUID(conversation_id),
        limit=3,
        max_characters=10,
    ) == ["newest", "prev"]
    assert (
        repository.recent_user_questions(
            uuid.UUID(conversation_id),
            limit=0,
            max_characters=100,
        )
        == []
    )


def test_chat_followup_ignores_other_conversations_and_accounts(
    client,
    headers,
    rag_resources,
    pdf_bytes,
    db,
    followup_settings,
) -> None:
    uploaded = upload(client, headers, pdf_bytes, role="admin", visibility="PUBLIC")
    assert uploaded.status_code == 201, uploaded.text
    document = uploaded.json()
    current_id = create_conversation(client, headers, document["id"])
    same_owner_id = create_conversation(client, headers, document["id"])
    other_owner_id = create_conversation(client, headers, document["id"], role="other")
    add_history(db, current_id, [(MessageRole.USER, "Artificial intelligence là gì?")])
    add_history(db, same_owner_id, [(MessageRole.USER, "foreign conversation secret")])
    add_history(db, other_owner_id, [(MessageRole.USER, "foreign account secret")])
    echo_question_provider(client)
    question = "How does it use data?"
    response = client.post(
        f"/api/v1/conversations/{current_id}/messages",
        headers=headers["student"],
        json={"content": question},
    )
    assert response.status_code == 201, response.text
    result = response.json()["assistant_message"]["content"]
    assert "Artificial intelligence là gì?" in result
    assert "foreign" not in result
    assert result.count(question) == 1


@pytest.mark.parametrize("role, revoke", [("other", False), ("admin", False), ("student", True)])
def test_unauthorized_requests_do_not_load_history(
    client,
    headers,
    rag_resources,
    pdf_bytes,
    db,
    accounts,
    followup_settings,
    role,
    revoke,
) -> None:
    document = upload(client, headers, pdf_bytes).json()
    conversation_id = create_conversation(client, headers, document["id"])
    add_history(db, conversation_id, [(MessageRole.USER, "private question")])
    if revoke:
        db.get(Document, uuid.UUID(document["id"])).uploader_id = accounts["other"].id
        db.commit()
    message_reads = []

    def record_query(connection, cursor, statement, parameters, context, executemany):
        if "from messages" in statement.casefold():
            message_reads.append(statement)

    engine = db.get_bind()
    event.listen(engine, "before_cursor_execute", record_query)
    try:
        response = client.post(
            f"/api/v1/conversations/{conversation_id}/messages",
            headers=headers[role],
            json={"content": "What about it?"},
        )
    finally:
        event.remove(engine, "before_cursor_execute", record_query)
    assert response.status_code == 403
    assert message_reads == []


def test_disabled_followup_leaves_rag_question_unchanged(
    client,
    headers,
    rag_resources,
    pdf_bytes,
    db,
    followup_settings,
) -> None:
    client.app.state.settings = followup_settings.model_copy(update={"rag_followup_enabled": False})
    document = upload(client, headers, pdf_bytes).json()
    conversation_id = create_conversation(client, headers, document["id"])
    add_history(db, conversation_id, [(MessageRole.USER, "Artificial intelligence là gì?")])
    echo_question_provider(client)
    question = "How does it use data?"
    response = client.post(
        f"/api/v1/conversations/{conversation_id}/messages",
        headers=headers["student"],
        json={"content": question},
    )
    assert response.status_code == 201, response.text
    assert response.json()["assistant_message"]["content"] == question


def test_chat_followup_fits_the_rag_limit_without_truncating_the_new_question(
    client,
    headers,
    rag_resources,
    pdf_bytes,
    db,
    followup_settings,
) -> None:
    client.app.state.settings = followup_settings.model_copy(
        update={
            "rag_max_question_characters": 160,
            "rag_history_max_questions": 2,
            "rag_history_max_characters": 80,
        }
    )
    document = upload(client, headers, pdf_bytes).json()
    conversation_id = create_conversation(client, headers, document["id"])
    add_history(
        db,
        conversation_id,
        [
            (MessageRole.USER, "oldest excluded secret"),
            (MessageRole.USER, "machine learning?"),
            (MessageRole.USER, "Artificial intelligence? " + "x" * 200 + "secret tail"),
            (MessageRole.ASSISTANT, "assistant secret"),
        ],
    )
    echo_question_provider(client)
    question = "How does it use data?"
    response = client.post(
        f"/api/v1/conversations/{conversation_id}/messages",
        headers=headers["student"],
        json={"content": question},
    )
    assert response.status_code == 201, response.text
    resolved = response.json()["assistant_message"]["content"]
    assert "Artificial intelligence?" in resolved
    assert "secret" not in resolved
    assert len(resolved) <= 160
    assert resolved.endswith(question)
    assert response.json()["user_message"]["content"] == question
