"""Public document metadata deliberately excludes server filesystem paths."""

from datetime import datetime
from uuid import UUID
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field
from app.core.enums import DocumentVisibility, DocumentProcessingStatus, UserRole
from app.rag.word_structure_schemas import WordStructureSidecar


class DocumentUploader(BaseModel):
    """Current owner identity, available only to administrators."""

    model_config = ConfigDict(from_attributes=True)
    id: UUID
    full_name: str
    email: str
    role: UserRole
    is_active: bool


class DocumentStatusCountsResponse(BaseModel):
    """Shared (PUBLIC/SUBJECT) documents per processing stage, for the admin library."""

    total: int
    uploaded: int
    processing: int
    ready: int
    failed: int


class PrivateDocumentOwnerResponse(BaseModel):
    """All persisted PRIVATE originals belonging to one current account."""

    uploader_id: UUID
    full_name: str
    email: str
    role: UserRole
    is_active: bool
    document_count: int
    storage_bytes: int


class DocumentResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    uploader_id: UUID
    subject_id: UUID | None
    file_name: str
    mime_type: str
    file_size: int
    visibility: DocumentVisibility
    processing_status: DocumentProcessingStatus
    processing_stage: str | None = None
    processing_error: str | None = None
    processing_attempts: int = 0
    created_at: datetime
    updated_at: datetime
    uploader: DocumentUploader | None = None


class DocumentContentSegment(BaseModel):
    """A source-text position in Word, never a physical rendered page."""

    segment_number: int = Field(ge=1)
    text: str = Field(min_length=1)


class DocumentUploadResponse(DocumentResponse):
    """Upload outcome; reused originals retain their existing name and state."""

    reused: bool = False


class DocumentMetadataUpdate(BaseModel):
    """Update sharing scope and subject assignment without re-indexing vectors."""

    model_config = ConfigDict(extra="forbid")
    visibility: DocumentVisibility
    subject_id: UUID | None = None


class DocumentContentResponse(BaseModel):
    """Extracted Word text, without a physical-page or visual-layout guarantee."""

    document_id: UUID
    document_name: str
    location_type: Literal["SEGMENT"] = "SEGMENT"
    fidelity: Literal["EXTRACTED_TEXT"] = "EXTRACTED_TEXT"
    physical_page_numbers_available: Literal[False] = False
    segments: list[DocumentContentSegment]
    content_sha256: str | None = None
    structure: WordStructureSidecar | None = None
