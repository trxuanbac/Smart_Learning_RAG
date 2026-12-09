"""Observe indexed chunks without changing the existing indexing interface."""

from app.rag.schemas import DocumentChunk, RetrievedChunk
from app.rag.vectorstores.base import VectorStore


class IndexingVectorStore(VectorStore):
    """Delegate vectors and capture the exact chunks written for SQL metadata."""

    def __init__(self, delegate: VectorStore, document_name: str) -> None:
        self.delegate = delegate
        self.document_name = document_name
        self.chunks: list[DocumentChunk] = []

    def add_chunks(
        self, chunks: list[DocumentChunk], embeddings: list[list[float]]
    ) -> None:
        named_chunks = [
            chunk.model_copy(update={"document_name": self.document_name})
            for chunk in chunks
        ]
        self.delegate.add_chunks(named_chunks, embeddings)
        self.chunks.extend(named_chunks)

    def search(
        self,
        query_embedding: list[float],
        top_k: int,
        document_ids: list[str] | None = None,
    ) -> list[RetrievedChunk]:
        return self.delegate.search(query_embedding, top_k, document_ids)

    def delete_document(self, document_id: str) -> None:
        self.delegate.delete_document(document_id)

    def clear(self) -> None:
        self.delegate.clear()
