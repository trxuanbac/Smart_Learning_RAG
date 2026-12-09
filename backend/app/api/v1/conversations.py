"""Owned conversation routes."""

from uuid import UUID
from threading import Event
from fastapi import APIRouter, Depends, Header, Query, Response
from fastapi.responses import StreamingResponse
from app.api.sse import encode_chat_events
from sqlalchemy.orm import Session
from app.api.dependencies import get_db, get_current_user, get_configuration
from app.core.config import Settings
from app.core.enums import ConversationScope
from app.models.conversation import Conversation
from app.models.user import User
from app.repositories.conversation_repository import ConversationRepository
from app.repositories.document_repository import DocumentRepository
from app.repositories.subject_repository import SubjectRepository
from app.repositories.message_repository import MessageRepository
from app.repositories.message_source_repository import MessageSourceRepository
from app.schemas.conversation import (
    ConversationCreate,
    ConversationUpdate,
    ConversationResponse,
    ConversationDetail,
    MessageFeedbackUpdate,
    MessageResponse,
)
from app.services.conversation_service import ConversationService
from app.services.answer_feedback_service import AnswerFeedbackService

from app.api.rag_dependencies import get_rag_service
from app.rag.service import RAGService
from app.repositories.document_chunk_repository import DocumentChunkRepository
from app.schemas.conversation import MessageCreate, ChatResponse
from app.schemas.quiz import QuizGenerateRequest, QuizGenerateResponse
from app.services.chat_service import ChatService
from app.services.study_quiz_service import StudyQuizService

router = APIRouter(prefix="/conversations", tags=["Conversations"])


def get_conversation_service(
    session: Session = Depends(get_db),
    settings: Settings = Depends(get_configuration),
) -> ConversationService:
    resolved_settings = settings if isinstance(settings, Settings) else None
    return ConversationService(
        ConversationRepository(session),
        DocumentRepository(session),
        SubjectRepository(session),
        MessageRepository(session),
        MessageSourceRepository(session),
        settings=resolved_settings,
    )


@router.post("", response_model=ConversationResponse, status_code=201)
def create_conversation(
    data: ConversationCreate,
    user: User = Depends(get_current_user),
    service: ConversationService = Depends(get_conversation_service),
) -> Conversation:
    return service.create(data, user)


@router.get("", response_model=list[ConversationResponse])
def list_conversations(
    response: Response,
    offset: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
    q: str | None = Query(None, max_length=200),
    scope: ConversationScope | None = None,
    user: User = Depends(get_current_user),
    service: ConversationService = Depends(get_conversation_service),
) -> list[Conversation]:
    response.headers["X-Total-Count"] = str(service.count(user, q=q, scope=scope))
    return service.list(user, offset, limit, q=q, scope=scope)


@router.patch("/{conversation_id}", response_model=ConversationResponse)
def rename_conversation(
    conversation_id: UUID,
    data: ConversationUpdate,
    user: User = Depends(get_current_user),
    service: ConversationService = Depends(get_conversation_service),
) -> Conversation:
    return service.rename(conversation_id, data, user)


@router.get("/{conversation_id}", response_model=ConversationDetail)
def get_conversation(
    conversation_id: UUID,
    response: Response,
    user: User = Depends(get_current_user),
    service: ConversationService = Depends(get_conversation_service),
) -> ConversationDetail:
    response.headers["Cache-Control"] = "no-store"
    return service.detail(conversation_id, user)


@router.delete("/{conversation_id}", status_code=204)
def delete_conversation(
    conversation_id: UUID,
    user: User = Depends(get_current_user),
    service: ConversationService = Depends(get_conversation_service),
) -> Response:
    service.delete(conversation_id, user)
    return Response(status_code=204)


def get_answer_feedback_service(
    service: ConversationService = Depends(get_conversation_service),
) -> AnswerFeedbackService:
    return AnswerFeedbackService(service)


@router.put("/{conversation_id}/messages/{message_id}/feedback", response_model=MessageResponse)
def update_answer_feedback(
    conversation_id: UUID,
    message_id: UUID,
    data: MessageFeedbackUpdate,
    response: Response,
    user: User = Depends(get_current_user),
    service: AnswerFeedbackService = Depends(get_answer_feedback_service),
) -> MessageResponse:
    response.headers["Cache-Control"] = "no-store"
    return service.update(conversation_id, message_id, data, user)


@router.delete("/{conversation_id}/messages/{message_id}/feedback", status_code=204)
def delete_answer_feedback(
    conversation_id: UUID,
    message_id: UUID,
    user: User = Depends(get_current_user),
    service: AnswerFeedbackService = Depends(get_answer_feedback_service),
) -> Response:
    service.delete(conversation_id, message_id, user)
    return Response(status_code=204, headers={"Cache-Control": "no-store"})


def get_chat_service(
    service: ConversationService = Depends(get_conversation_service),
    session: Session = Depends(get_db),
    rag: RAGService = Depends(get_rag_service),
    settings: Settings = Depends(get_configuration),
) -> ChatService:
    return ChatService(service, DocumentChunkRepository(session), rag, settings)


def get_study_quiz_service(
    service: ConversationService = Depends(get_conversation_service),
    session: Session = Depends(get_db),
    rag: RAGService = Depends(get_rag_service),
    settings: Settings = Depends(get_configuration),
) -> StudyQuizService:
    return StudyQuizService(service, DocumentChunkRepository(session), rag, settings)


@router.post("/{conversation_id}/quiz", response_model=QuizGenerateResponse)
def generate_study_quiz(
    conversation_id: UUID,
    data: QuizGenerateRequest,
    response: Response,
    user: User = Depends(get_current_user),
    service: StudyQuizService = Depends(get_study_quiz_service),
) -> QuizGenerateResponse:
    response.headers["Cache-Control"] = "no-store"
    return service.generate(conversation_id, data, user)


@router.post(
    "/{conversation_id}/messages",
    response_model=ChatResponse,
    status_code=201,
    responses={
        200: {
            "description": "Native token stream for Accept: text/event-stream when supported",
            "content": {"text/event-stream": {"schema": {"type": "string"}}},
        }
    },
)
def send_message(
    conversation_id: UUID,
    data: MessageCreate,
    user: User = Depends(get_current_user),
    service: ChatService = Depends(get_chat_service),
    accept: str = Header(default="application/json"),
) -> ChatResponse | StreamingResponse:
    if (
        "text/event-stream" in accept
        and service.settings.rag_streaming_enabled
        and service.rag.supports_streaming
    ):
        cancelled = Event()
        events = service.stream(conversation_id, data, user, cancelled=cancelled)
        return StreamingResponse(
            encode_chat_events(events, cancelled),
            media_type="text/event-stream",
            headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no", "Vary": "Accept"},
        )
    return service.send(conversation_id, data, user)
