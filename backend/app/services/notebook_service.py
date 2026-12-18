"""A learner's citation notebook: cited passages kept with a personal note.

Only the owner of the conversation can save one of its sources, and the saved
row snapshots the question, document name, page and passage so the note stays
readable even if the answer is later regenerated.
"""

from __future__ import annotations

from uuid import UUID
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from app.core.enums import MessageRole
from app.core.exceptions import ConflictError, ForbiddenError, NotFoundError
from app.models.conversation import Conversation
from app.models.document import Document
from app.models.document_chunk import DocumentChunk
from app.models.message import Message
from app.models.message_source import MessageSource
from app.models.saved_citation import SavedCitation
from app.models.user import User
from app.schemas.learning import SavedCitationCreate, SavedCitationUpdate


class NotebookService:
    def __init__(self, session: Session) -> None:
        self.session = session

    def _filtered(self, user: User, q: str | None):
        query = select(SavedCitation).where(SavedCitation.user_id == user.id)
        if q:
            pattern = f"%{q.strip()}%"
            query = query.where(
                or_(
                    SavedCitation.document_name.ilike(pattern),
                    SavedCitation.question.ilike(pattern),
                    SavedCitation.excerpt.ilike(pattern),
                    SavedCitation.note.ilike(pattern),
                )
            )
        return query

    def list(self, user: User, *, q: str | None = None, offset: int = 0, limit: int = 50) -> list[SavedCitation]:
        return list(
            self.session.scalars(
                self._filtered(user, q)
                .order_by(SavedCitation.created_at.desc(), SavedCitation.id.desc())
                .offset(offset)
                .limit(limit)
            )
        )

    def count(self, user: User, *, q: str | None = None) -> int:
        return self.session.scalar(
            select(func.count()).select_from(self._filtered(user, q).subquery())
        ) or 0

    def saved_source_ids(self, user: User, message_ids: list[UUID]) -> dict[UUID, UUID]:
        """Map saved source id to notebook entry id, for the given answers."""
        if not message_ids:
            return {}
        rows = self.session.execute(
            select(SavedCitation.message_source_id, SavedCitation.id).where(
                SavedCitation.user_id == user.id, SavedCitation.message_id.in_(message_ids)
            )
        )
        return {source_id: entry_id for source_id, entry_id in rows}

    def save(self, data: SavedCitationCreate, user: User) -> SavedCitation:
        source = self.session.get(MessageSource, data.message_source_id)
        if source is None:
            raise NotFoundError("Source not found")
        message = self.session.get(Message, source.message_id)
        conversation = self.session.get(Conversation, message.conversation_id) if message else None
        if message is None or conversation is None:
            raise NotFoundError("Source not found")
        if conversation.user_id != user.id:
            raise ForbiddenError("Chỉ lưu được nguồn trong hội thoại của chính bạn.")
        existing = self.session.scalar(
            select(SavedCitation).where(
                SavedCitation.user_id == user.id,
                SavedCitation.message_source_id == source.id,
            )
        )
        if existing is not None:
            raise ConflictError("Nguồn này đã có trong sổ tay.")
        document = self.session.get(Document, source.document_id)
        chunk = (
            self.session.get(DocumentChunk, source.document_chunk_id)
            if source.document_chunk_id
            else None
        )
        question = self.session.scalar(
            select(Message.content)
            .where(
                Message.conversation_id == conversation.id,
                Message.role == MessageRole.USER,
                Message.created_at <= message.created_at,
            )
            .order_by(Message.created_at.desc(), Message.id.desc())
            .limit(1)
        )
        entry = SavedCitation(
            user_id=user.id,
            message_id=message.id,
            message_source_id=source.id,
            conversation_id=conversation.id,
            document_id=source.document_id,
            document_name=(document.file_name if document else "Tài liệu")[:255],
            page_number=source.page_number,
            chunk_id=chunk.chunk_id if chunk else None,
            question=(question or conversation.title)[:4000],
            excerpt=(chunk.text if chunk else "")[:8000],
            note=data.note or None,
        )
        self.session.add(entry)
        try:
            self.session.commit()
        except IntegrityError as error:
            self.session.rollback()
            raise ConflictError("Nguồn này đã có trong sổ tay.") from error
        return entry

    def _owned(self, entry_id: UUID, user: User) -> SavedCitation:
        entry = self.session.get(SavedCitation, entry_id)
        if entry is None or entry.user_id != user.id:
            raise NotFoundError("Notebook entry not found")
        return entry

    def update(self, entry_id: UUID, data: SavedCitationUpdate, user: User) -> SavedCitation:
        entry = self._owned(entry_id, user)
        entry.note = data.note or None
        self.session.commit()
        return entry

    def delete(self, entry_id: UUID, user: User) -> None:
        entry = self._owned(entry_id, user)
        self.session.delete(entry)
        self.session.commit()
