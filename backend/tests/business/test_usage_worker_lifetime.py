"""Stopping delivery must not release a busy native provider's account lease."""

from collections.abc import Iterator
from threading import Event, Thread, current_thread
from uuid import uuid4

import pytest

from app.api.v1.conversations import get_conversation_service
from app.core.enums import ConversationScope, DocumentProcessingStatus, DocumentVisibility
from app.core.exceptions import UsageLimitError
from app.models.conversation import Conversation
from app.models.document import Document
from app.rag.llms.base import LLMProvider
from app.rag.schemas import RAGAnswer
from app.rag.streaming import stream_answer
from app.repositories.document_chunk_repository import DocumentChunkRepository
from app.schemas.conversation import MessageCreate
from app.services.chat_service import ChatService


class BlockingLocalProvider(LLMProvider):
    """An in-memory model stub; wait simulates an uncancellable upstream read."""

    def __init__(self) -> None:
        self.blocked = Event()
        self.resume = Event()
        self.closed = Event()
        self.worker: Thread | None = None

    def generate(self, system_prompt: str, user_prompt: str) -> str:
        raise AssertionError("The test must use the native stream bridge")

    def stream(self, system_prompt: str, user_prompt: str) -> Iterator[str]:
        self.worker = current_thread()
        try:
            yield "First native delta. "
            self.blocked.set()
            assert self.resume.wait(5), "Fixture did not release its blocked provider"
            yield "Second native delta."
        finally:
            self.closed.set()


def test_stop_keeps_account_busy_until_actual_native_worker_exits(db, settings, accounts):
    provider = BlockingLocalProvider()
    stop = Event()
    configured = settings.model_copy(update={"usage_limits_enabled": True})
    user = accounts["student"]
    document = Document(
        id=uuid4(), uploader_id=user.id, file_name="fixture.pdf", stored_file_name="fixture.pdf",
        file_path=str(settings.upload_directory / "fixture.pdf"), mime_type="application/pdf",
        file_size=100, visibility=DocumentVisibility.PRIVATE,
        processing_status=DocumentProcessingStatus.READY,
    )
    db.add(document)
    db.flush()
    conversation = Conversation(
        user_id=user.id, scope=ConversationScope.PRIVATE_DOCUMENT,
        document_id=document.id, title="Worker lifetime fixture",
    )
    db.add(conversation)
    db.commit()

    class LocalRAG:
        def stream(self, **kwargs):
            return stream_answer(
                provider,
                lambda forwarding: RAGAnswer(answer=forwarding.generate("", ""), sources=[]),
                cancelled=kwargs.get("cancelled"),
            )

    service = ChatService(
        get_conversation_service(db), DocumentChunkRepository(db), LocalRAG(), configured
    )
    events = service.stream(conversation.id, MessageCreate(content="Define AI?"), user, cancelled=stop)
    try:
        assert next(events)["event"] == "status"
        assert next(events)["event"] == "delta"
        assert provider.blocked.wait(2)
        stop.set()
        events.close()
        assert not provider.closed.is_set()
        assert not db.in_transaction(), "Provider cleanup must not retain the SQL transaction"
        with pytest.raises(UsageLimitError):
            with service.usage.chat_slot(user.id):
                pytest.fail("Stopped response released a still-running provider's account lease")
    finally:
        provider.resume.set()
        if provider.worker is not None:
            provider.worker.join(timeout=2)
            assert not provider.worker.is_alive()
        events.close()
    assert provider.closed.is_set()
    with service.usage.chat_slot(user.id):
        pass
    assert service.conversations.messages.list_for_conversation(conversation.id) == []
