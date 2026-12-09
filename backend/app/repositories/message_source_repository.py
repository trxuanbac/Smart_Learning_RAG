"""Source links joined with authoritative document/chunk metadata."""

from uuid import UUID
from sqlalchemy import select
from app.models.message_source import MessageSource
from app.models.document import Document
from app.models.document_chunk import DocumentChunk
from app.repositories.base import BaseRepository


class MessageSourceRepository(BaseRepository[MessageSource]):
    model = MessageSource

    def list_with_metadata(
        self, message_id: UUID
    ) -> list[tuple[MessageSource, Document, DocumentChunk | None]]:
        query = (
            select(MessageSource, Document, DocumentChunk)
            .join(Document, MessageSource.document_id == Document.id)
            .outerjoin(
                DocumentChunk, MessageSource.document_chunk_id == DocumentChunk.id
            )
            .where(MessageSource.message_id == message_id)
            .order_by(MessageSource.created_at, MessageSource.id)
        )
        return [tuple(row) for row in self.session.execute(query)]
