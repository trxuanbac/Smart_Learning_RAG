"""Real SQL transactions + isolated HTTP provider fixtures, without vector/model IO."""

import json
from uuid import UUID

import httpx
import pytest
from sqlalchemy import select

from app.api.v1.conversations import get_conversation_service
from app.core.enums import ConversationScope, MessageRole
from app.core.exceptions import LLMError
from app.models.conversation import Conversation
from app.models.message import Message
from app.rag.llms.gemini_provider import GeminiLLMProvider
from app.rag.schemas import RAGAnswer
from app.rag.streaming import stream_answer
from app.repositories.document_chunk_repository import DocumentChunkRepository
from app.schemas.conversation import MessageCreate
from app.services.chat_service import ChatService
from app.services.generation_journal import GenerationJournal


def test_commit_ack_failure_does_not_double_count_observed_provider_call(
    db, accounts, subject, settings, tmp_path, monkeypatch
):
    from pydantic import SecretStr
    from datetime import datetime, timedelta, timezone
    from app.services.admin_quality_service import AdminQualityService

    settings = settings.model_copy(
        update={
            "gemini_api_key": SecretStr("fixture-secret"),
            "llm_model_name": "fixture-model",
            "llm_max_retries": 0,
            "research_storage_path": tmp_path,
        }
    )
    conversation = Conversation(
        user_id=accounts["student"].id,
        title="Private",
        scope=ConversationScope.SUBJECT,
        subject_id=UUID(subject["id"]),
    )
    db.add(conversation)
    db.commit()
    body = {
        "candidates": [
            {"finishReason": "STOP", "content": {"parts": [{"text": "Synthetic answer"}]}}
        ],
        "usageMetadata": {"promptTokenCount": 14, "candidatesTokenCount": 6},
    }
    with httpx.Client(
        transport=httpx.MockTransport(lambda request: httpx.Response(200, json=body))
    ) as http:
        provider = GeminiLLMProvider(settings, client=http)

        class FixtureRAG:
            def ask(self, **kwargs):
                return RAGAnswer(
                    answer=provider.generate("fixture", kwargs["question"]), sources=[]
                )

        service = ChatService(
            get_conversation_service(db), DocumentChunkRepository(db), FixtureRAG(), settings
        )
        commit = db.commit

        def commit_then_raise():
            commit()
            raise RuntimeError("Synthetic commit acknowledgement failure")

        monkeypatch.setattr(db, "commit", commit_then_raise)
        with pytest.raises(RuntimeError):
            service.send(conversation.id, MessageCreate(content="PRIVATE"), accounts["student"])
    assert len(list(db.scalars(select(Message)))) == 2
    assert len(GenerationJournal(tmp_path).read()) == 1
    now = datetime.now(timezone.utc)
    result = AdminQualityService(db, tmp_path).snapshot(
        now - timedelta(days=1), now + timedelta(days=1), accounts["admin"]
    )
    assert result["monitoring"]["request_count"] == 1
    assert result["tokens"]["input_tokens"] == 14


@pytest.mark.parametrize("streaming", [False, True])
@pytest.mark.parametrize("failed", [False, True])
def test_chat_captures_provider_usage_in_message_or_private_failure_journal(
    db, accounts, subject, settings, tmp_path, streaming, failed
):
    settings = settings.model_copy(
        update={
            "gemini_api_key": __import__("pydantic").SecretStr("fixture-secret"),
            "llm_model_name": "fixture-model",
            "llm_max_retries": 0,
            "research_storage_path": tmp_path,
        }
    )
    conversation = Conversation(
        user_id=accounts["student"].id,
        title="Private conversation",
        scope=ConversationScope.SUBJECT,
        subject_id=UUID(subject["id"]),
    )
    db.add(conversation)
    db.commit()
    payload = {
        "candidates": [
            {"finishReason": "STOP", "content": {"parts": [{"text": "Synthetic answer"}]}}
        ],
        "usageMetadata": {"promptTokenCount": 14, "candidatesTokenCount": 6},
    }

    def respond(request):
        if failed:
            return httpx.Response(429, json={"error": {"message": "PRIVATE provider body"}})
        return (
            httpx.Response(200, text="data: " + json.dumps(payload) + "\n\n")
            if streaming
            else httpx.Response(200, json=payload)
        )

    with httpx.Client(transport=httpx.MockTransport(respond)) as http:
        provider = GeminiLLMProvider(settings, client=http)

        class FixtureRAG:
            def ask(self, **kwargs):
                return RAGAnswer(
                    answer=provider.generate("fixture system", kwargs["question"]), sources=[]
                )

            def stream(self, **kwargs):
                return stream_answer(
                    provider,
                    lambda forwarding: RAGAnswer(
                        answer=forwarding.generate("fixture system", kwargs["question"]), sources=[]
                    ),
                )

        service = ChatService(
            get_conversation_service(db), DocumentChunkRepository(db), FixtureRAG(), settings
        )
        data = MessageCreate(content="PRIVATE QUESTION")
        if streaming:
            frames = list(service.stream(conversation.id, data, accounts["student"]))
            assert frames[-1]["event"] == ("error" if failed else "complete")
        elif failed:
            with pytest.raises(LLMError):
                service.send(conversation.id, data, accounts["student"])
        else:
            service.send(conversation.id, data, accounts["student"])
    messages = list(db.scalars(select(Message)))
    if failed:
        assert messages == []
        records = GenerationJournal(tmp_path).read()
        assert len(records) == 1
        assert records[0]["requests"][0]["error_type"] == "RATE_LIMIT"
        assert "PRIVATE" not in str(records)
    else:
        answer = next(message for message in messages if message.role == MessageRole.ASSISTANT)
        assert answer.generation_metadata["requests"][0]["input_tokens"] == 14
        assert answer.generation_metadata["requests"][0]["output_tokens"] == 6
        assert answer.generation_metadata["citation_status"] == "NO_SOURCES"
        assert GenerationJournal(tmp_path).read() == []
