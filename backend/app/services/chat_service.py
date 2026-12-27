"""Authorized retrieval scope and atomic message/source persistence."""

from collections.abc import Iterator
from concurrent.futures import CancelledError
from datetime import datetime, timezone
import inspect
from math import isfinite
from threading import Event
from uuid import UUID
from app.core.chat_errors import GENERATION_ERROR_MESSAGE, public_llm_error_message
from app.core.config import Settings, get_settings
from app.core.enums import (
    ConversationScope,
    DocumentProcessingStatus,
    DocumentVisibility,
    MessageRole,
)
from app.core.exceptions import (
    ApplicationError,
    ConflictError,
    DomainError,
    ForbiddenError,
    LLMError,
    NotFoundError,
)
from app.models.document import Document
from app.models.conversation import Conversation
from app.models.message import Message
from app.models.message_source import MessageSource
from app.models.user import User
from app.rag.service import RAGService
from app.rag.schemas import RAGAnswer
from app.rag.streaming import StageEvent
from app.repositories.document_chunk_repository import DocumentChunkRepository
from app.schemas.conversation import MessageCreate, ChatResponse
from app.services.conversation_service import ConversationService
from app.services.conversation_context import is_followup_question, resolve_followup_question
from app.services.usage_service import UsageService
from app.services.usage_stream import GuardedUsageStream
from app.rag.summary_service import is_document_summary_question
from app.rag.generation_lifecycle import BackgroundGenerationTracker, tracked_generation
from app.rag.llms.telemetry import GenerationTelemetry, TelemetryIterator, bind_telemetry
from app.services.generation_journal import GenerationJournal


