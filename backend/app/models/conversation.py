"""An owned conversation selects one document or one subject retrieval scope."""

import uuid
from sqlalchemy import CheckConstraint, Enum, ForeignKey, JSON, String
from sqlalchemy.orm import Mapped, mapped_column
from app.core.enums import ConversationScope
from app.db.base import Base, IdentityMixin, UpdatedAtMixin


class Conversation(IdentityMixin, UpdatedAtMixin, Base):
    """User-owned conversation selecting one retrieval scope."""

    __tablename__ = "conversations"
    __table_args__ = (
        CheckConstraint(
            "(scope = 'SUBJECT' AND subject_id IS NOT NULL AND document_id IS NULL) OR (scope IN ('DOCUMENT', 'PRIVATE_DOCUMENT') AND document_id IS NOT NULL)",
            name="valid_scope",
        ),
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    subject_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("subjects.id", ondelete="RESTRICT"), index=True
    )
    document_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("documents.id", ondelete="CASCADE"), index=True
    )
    title: Mapped[str] = mapped_column(String(200))
    scope: Mapped[ConversationScope] = mapped_column(
        Enum(ConversationScope, name="conversation_scope")
    )
    # Optional subset of document UUID strings within a SUBJECT conversation;
    # NULL means all accessible READY shared documents of subject_id.
    selected_document_ids: Mapped[list[str] | None] = mapped_column(JSON, nullable=True)
