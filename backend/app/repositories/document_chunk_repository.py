"""Chunk metadata persistence without embedding vectors."""

from uuid import UUID
from sqlalchemy import delete, select
from app.models.document_chunk import DocumentChunk
from app.repositories.base import BaseRepository


class DocumentChunkRepository(BaseRepository[DocumentChunk]):
    model = DocumentChunk

    def get_by_chunk_id(self, chunk_id: str) -> DocumentChunk | None:
        return self.session.scalar(
            select(DocumentChunk).where(DocumentChunk.chunk_id == chunk_id)
        )

    def list_for_document(self, document_id: UUID) -> list[DocumentChunk]:
        return list(
            self.session.scalars(
                select(DocumentChunk)
                .where(DocumentChunk.document_id == document_id)
                .order_by(DocumentChunk.chunk_index)
            )
        )

    def delete_document(self, document_id: UUID) -> None:
        self.session.execute(
            delete(DocumentChunk).where(DocumentChunk.document_id == document_id)
        )
