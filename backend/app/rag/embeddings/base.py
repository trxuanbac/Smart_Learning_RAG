"""Stable embedding abstraction independent of retrieval and vector storage."""

from abc import ABC, abstractmethod


class EmbeddingProvider(ABC):
    """Convert document texts and queries into vectors in the same embedding space."""

    @abstractmethod
    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        """Embed a non-empty list of nonblank texts, preserving input order."""

    @abstractmethod
    def embed_query(self, text: str) -> list[float]:
        """Embed a nonblank query into the same space as document embeddings."""

    @abstractmethod
    def get_dimension(self) -> int:
        """Return the positive number of components in each embedding vector."""
