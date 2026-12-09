"""Chunk metadata in PostgreSQL; embeddings remain exclusively in Chroma."""

import uuid
from sqlalchemy import CheckConstraint, ForeignKey, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column
from app.db.base import Base, IdentityMixin


class DocumentChunk(IdentityMixin, Base):
    """Relational chunk metadata, without embedding vectors."""

    __tablename__ = "document_chunks"
    __table_args__ = (
        CheckConstraint("page_number >= 1", name="positive_page"),
        CheckConstraint("chunk_index >= 0", name="nonnegative_index"),
        UniqueConstraint("document_id", "chunk_index"),
    )
    document_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("documents.id", ondelete="CASCADE"), index=True
    )
    chunk_id: Mapped[str] = mapped_column(String(100), unique=True)
    page_number: Mapped[int]
    chunk_index: Mapped[int]
    text: Mapped[str] = mapped_column(Text)
    vector_id: Mapped[str | None] = mapped_column(String(100))
