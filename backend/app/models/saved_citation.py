"""A learner's notebook entry: one cited passage kept with a personal note."""

import uuid
from sqlalchemy import CheckConstraint, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column
from app.db.base import Base, IdentityMixin, UpdatedAtMixin


class SavedCitation(IdentityMixin, UpdatedAtMixin, Base):
    """Snapshot of a cited source so the note survives answer regeneration."""

    __tablename__ = "saved_citations"
    __table_args__ = (
        UniqueConstraint("user_id", "message_source_id", name="one_save_per_source"),
        CheckConstraint("page_number >= 1", name="positive_page"),
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    message_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("messages.id", ondelete="CASCADE"), index=True
    )
    message_source_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("message_sources.id", ondelete="CASCADE"), index=True
    )
    conversation_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("conversations.id", ondelete="CASCADE"), index=True
    )
    document_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("documents.id", ondelete="CASCADE"), index=True
    )
    document_name: Mapped[str] = mapped_column(String(255))
    page_number: Mapped[int] = mapped_column(Integer)
    chunk_id: Mapped[str | None] = mapped_column(String(255), nullable=True)
    question: Mapped[str] = mapped_column(Text)
    excerpt: Mapped[str] = mapped_column(Text)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
