"""Document lifecycle, visibility and cross-store failure compensation."""

from __future__ import annotations

from collections.abc import Callable, Sequence
from datetime import datetime, timezone
import hashlib
import logging
from pathlib import Path
from typing import BinaryIO
from uuid import UUID, uuid4
from pydantic import ValidationError
from sqlalchemy import update
from app.core.config import Settings
from app.core.enums import (
    ConversationScope, UserRole, DocumentVisibility, DocumentProcessingStatus,
)
from app.core.exceptions import (
    ConflictError, DomainError, ForbiddenError, NotFoundError, DocumentLoadError,
)
from app.models.conversation import Conversation
from app.models.document import Document
from app.models.user import User
from app.repositories.document_repository import DocumentRepository
from app.repositories.document_chunk_repository import DocumentChunkRepository
from app.repositories.subject_repository import SubjectRepository
from app.repositories.user_repository import UserRepository
from app.rag.indexing_service import DocumentIndexingService
from app.rag.vectorstores.base import VectorStore
from app.services.document_processing import document_lock, process_document
from app.services.document_integrity import verify_original_integrity
from app.services.document_converter import validate_word_file
from app.rag.word_document_loader import WordDocumentLoader
from app.rag.schemas import DocumentPage
from app.rag.word_structure_schemas import WordStructureSidecar
from app.rag.word_structure_validation import validate_word_structure
from app.schemas.document import (
    DocumentContentResponse, DocumentContentSegment, DocumentResponse,
    DocumentUploader, PrivateDocumentOwnerResponse,
)
from app.services.usage_service import UsageService, STORAGE_LIMIT_MESSAGE
from app.services.subject_membership_service import SubjectMembershipService
from app.core.exceptions import UsageLimitError

logger = logging.getLogger(__name__)


