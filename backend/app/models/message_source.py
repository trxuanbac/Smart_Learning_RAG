"""Trusted source links originating from backend retrieval, never LLM output."""

import uuid
from sqlalchemy import CheckConstraint, Float, ForeignKey
from sqlalchemy.orm import Mapped, mapped_column
from app.db.base import Base, IdentityMixin


class MessageSource(IdentityMixin, Base):
    """Citation linked to a document and optionally a stored chunk."""

    __tablename__ = "message_sources"
    __table_args__ = (CheckConstraint("page_number >= 1", name="positive_page"),)
    message_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("messages.id", ondelete="CASCADE"), index=True
    )
    document_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("documents.id", ondelete="CASCADE"), index=True
    )
    document_chunk_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("document_chunks.id", ondelete="SET NULL"), index=True
    )
    page_number: Mapped[int]
    score: Mapped[float] = mapped_column(Float)
