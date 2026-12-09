"""Original PDF/Word ownership, visibility and processing lifecycle metadata."""

import uuid
from typing import Any
from sqlalchemy import BigInteger, CheckConstraint, Enum, ForeignKey, Index, Integer, JSON, String, text
from sqlalchemy.orm import Mapped, mapped_column
from app.core.enums import DocumentVisibility, DocumentProcessingStatus
from app.db.base import Base, IdentityMixin, UpdatedAtMixin


class Document(IdentityMixin, UpdatedAtMixin, Base):
    """Owned original document with processing state and stable Word source text."""

    __tablename__ = "documents"
    __table_args__ = (
        Index("ix_documents_upload_digest", "uploader_id", "visibility", "subject_id", "content_sha256"),
        CheckConstraint("file_size > 0", name="positive_file_size"),
        CheckConstraint("processing_attempts >= 0", name="nonnegative_processing_attempts"),
        CheckConstraint(
            "visibility != 'SUBJECT' OR subject_id IS NOT NULL",
            name="subject_visibility_requires_subject",
        ),
    )
    uploader_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"), index=True
    )
    subject_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("subjects.id", ondelete="RESTRICT"), index=True
    )
    file_name: Mapped[str] = mapped_column(String(255))
    stored_file_name: Mapped[str] = mapped_column(String(255), unique=True)
    file_path: Mapped[str] = mapped_column(String(2048))
    mime_type: Mapped[str] = mapped_column(String(100))
    file_size: Mapped[int] = mapped_column(BigInteger)
    word_source_segments: Mapped[list[dict[str, int | str]] | None] = mapped_column(JSON)
    word_structure: Mapped[dict[str, Any] | None] = mapped_column(JSON, deferred=True)
    content_sha256: Mapped[str | None] = mapped_column(String(64))
    visibility: Mapped[DocumentVisibility] = mapped_column(
        Enum(DocumentVisibility, name="document_visibility")
    )
    processing_status: Mapped[DocumentProcessingStatus] = mapped_column(
        Enum(DocumentProcessingStatus, name="document_processing_status")
    )
    processing_stage: Mapped[str | None] = mapped_column(String(32))
    processing_error: Mapped[str | None] = mapped_column(String(500))
    processing_attempts: Mapped[int] = mapped_column(
        Integer, default=0, server_default=text("0")
    )
