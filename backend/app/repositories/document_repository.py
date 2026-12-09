"""SQL filters for document metadata and access-controlled list queries."""

from datetime import date, datetime, time, timedelta, timezone
from typing import Literal
from uuid import UUID
from sqlalchemy import func, or_, select
from app.core.enums import UserRole, DocumentVisibility, DocumentProcessingStatus
from app.models.document import Document
from app.models.user import User
from app.repositories.base import BaseRepository


class DocumentRepository(BaseRepository[Document]):
    model = Document

    def duplicate_candidates(
        self, *, uploader_id: UUID, visibility: DocumentVisibility,
        subject_id: UUID | None, content_sha256: str, file_size: int, mime_type: str,
        file_name: str,
    ) -> list[Document]:
        """Match owner, scope and original basename; check legacy digests lazily."""
        return list(self.session.scalars(
            select(Document).where(
                Document.uploader_id == uploader_id,
                Document.visibility == visibility,
                Document.subject_id == subject_id,
                Document.file_size == file_size,
                Document.mime_type == mime_type,
                Document.file_name == file_name,
                or_(Document.content_sha256 == content_sha256, Document.content_sha256.is_(None)),
            ).order_by(Document.created_at, Document.id)
        ))

    def pending_ids(self, limit: int = 20) -> list[UUID]:
        """Durable queue: terminal documents are never selected for recovery."""
        return list(
            self.session.scalars(
                select(Document.id)
                .where(
                    Document.processing_status.in_(
                        [
                            DocumentProcessingStatus.UPLOADED,
                            DocumentProcessingStatus.PROCESSING,
                        ]
                    )
                )
                .order_by(Document.created_at, Document.id)
                .limit(limit)
            )
        )

    def list_accessible(
        self,
        user: User,
        *,
        subject_id: UUID | None = None,
        visibility: DocumentVisibility | None = None,
        processing_status: DocumentProcessingStatus | None = None,
        uploader_id: UUID | None = None,
        offset: int = 0,
        limit: int | None = 100,
        q: str | None = None,
        shared_only: bool = False,
        file_type: Literal["PDF", "DOC", "DOCX"] | None = None,
        date_from: date | None = None,
        date_to: date | None = None,
        blocked_subject_ids: set[UUID] | None = None,
    ) -> list[Document]:
        query = self._accessible_query(
            user,
            subject_id=subject_id,
            visibility=visibility,
            processing_status=processing_status,
            uploader_id=uploader_id,
            q=q,
            shared_only=shared_only,
            file_type=file_type,
            date_from=date_from,
            date_to=date_to,
            blocked_subject_ids=blocked_subject_ids,
        )
        query = query.order_by(Document.created_at.desc(), Document.id).offset(offset)
        if limit is not None:
            query = query.limit(limit)
        return list(self.session.scalars(query))

    @staticmethod
    def _accessible_query(
        user: User,
        *,
        subject_id: UUID | None = None,
        visibility: DocumentVisibility | None = None,
        processing_status: DocumentProcessingStatus | None = None,
        uploader_id: UUID | None = None,
        q: str | None = None,
        shared_only: bool = False,
        file_type: Literal["PDF", "DOC", "DOCX"] | None = None,
        date_from: date | None = None,
        date_to: date | None = None,
        blocked_subject_ids: set[UUID] | None = None,
    ):
        query = select(Document)
        if user.role != UserRole.ADMIN:
            query = query.where(
                or_(
                    Document.visibility != DocumentVisibility.PRIVATE,
                    Document.uploader_id == user.id,
                )
            )
            if blocked_subject_ids:
                query = query.where(
                    or_(
                        Document.visibility != DocumentVisibility.SUBJECT,
                        Document.uploader_id == user.id,
                        Document.subject_id.is_(None),
                        Document.subject_id.notin_(blocked_subject_ids),
                    )
                )
        for field, value in (
            (Document.subject_id, subject_id),
            (Document.visibility, visibility),
            (Document.processing_status, processing_status),
            (Document.uploader_id, uploader_id),
        ):
            if value is not None:
                query = query.where(field == value)
        if q:
            query = query.where(Document.file_name.icontains(q, autoescape=True, escape="\\"))
        if shared_only:
            query = query.where(Document.visibility.in_([
                DocumentVisibility.PUBLIC, DocumentVisibility.SUBJECT,
            ]))
        if file_type is not None:
            query = query.where(func.lower(Document.file_name).endswith(f".{file_type.lower()}"))
        vietnam = timezone(timedelta(hours=7))
        if date_from is not None:
            start = datetime.combine(date_from, time.min, vietnam).astimezone(timezone.utc)
            query = query.where(Document.created_at >= start)
        if date_to is not None:
            end = datetime.combine(date_to, time.min, vietnam).astimezone(timezone.utc) + timedelta(days=1)
            query = query.where(Document.created_at < end)
        return query

    def count_accessible(self, user: User, **filters: object) -> int:
        query = self._accessible_query(user, **filters)
        return self.session.scalar(select(func.count()).select_from(query.subquery())) or 0

    @staticmethod
    def _private_owners_query(*, q: str | None = None, include_empty: bool = False):
        totals = (
            select(
                Document.uploader_id,
                func.count(Document.id).label("document_count"),
                func.sum(Document.file_size).label("storage_bytes"),
            )
            .where(Document.visibility == DocumentVisibility.PRIVATE)
            .group_by(Document.uploader_id)
            .subquery()
        )
        query = select(
            User.id.label("uploader_id"), User.full_name, User.email, User.role, User.is_active,
            func.coalesce(totals.c.document_count, 0).label("document_count"),
            func.coalesce(totals.c.storage_bytes, 0).label("storage_bytes"),
        ).join(totals, totals.c.uploader_id == User.id, isouter=include_empty)
        if q:
            query = query.where(or_(
                User.full_name.icontains(q, autoescape=True, escape="\\"),
                User.email.icontains(q, autoescape=True, escape="\\"),
            ))
        return query

    def list_private_owners(self, *, q: str | None = None, offset: int = 0, limit: int = 20):
        query = self._private_owners_query(q=q).order_by(User.full_name, User.email, User.id)
        return list(self.session.execute(query.offset(offset).limit(limit)).mappings())

    def count_private_owners(self, q: str | None = None) -> int:
        query = self._private_owners_query(q=q)
        return self.session.scalar(select(func.count()).select_from(query.subquery())) or 0

    def get_private_owner(self, uploader_id: UUID):
        query = self._private_owners_query(include_empty=True).where(User.id == uploader_id)
        return self.session.execute(query).mappings().one_or_none()
