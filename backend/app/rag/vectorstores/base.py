"""Vector-store abstraction using only shared RAG domain objects."""

from abc import ABC, abstractmethod

from app.rag.schemas import DocumentChunk, RetrievedChunk


class VectorStore(ABC):
    """Store precomputed chunk vectors and return source-aware search results."""

    @abstractmethod
    def add_chunks(
        self, chunks: list[DocumentChunk], embeddings: list[list[float]],
    ) -> None:
        """Store aligned chunks and vectors, updating existing chunk IDs."""

    @abstractmethod
    def search(
        self, query_embedding: list[float], top_k: int,
        document_ids: list[str] | None = None,
    ) -> list[RetrievedChunk]:
        """Return ranked matches whose score increases with relevance.

        None searches every document; an empty document ID list matches nothing.
        """

    @abstractmethod
    def delete_document(self, document_id: str) -> None:
        """Remove all chunks for one document, doing nothing if it is absent."""

    @abstractmethod
    def clear(self) -> None:
        """Remove this store's chunks without touching unrelated collections."""