class DocumentService:
    """Keep indexing in DocumentIndexingService and business authorization here."""

    def __init__(
        self,
        repository: DocumentRepository,
        chunks: DocumentChunkRepository,
        subjects: SubjectRepository,
        settings: Settings,
        vector_store: VectorStore,
        indexing_factory: Callable[[VectorStore], DocumentIndexingService],
        *,
        notify_processing: Callable[[], None] | None = None,
    ) -> None:
        self.notify_processing = notify_processing
        self.last_upload_reused = False
        self.repository, self.chunks, self.subjects = repository, chunks, subjects
        self.settings, self.vector_store, self.indexing_factory = (
            settings,
            vector_store,
            indexing_factory,
        )
        self.memberships = SubjectMembershipService(settings)

    @staticmethod
    def can_read(document: Document, user: User) -> bool:
        return (
            document.visibility != DocumentVisibility.PRIVATE
            or document.uploader_id == user.id
            or user.role == UserRole.ADMIN
        )

    def can_user_read(self, document: Document, user: User) -> bool:
        if not self.can_read(document, user):
            return False
        if (
            document.visibility == DocumentVisibility.SUBJECT
            and user.role != UserRole.ADMIN
            and document.uploader_id != user.id
        ):
            return self.memberships.can_access_subject_content(document.subject_id, user)
        return True

    def get(self, document_id: UUID, user: User) -> Document:
        document = self.repository.get(document_id)
        if document is None:
            raise NotFoundError("Document not found")
        if not self.can_user_read(document, user):
            if document.visibility == DocumentVisibility.SUBJECT and self.can_read(document, user):
                raise ForbiddenError(
                    "Bạn cần đăng ký học phần hoặc được phân công giảng dạy để truy cập tài liệu môn học này."
                )
            raise ForbiddenError("Cannot access this private document")
        return document

    def list(self, user: User, **filters: object) -> list[Document]:
        blocked = self.memberships.blocked_subject_ids_for_user(user)
        return self.repository.list_accessible(user, blocked_subject_ids=blocked, **filters)

    def count(self, user: User, **filters: object) -> int:
        blocked = self.memberships.blocked_subject_ids_for_user(user)
        return self.repository.count_accessible(user, blocked_subject_ids=blocked, **filters)

    def metadata_responses(self, documents: Sequence[Document], user: User) -> list[DocumentResponse]:
        """Decorate response copies with one batch lookup, never ORM state."""
        uploaders = {}
        if user.role == UserRole.ADMIN:
            uploaders = {
                owner.id: DocumentUploader.model_validate(owner)
                for owner in UserRepository(self.repository.session).get_many(
                    document.uploader_id for document in documents
                )
            }
        return [
            DocumentResponse.model_validate(document).model_copy(
                update={"uploader": uploaders.get(document.uploader_id)},
            )
            for document in documents
        ]

    def metadata_response(self, document: Document, user: User) -> DocumentResponse:
        return self.metadata_responses([document], user)[0]

    @staticmethod
    def _require_admin(user: User) -> None:
        if user.role != UserRole.ADMIN:
            raise ForbiddenError("Insufficient permissions")

    def private_owners(
        self, user: User, *, q: str | None = None, offset: int = 0, limit: int = 20,
    ) -> list[PrivateDocumentOwnerResponse]:
        self._require_admin(user)
        return [
            PrivateDocumentOwnerResponse.model_validate(owner)
            for owner in self.repository.list_private_owners(q=q, offset=offset, limit=limit)
        ]

    def count_private_owners(self, user: User, q: str | None = None) -> int:
        self._require_admin(user)
        return self.repository.count_private_owners(q)

    def private_owner(self, uploader_id: UUID, user: User) -> PrivateDocumentOwnerResponse:
        self._require_admin(user)
        owner = self.repository.get_private_owner(uploader_id)
        if owner is None:
            raise NotFoundError("User not found")
        return PrivateDocumentOwnerResponse.model_validate(owner)

    def file_path(self, document_id: UUID, user: User) -> tuple[Path, str]:
        """Authorize a byte-preserving download and verify its stored original."""
        document = self.get(document_id, user)
        return self._verified_original_path(document), document.file_name

    def _verified_original_path(self, document: Document) -> Path:
        path, _ = self._verified_original(document)
        return path

    def _verified_original(self, document: Document) -> tuple[Path, str]:
        """Reject altered originals without repairing files or backfilling hashes.

        Hashing reads fixed-size blocks and stops if the file grows beyond its
        recorded size. Legacy rows without an upload checksum retain read
        compatibility, but a size check cannot prove their original checksum.
        """
        path = self._safe_path(document.file_path)
        digest = verify_original_integrity(path, document.file_size, document.content_sha256)
        return path, digest

    def _safe_path(self, file_path: str) -> Path:
        path = Path(file_path).resolve()
        if not path.is_relative_to(self.settings.upload_directory.resolve()):
            raise DomainError("Document storage path is invalid")
        return path

    def _validate_upload(
        self, user: User, visibility: DocumentVisibility, subject_id: UUID | None
    ) -> None:
        allowed = {
            UserRole.STUDENT: {DocumentVisibility.PRIVATE},
            UserRole.LECTURER: {DocumentVisibility.PRIVATE, DocumentVisibility.SUBJECT},
            UserRole.ADMIN: set(DocumentVisibility),
        }
        if visibility not in allowed[user.role]:
            raise ForbiddenError("Your role cannot upload this visibility")
        if visibility == DocumentVisibility.SUBJECT and subject_id is None:
            raise DomainError("SUBJECT documents require subject_id")
        if visibility == DocumentVisibility.PRIVATE and subject_id is not None:
            raise DomainError("Personal PRIVATE documents must not have subject_id")
        if subject_id is not None and self.subjects.get(subject_id) is None:
            raise NotFoundError("Subject not found")
        if (
            visibility == DocumentVisibility.SUBJECT
            and subject_id is not None
            and not self.memberships.can_upload_subject_document(subject_id, user)
        ):
            raise ForbiddenError(
                "Bạn chưa được phân công phụ trách giảng dạy môn học có kiểm soát lớp học phần này."
            )

    def upload(
        self,
        stream: BinaryIO,
        file_name: str,
        content_type: str | None,
        visibility: DocumentVisibility,
        subject_id: UUID | None,
        user: User,
    ) -> Document:
        """Reuse the same owned original name and bytes in the same scope.

        ``last_upload_reused`` describes this request only. DocumentService is
        request-scoped; the flag is reset before every upload, including failures.
        """
        self.last_upload_reused = False
        self._validate_upload(user, visibility, subject_id)
        usage = UsageService(self.settings)
        with usage.upload_slot(user.id):
            return self._upload(stream, file_name, content_type, visibility, subject_id, user, usage)

    def _upload(
        self, stream: BinaryIO, file_name: str, content_type: str | None,
        visibility: DocumentVisibility, subject_id: UUID | None, user: User,
        usage: UsageService,
    ) -> Document:
        """Hash a bounded temporary upload before charging any new storage quota."""
        name = Path(file_name.replace("\\", "/")).name
        if (
            not name
            or len(name) > 255
            or Path(name).suffix.lower() not in {".pdf", ".doc", ".docx"}
            or any(ord(character) < 32 or ord(character) == 127 for character in name)
        ):
            raise DomainError("Only PDF, DOC and DOCX files with a valid filename are accepted")
        suffix = Path(name).suffix.lower()
        is_word = suffix in {".doc", ".docx"}
        if is_word and not self.settings.word_documents_enabled:
            raise DomainError("Máy chủ chưa bật tải tài liệu Word.")
        mime_type = {
            ".pdf": "application/pdf", ".doc": "application/msword",
            ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        }[suffix]
        if content_type not in (None, mime_type, "application/octet-stream"):
            if is_word:
                raise DomainError("Không thể đọc tài liệu Word. Hãy kiểm tra tệp DOC hoặc DOCX.")
            raise DomainError("Only PDF files are accepted")
        directory = self.settings.upload_directory.resolve()
        directory.mkdir(parents=True, exist_ok=True)
        path = directory / f"{uuid4()}{suffix}"
        total = 0
        digest = hashlib.sha256()
        try:
            with path.open("xb") as output:
                while block := stream.read(64 * 1024):
                    if not is_word and total == 0 and not block.startswith(b"%PDF-"):
                        raise DomainError("File content is not a PDF")
                    total += len(block)
                    if total > self.settings.max_upload_size_mb * 1024 * 1024:
                        raise DomainError(
                            f"{'Document' if is_word else 'PDF'} exceeds {self.settings.max_upload_size_mb} MB limit"
                        )
                    output.write(block)
                    digest.update(block)
            if total == 0:
                raise DomainError("Document file is empty" if is_word else "PDF file is empty")
            if is_word:
                try:
                    validate_word_file(path)
                except DomainError:
                    raise DomainError("Không thể đọc tài liệu Word. Hãy kiểm tra tệp DOC hoặc DOCX.") from None
            content_sha256 = digest.hexdigest()
            duplicate = self._find_duplicate(
                user, visibility, subject_id, content_sha256, total, mime_type, name
            )
            if duplicate is not None:
                # A repeated upload neither consumes quota nor resets a failed
                # processing job. Explicit retry remains a separate operation.
                self.repository.session.commit()
                path.unlink(missing_ok=True)
                self.last_upload_reused = True
                logger.info("Reused identical upload in the owner's document scope")
                return duplicate
            storage_room = usage.upload_room(self.repository.session, user.id)
            if storage_room is not None and total > storage_room:
                raise UsageLimitError(STORAGE_LIMIT_MESSAGE)
            document = self.repository.add(
                Document(
                    uploader_id=user.id,
                    subject_id=subject_id,
                    file_name=name,
                    stored_file_name=path.name,
                    file_path=str(path),
                    mime_type=mime_type,
                    file_size=total,
                    content_sha256=content_sha256,
                    visibility=visibility,
                    processing_status=DocumentProcessingStatus.UPLOADED,
                    processing_stage="QUEUED",
                    processing_attempts=0,
                )
            )
            self.repository.session.commit()
        except Exception:
            self.repository.session.rollback()
            path.unlink(missing_ok=True)
            raise
        if self.settings.background_document_processing:
            if self.notify_processing is not None:
                self.notify_processing()
        else:
            with document_lock(self.settings, document.id):
                process_document(
                    self.repository.session,
                    self.settings,
                    lambda: self.vector_store,
                    self.indexing_factory,
                    document.id,
                )
        return document

    def _find_duplicate(
        self, user: User, visibility: DocumentVisibility, subject_id: UUID | None,
        content_sha256: str, file_size: int, mime_type: str, file_name: str,
    ) -> Document | None:
        """Verify stored bytes before trusting a digest, including pre-migration rows."""
        candidates = self.repository.duplicate_candidates(
            uploader_id=user.id, visibility=visibility, subject_id=subject_id,
            content_sha256=content_sha256, file_size=file_size, mime_type=mime_type,
            file_name=file_name,
        )
        for candidate in candidates:
            try:
                original = self._safe_path(candidate.file_path)
                if not original.is_file() or original.stat().st_size != file_size:
                    continue
                digest = hashlib.sha256()
                read_bytes = 0
                with original.open("rb") as source:
                    while block := source.read(64 * 1024):
                        read_bytes += len(block)
                        if read_bytes > file_size:
                            break
                        digest.update(block)
                if read_bytes != file_size or digest.hexdigest() != content_sha256:
                    continue
            except (OSError, DomainError):
                # Missing, altered or unsafe originals cannot confirm a reuse.
                continue
            candidate.content_sha256 = content_sha256
            return candidate
        return None

    def content(self, document_id: UUID, user: User) -> DocumentContentResponse:
        """Preview the authorized Word positions captured when it was indexed.

        Legacy rows retain native-only extraction. A settings/model upgrade
        must never shift the positions of citations already saved in chat.
        """
        document = self.get(document_id, user)
        if Path(document.file_name).suffix.lower() not in {".doc", ".docx"}:
            raise DomainError("Chỉ tài liệu Word có nội dung theo đoạn.")
        if document.processing_status != DocumentProcessingStatus.READY:
            raise ConflictError("Tài liệu chưa sẵn sàng để xem nội dung.")
        path, current_digest = self._verified_original(document)
        try:
            structure: WordStructureSidecar | None = None
            if document.word_structure is not None and document.word_source_segments is None:
                raise DomainError("Word structure requires its frozen source snapshot")
            if document.word_source_segments is not None:
                if not document.content_sha256:
                    validate_word_file(path)
                segments = [
                    DocumentContentSegment.model_validate(segment)
                    for segment in document.word_source_segments
                ]
                if [segment.segment_number for segment in segments] != list(range(1, len(segments) + 1)):
                    raise DomainError("Invalid stored Word source positions")
            else:
                pages = WordDocumentLoader(
                    self.settings.model_copy(update={"ocr_enabled": False}),
                ).load(str(path), str(document_id))
                segments = [
                    DocumentContentSegment(segment_number=page.page_number, text=page.text)
                    for page in pages
                ]
            if document.word_structure is not None:
                structure = WordStructureSidecar.model_validate(document.word_structure)
                pages = [DocumentPage(
                    document_id=str(document_id), document_name=document.file_name,
                    page_number=segment.segment_number, text=segment.text,
                ) for segment in segments]
                validate_word_structure(
                    structure, pages, str(document_id), source_sha256=current_digest,
                )
        except (DocumentLoadError, DomainError, ValidationError, ValueError, TypeError, OSError):
            raise DomainError("Không thể đọc nội dung Word. Hãy tải tệp gốc hoặc thử lại sau.") from None
        return DocumentContentResponse(
            document_id=document.id,
            document_name=document.file_name,
            segments=segments,
            content_sha256=current_digest,
            structure=structure,
        )

    def retry(self, document_id: UUID, user: User) -> Document:
        """Only an owner or administrator can explicitly enqueue a failed PDF."""
        document = self.get(document_id, user)
        if user.role != UserRole.ADMIN and document.uploader_id != user.id:
            raise ForbiddenError("Only the uploader or ADMIN can retry this document")
        with document_lock(self.settings, document_id):
            document = self._reload_locked(document_id)
            if document.processing_status != DocumentProcessingStatus.FAILED:
                raise ConflictError("Only failed documents can be retried")
            document.processing_status = DocumentProcessingStatus.UPLOADED
            document.processing_stage = "QUEUED"
            document.processing_error = None
            self.repository.session.commit()
            if not self.settings.background_document_processing:
                process_document(
                    self.repository.session,
                    self.settings,
                    lambda: self.vector_store,
                    self.indexing_factory,
                    document_id,
                )
        if self.settings.background_document_processing and self.notify_processing is not None:
            self.notify_processing()
        return document

    def update_metadata(
        self,
        document_id: UUID,
        visibility: DocumentVisibility,
        subject_id: UUID | None,
        user: User,
    ) -> Document:
        """Update sharing scope and subject assignment without touching stored vectors."""
        document = self.get(document_id, user)
        if user.role != UserRole.ADMIN and document.uploader_id != user.id:
            raise ForbiddenError("Only the uploader or ADMIN can update this document")
        normalized_subject = None if visibility == DocumentVisibility.PRIVATE else subject_id
        self._validate_upload(user, visibility, normalized_subject)
        if (
            document.visibility == visibility
            and document.subject_id == normalized_subject
        ):
            return document
        session = self.repository.session
        document.visibility = visibility
        document.subject_id = normalized_subject
        document.updated_at = datetime.now(timezone.utc)
        if visibility == DocumentVisibility.PRIVATE:
            session.execute(
                update(Conversation)
                .where(
                    Conversation.document_id == document.id,
                    Conversation.user_id == document.uploader_id,
                    Conversation.scope == ConversationScope.DOCUMENT,
                )
                .values(scope=ConversationScope.PRIVATE_DOCUMENT, subject_id=None)
            )
        else:
            session.execute(
                update(Conversation)
                .where(
                    Conversation.document_id == document.id,
                    Conversation.user_id == document.uploader_id,
                    Conversation.scope == ConversationScope.PRIVATE_DOCUMENT,
                )
                .values(scope=ConversationScope.DOCUMENT, subject_id=normalized_subject)
            )
            session.execute(
                update(Conversation)
                .where(
                    Conversation.document_id == document.id,
                    Conversation.scope == ConversationScope.DOCUMENT,
                    Conversation.subject_id.is_not(None),
                )
                .values(subject_id=normalized_subject)
            )
        session.commit()
        session.refresh(document)
        return document

    def delete(self, document_id: UUID, user: User) -> None:
        """Persist recovery state before deleting vectors; retain the PDF until commit."""
        document = self.get(document_id, user)
        if user.role != UserRole.ADMIN and document.uploader_id != user.id:
            raise ForbiddenError("Only the uploader or ADMIN can delete this document")
        with document_lock(self.settings, document_id):
            document = self._reload_locked(document_id)
            self._delete_locked(document)

    def _reload_locked(self, document_id: UUID) -> Document:
        document = self.repository.session.get(Document, document_id, populate_existing=True)
        if document is None:
            raise NotFoundError("Document not found")
        return document

    def _delete_locked(self, document: Document) -> None:
        document_id = document.id
        path = self._safe_path(document.file_path)
        # A process crash or later database outage must never leave durable
        # READY metadata after destructive vector cleanup. Abort safely if this
        # marker cannot be committed before touching either backing store.
        document.processing_status = DocumentProcessingStatus.PROCESSING
        document.processing_stage = "CLEANUP"
        document.processing_error = None
        try:
            self.repository.session.commit()
        except Exception:
            self.repository.session.rollback()
            raise
        try:
            self.vector_store.delete_document(str(document_id))
            self.chunks.delete_document(document_id)
            self.repository.delete(document)
            self.repository.session.commit()
        except Exception:
            self.repository.session.rollback()
            restored = self.repository.get(document_id)
            if restored is not None:
                restored.processing_status = DocumentProcessingStatus.FAILED
                restored.processing_stage = "FAILED"
                restored.processing_error = (
                    "Document deletion did not complete. Retry deletion or processing."
                )
                self.repository.session.commit()
            raise
        # Keep the original PDF available throughout the recoverable portion of
        # deletion, including interruptions that bypass Exception handling.
        path.unlink(missing_ok=True)
