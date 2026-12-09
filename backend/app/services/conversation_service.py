"""Conversation ownership and scope validation; RAG remains unaware of users."""

from uuid import UUID
from datetime import datetime, timezone
from app.core.config import Settings
from app.core.enums import ConversationScope, DocumentVisibility, UserRole
from app.core.exceptions import DomainError, ForbiddenError, NotFoundError
from app.models.conversation import Conversation
from app.models.document import Document
from app.models.user import User
from app.models.message import Message
from app.repositories.conversation_repository import ConversationRepository
from app.repositories.document_repository import DocumentRepository
from app.repositories.subject_repository import SubjectRepository
from app.repositories.message_repository import MessageRepository
from app.repositories.message_source_repository import MessageSourceRepository
from app.schemas.conversation import (
    ConversationCreate,
    ConversationUpdate,
    ConversationDetail,
    ConversationResponse,
    MessageResponse,
    MessageSourceResponse,
)
from app.services.document_service import DocumentService
from app.services.subject_membership_service import SubjectMembershipService


class ConversationService:
    """Only the owner can read, delete or continue a conversation, including admins."""

    def __init__(
        self,
        repository: ConversationRepository,
        documents: DocumentRepository,
        subjects: SubjectRepository,
        messages: MessageRepository,
        sources: MessageSourceRepository,
        *,
        settings: Settings | None = None,
    ) -> None:
        self.repository, self.documents, self.subjects = repository, documents, subjects
        self.messages, self.sources = messages, sources
        self.settings = settings
        self._memberships = SubjectMembershipService(settings) if settings is not None else None

    def can_read_document(self, document: Document, user: User) -> bool:
        if not DocumentService.can_read(document, user):
            return False
        if (
            self._memberships is not None
            and document.visibility == DocumentVisibility.SUBJECT
            and user.role != UserRole.ADMIN
            and document.uploader_id != user.id
        ):
            return self._memberships.can_access_subject_content(document.subject_id, user)
        return True

    def blocked_subject_ids(self, user: User) -> set[UUID]:
        if self._memberships is None:
            return set()
        return self._memberships.blocked_subject_ids_for_user(user)

    def list(
        self,
        user: User,
        offset: int = 0,
        limit: int = 100,
        *,
        q: str | None = None,
        scope: ConversationScope | None = None,
    ) -> list[Conversation]:
        return self.repository.list_for_user(user.id, offset=offset, limit=limit, q=q, scope=scope)

    def count(
        self, user: User, *, q: str | None = None, scope: ConversationScope | None = None
    ) -> int:
        return self.repository.count_for_user(user.id, q=q, scope=scope)

    def rename(self, conversation_id: UUID, data: ConversationUpdate, user: User) -> Conversation:
        conversation = self.repository.get_for_update(conversation_id)
        if conversation is None:
            raise NotFoundError("Conversation not found")
        if conversation.user_id != user.id:
            raise ForbiddenError("Only the conversation owner can access it")
        conversation.title = data.title
        conversation.updated_at = datetime.now(timezone.utc)
        self.repository.session.commit()
        return conversation

    def get(self, conversation_id: UUID, user: User) -> Conversation:
        conversation = self.repository.get(conversation_id)
        if conversation is None:
            raise NotFoundError("Conversation not found")
        if conversation.user_id != user.id:
            raise ForbiddenError("Only the conversation owner can access it")
        return conversation

    def validate_scope(
        self,
        scope: ConversationScope,
        document_id: UUID | None,
        subject_id: UUID | None,
        user: User,
    ) -> Document | None:
        """Repeat this check when chatting, so permission changes cannot be bypassed."""
        if scope == ConversationScope.SUBJECT:
            if subject_id is None or self.subjects.get(subject_id) is None:
                raise NotFoundError("Subject not found")
            if self._memberships is not None and not self._memberships.can_access_subject_content(
                subject_id, user
            ):
                raise ForbiddenError(
                    "Bạn cần đăng ký học phần hoặc được phân công giảng dạy để hỏi đáp môn học này."
                )
            return None
        document = self.documents.get(document_id) if document_id else None
        if document is None:
            raise NotFoundError("Document not found")
        if not self.can_read_document(document, user):
            raise ForbiddenError("Cannot access this document")
        if scope == ConversationScope.PRIVATE_DOCUMENT and (
            document.visibility != DocumentVisibility.PRIVATE or document.uploader_id != user.id
        ):
            raise ForbiddenError("PRIVATE_DOCUMENT requires your own PRIVATE document")
        if subject_id is not None and document.subject_id != subject_id:
            raise DomainError("Conversation subject does not match document subject")
        return document

    def create(self, data: ConversationCreate, user: User) -> Conversation:
        self.validate_scope(data.scope, data.document_id, data.subject_id, user)
        conversation = self.repository.add(Conversation(user_id=user.id, **data.model_dump()))
        self.repository.session.commit()
        return conversation

    def message_response(self, message: Message, user: User) -> MessageResponse:
        metadata = self.sources.list_with_metadata(message.id)
        visible = [
            (source, document, chunk)
            for source, document, chunk in metadata
            if self.can_read_document(document, user)
        ]
        visible.sort(key=lambda item: item[0].score, reverse=True)
        sources = [
            MessageSourceResponse(
                id=source.id,
                document_id=document.id,
                document_chunk_id=source.document_chunk_id,
                document_name=document.file_name,
                chunk_id=chunk.chunk_id if chunk else None,
                page_number=source.page_number,
                score=source.score,
                rank=rank,
                text=chunk.text if chunk else None,
            )
            for rank, (source, document, chunk) in enumerate(visible, 1)
        ]
        return MessageResponse(
            **{
                **MessageResponse.model_validate(message).model_dump(),
                "sources": sources,
            }
        )

    def detail(self, conversation_id: UUID, user: User) -> ConversationDetail:
        conversation = self.get(conversation_id, user)
        self.validate_scope(
            conversation.scope, conversation.document_id, conversation.subject_id, user
        )
        return ConversationDetail(
            **ConversationResponse.model_validate(conversation).model_dump(),
            messages=[
                self.message_response(message, user)
                for message in self.messages.list_for_conversation(conversation.id)
            ],
        )

    def delete(self, conversation_id: UUID, user: User) -> None:
        self.repository.delete(self.get(conversation_id, user))
        self.repository.session.commit()
