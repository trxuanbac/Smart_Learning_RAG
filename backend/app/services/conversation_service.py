"""Conversation ownership and scope validation; RAG remains unaware of users."""

from __future__ import annotations

from uuid import UUID
from datetime import datetime, timezone
from app.core.config import Settings
from app.core.enums import (
    ConversationScope,
    DocumentProcessingStatus,
    DocumentVisibility,
    UserRole,
)
from app.core.exceptions import ConflictError, DomainError, ForbiddenError, NotFoundError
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
        return self.update(conversation_id, data, user)

    def update(self, conversation_id: UUID, data: ConversationUpdate, user: User) -> Conversation:
        conversation = self.repository.get_for_update(conversation_id)
        if conversation is None:
            raise NotFoundError("Conversation not found")
        if conversation.user_id != user.id:
            raise ForbiddenError("Only the conversation owner can access it")
        if "title" in data.model_fields_set and data.title is not None:
            conversation.title = data.title
        if "selected_document_ids" in data.model_fields_set:
            self.validate_scope(
                conversation.scope, conversation.document_id, conversation.subject_id, user
            )
            conversation.selected_document_ids = self.validate_selected_documents(
                conversation.scope,
                conversation.subject_id,
                data.selected_document_ids,
                user,
            )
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

    def validate_selected_documents(
        self,
        scope: ConversationScope,
        subject_id: UUID | None,
        selected_document_ids: list[UUID] | None,
        user: User,
    ) -> list[str] | None:
        """Verify every chosen document belongs to the subject (or is the owner's PRIVATE note) and is READY."""
        if selected_document_ids is None:
            return None
        if scope != ConversationScope.SUBJECT or subject_id is None:
            raise DomainError("Chỉ hội thoại theo môn học mới chọn được danh sách tài liệu.")
        unique_ids = list(dict.fromkeys(selected_document_ids))
        for doc_id in unique_ids:
            document = self.documents.get(doc_id)
            if document is None:
                raise NotFoundError("Document not found")
            if not self.can_read_document(document, user):
                raise ForbiddenError("Cannot access this document")
            own_private = (
                document.visibility == DocumentVisibility.PRIVATE
                and document.uploader_id == user.id
            )
            shared_in_subject = (
                document.subject_id == subject_id
                and document.visibility in (DocumentVisibility.SUBJECT, DocumentVisibility.PUBLIC)
            )
            if not (shared_in_subject or own_private):
                raise DomainError("Tài liệu được chọn không thuộc môn học của hội thoại.")
            if document.processing_status != DocumentProcessingStatus.READY:
                raise ConflictError("Tài liệu được chọn chưa sẵn sàng để hỏi đáp.")
        return [str(doc_id) for doc_id in unique_ids]

    def subject_documents(self, conversation: Conversation, user: User) -> list[Document]:
        """Resolve active READY documents for a SUBJECT conversation (all shared or chosen subset)."""
        blocked = self.blocked_subject_ids(user)
        subject_accessible = self.documents.list_accessible(
            user,
            subject_id=conversation.subject_id,
            processing_status=DocumentProcessingStatus.READY,
            limit=None,
            blocked_subject_ids=blocked,
        )
        shared_docs = [
            item
            for item in subject_accessible
            if item.visibility in (DocumentVisibility.SUBJECT, DocumentVisibility.PUBLIC)
        ]
        if not conversation.selected_document_ids:
            return shared_docs
        wanted = set(conversation.selected_document_ids)
        picked = [item for item in shared_docs if str(item.id) in wanted]
        picked_ids = {str(item.id) for item in picked}
        remaining = wanted - picked_ids
        if remaining:
            for raw_id in conversation.selected_document_ids:
                if raw_id not in remaining:
                    continue
                try:
                    doc = self.documents.get(UUID(raw_id))
                except ValueError:
                    continue
                if (
                    doc is not None
                    and doc.processing_status == DocumentProcessingStatus.READY
                    and doc.visibility == DocumentVisibility.PRIVATE
                    and doc.uploader_id == user.id
                    and self.can_read_document(doc, user)
                ):
                    picked.append(doc)
        return picked

    def create(self, data: ConversationCreate, user: User) -> Conversation:
        self.validate_scope(data.scope, data.document_id, data.subject_id, user)
        normalized_selected = self.validate_selected_documents(
            data.scope, data.subject_id, data.selected_document_ids, user
        )
        payload = data.model_dump(exclude={"selected_document_ids"})
        conversation = self.repository.add(
            Conversation(
                user_id=user.id,
                selected_document_ids=normalized_selected,
                **payload,
            )
        )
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