class ChatService:
    """Resolve allowed IDs before RAG; persist a complete exchange or roll back."""

    def __init__(
        self,
        conversations: ConversationService,
        chunks: DocumentChunkRepository,
        rag_service: RAGService,
        settings: Settings | None = None,
    ) -> None:
        self.conversations, self.chunks, self.rag = conversations, chunks, rag_service
        self.settings = settings or get_settings()
        self.usage = UsageService(self.settings)

    def _documents(self, conversation: Conversation, user: User) -> list[Document]:
        document = self.conversations.validate_scope(
            conversation.scope, conversation.document_id, conversation.subject_id, user
        )
        if conversation.scope == ConversationScope.SUBJECT:
            return self.conversations.subject_documents(conversation, user)
        if document is None or document.processing_status != DocumentProcessingStatus.READY:
            raise ConflictError("Document is not READY for questions")
        return [document]

    def send(self, conversation_id: UUID, data: MessageCreate, user: User) -> ChatResponse:
        """A failed generation commits neither user nor assistant messages."""
        session = self.conversations.repository.session
        telemetry = GenerationTelemetry()
        try:
            with self.usage.chat_slot(user.id), bind_telemetry(telemetry):
                conversation, documents, user_message, question = self._prepare(
                    conversation_id, data, user
                )
                result = self.rag.ask(
                    question=question,
                    document_ids=[str(document.id) for document in documents],
                    top_k=self.settings.rag_top_k,
                    score_threshold=self.settings.rag_score_threshold,
                    **({"answer_language": data.answer_language} if data.answer_language != "vi" else {}),
                )
                return self._finish(conversation, documents, user_message, result, user, generation_metadata=telemetry.snapshot())
        except Exception:
            session.rollback()
            GenerationJournal(self.settings.research_storage_path).append(telemetry.snapshot())
            raise

    def _prepare(
        self, conversation_id: UUID, data: MessageCreate, user: User
    ) -> tuple[Conversation, list[Document], Message, str]:
        """Check ownership and scope before reading any conversational context."""
        conversation = self.conversations.repository.get_for_update(conversation_id)
        if conversation is None:
            raise NotFoundError("Conversation not found")
        if conversation.user_id != user.id:
            raise ForbiddenError("Only the conversation owner can send messages")
        documents = self._documents(conversation, user)
        self.usage.reserve_chat(user.id, summary=is_document_summary_question(data.content))
        question = data.content
        if self.settings.rag_followup_enabled and is_followup_question(question):
            history_characters = min(
                self.settings.rag_history_max_characters,
                max(0, self.settings.rag_max_question_characters - len(question)),
            )
            history = self.conversations.messages.recent_user_questions(
                conversation.id,
                limit=self.settings.rag_history_max_questions,
                max_characters=history_characters,
            )
            question = resolve_followup_question(
                question,
                history,
                max_history_questions=self.settings.rag_history_max_questions,
                max_history_characters=history_characters,
                max_question_characters=self.settings.rag_max_question_characters,
            )
        message = self.conversations.messages.add(
            Message(
                conversation_id=conversation.id,
                role=MessageRole.USER,
                content=data.content,
                created_at=datetime.now(timezone.utc),
            )
        )
        return conversation, documents, message, question

    def _check_documents(
        self, conversation: Conversation, documents: list[Document], user: User
    ) -> None:
        """Recheck access before each visible delta and before final persistence."""
        session = self.conversations.repository.session
        for document in documents:
            session.refresh(document)
            own_selected_private = (
                document.visibility == DocumentVisibility.PRIVATE
                and document.uploader_id == user.id
                and bool(conversation.selected_document_ids)
                and str(document.id) in conversation.selected_document_ids
            )
            if (
                not self.conversations.can_read_document(document, user)
                or document.processing_status != DocumentProcessingStatus.READY
                or (
                    conversation.scope == ConversationScope.SUBJECT
                    and document.subject_id != conversation.subject_id
                    and not own_selected_private
                )
            ):
                raise ForbiddenError("Document access changed while generating the answer")

    def _finish(
        self,
        conversation: Conversation,
        documents: list[Document],
        user_message: Message,
        result: RAGAnswer,
        user: User,
        *,
        cancelled: Event | None = None,
        generation_metadata: dict | None = None,
    ) -> ChatResponse:
        """Share metadata validation and atomic persistence between both transports."""
        session = self.conversations.repository.session
        self._check_documents(conversation, documents, user)
        allowed = {str(document.id): document for document in documents}
        assistant = self.conversations.messages.add(
            Message(
                conversation_id=conversation.id,
                role=MessageRole.ASSISTANT,
                content=result.answer,
                created_at=datetime.now(timezone.utc),
                generation_metadata=generation_metadata,
            )
        )
        for source in result.sources:
            if source.document_id not in allowed or not isfinite(source.score):
                raise ApplicationError("Retrieval returned a source outside the authorized scope")
            chunk = self.chunks.get_by_chunk_id(source.chunk_id)
            if chunk and (
                str(chunk.document_id) != source.document_id
                or chunk.page_number != source.page_number
            ):
                raise ApplicationError("Retrieval source does not match stored chunk metadata")
            self.conversations.sources.add(
                MessageSource(
                    message_id=assistant.id,
                    document_id=allowed[source.document_id].id,
                    document_chunk_id=chunk.id if chunk else None,
                    page_number=source.page_number,
                    score=source.score,
                    created_at=datetime.now(timezone.utc),
                )
            )
        conversation.updated_at = datetime.now(timezone.utc)
        response = ChatResponse(
            user_message=self.conversations.message_response(user_message, user),
            assistant_message=self.conversations.message_response(assistant, user),
        )
        if generation_metadata is not None:
            # Computed from authoritative saved sources and answer attribution.
            assistant.generation_metadata = {**generation_metadata, "citation_status": response.assistant_message.evidence_status}
        if cancelled is not None and cancelled.is_set():
            raise CancelledError("Response cancelled before commit")
        session.commit()
        return response

    def stream(
        self,
        conversation_id: UUID,
        data: MessageCreate,
        user: User,
        *,
        cancelled: Event | None = None,
    ) -> Iterator[dict[str, object]]:
        """Prepare synchronously, then deliver provisional tokens and a final exchange."""
        session = self.conversations.repository.session
        stop = cancelled or Event()
        slot = self.usage.chat_slot(user.id)
        slot.__enter__()
        try:
            prepared = self._prepare(conversation_id, data, user)
        except BaseException:
            session.rollback()
            slot.__exit__(None, None, None)
            raise
        conversation, documents, user_message, question = prepared
        telemetry = GenerationTelemetry()
        committed = False

        def generation_released() -> None:
            try:
                if not committed:
                    GenerationJournal(self.settings.research_storage_path).append(telemetry.snapshot())
            finally:
                slot.__exit__(None, None, None)

        tracker = BackgroundGenerationTracker(generation_released)

        def events() -> Iterator[dict[str, object]]:
            nonlocal committed
            stream_kwargs: dict[str, object] = {
                "question": question,
                "document_ids": [str(document.id) for document in documents],
                "top_k": self.settings.rag_top_k,
                "score_threshold": self.settings.rag_score_threshold,
                "cancelled": stop,
                **({"answer_language": data.answer_language} if data.answer_language != "vi" else {}),
            }
            if "include_stages" in inspect.signature(self.rag.stream).parameters:
                stream_kwargs["include_stages"] = True
            stream = tracked_generation(self.rag.stream(**stream_kwargs), tracker)
            try:
                yield {"event": "status", "data": {"stage": "retrieving"}}
                for item in stream:
                    if stop.is_set():
                        return
                    if isinstance(item, StageEvent):
                        self._check_documents(conversation, documents, user)
                        yield {"event": "status", "data": item.to_payload()}
                    elif isinstance(item, str):
                        self._check_documents(conversation, documents, user)
                        yield {"event": "delta", "data": {"text": item}}
                    else:
                        yield {"event": "status", "data": {"stage": "saving"}}
                        if stop.is_set():
                            return
                        result = self._finish(
                            conversation, documents, user_message, item, user, cancelled=stop,
                            generation_metadata=telemetry.snapshot(),
                        )
                        committed = True
                        yield {"event": "complete", "data": result.model_dump(mode="json")}
                        return
                if not stop.is_set():
                    raise LLMError("Language stream ended without a final answer")
            except Exception as error:
                session.rollback()
                if not stop.is_set():
                    if isinstance(error, LLMError):
                        message = public_llm_error_message(error)
                    elif isinstance(error, DomainError):
                        message = str(error)
                    else:
                        message = GENERATION_ERROR_MESSAGE
                    yield {"event": "error", "data": {"message": message}}
            finally:
                close = getattr(stream, "close", None)
                if close:
                    close()
                session.rollback()

        def release() -> None:
            try:
                session.rollback()
            finally:
                tracker.close()

        return GuardedUsageStream(TelemetryIterator(events(), telemetry), release)
