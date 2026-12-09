"""Retrieve source chunks through the embedding and vector-store interfaces."""

import logging
from math import isfinite

from app.core.exceptions import VectorStoreError
from app.rag.embeddings.base import EmbeddingProvider
from app.rag.lexical import LexicalSearchStore, reciprocal_rank_fusion
from app.rag.schemas import RetrievedChunk
from app.rag.vectorstores.base import VectorStore

logger = logging.getLogger(__name__)


class Retriever:
    """Embed questions, retrieve chunks and apply an optional similarity floor."""

    def __init__(
        self, embedding_provider: EmbeddingProvider, vector_store: VectorStore, *,
        hybrid_enabled: bool = False, lexical_max_chunks: int = 5000,
    ) -> None:
        """Accept providers without selecting a model or concrete storage backend."""
        if not isinstance(hybrid_enabled, bool):
            raise ValueError("hybrid_enabled must be a boolean")
        if isinstance(lexical_max_chunks, bool) or not isinstance(lexical_max_chunks, int) or lexical_max_chunks <= 0:
            raise ValueError("lexical_max_chunks must be a positive integer")
        self._embedding_provider = embedding_provider
        self._vector_store = vector_store
        self._hybrid_enabled = hybrid_enabled
        self._lexical_max_chunks = lexical_max_chunks

    def retrieve(
        self,
        question: str,
        top_k: int = 5,
        document_ids: list[str] | None = None,
        score_threshold: float | None = None,
    ) -> list[RetrievedChunk]:
        """Return matching chunks with consecutive ranks from one.

        A threshold is inclusive: score >= score_threshold. Filtering happens
        after selecting top_k results and can return fewer than top_k results.
        Opt-in hybrid ordering uses vector/lexical rank fusion, but every score
        remains cosine similarity. Vector-only behavior is the default.
        Dependency failures propagate instead of being presented as no matches.
        """
        if not isinstance(question, str) or not question.strip():
            raise ValueError("question must be a nonblank string")
        if isinstance(top_k, bool) or not isinstance(top_k, int) or top_k <= 0:
            raise ValueError("top_k must be a positive integer")
        if score_threshold is not None and (
            isinstance(score_threshold, bool)
            or not isinstance(score_threshold, (int, float))
            or not isfinite(score_threshold)
        ):
            raise ValueError("score_threshold must be a finite number or None")
        if document_ids == []:
            return []
        if self._hybrid_enabled and not isinstance(self._vector_store, LexicalSearchStore):
            raise VectorStoreError("Hybrid retrieval requires a lexical search capability")

        query_embedding = self._embedding_provider.embed_query(question)
        candidate_count = max(20, top_k * 4) if self._hybrid_enabled else top_k
        candidates = self._vector_store.search(
            query_embedding=query_embedding, top_k=candidate_count, document_ids=document_ids,
        )
        if self._hybrid_enabled and isinstance(self._vector_store, LexicalSearchStore):
            lexical_candidates = self._vector_store.search_lexical(
                question=question, query_embedding=query_embedding, top_k=candidate_count,
                document_ids=document_ids, max_chunks=self._lexical_max_chunks,
            )
            candidates = reciprocal_rank_fusion(candidates, lexical_candidates)[:top_k]
        kept = [
            chunk for chunk in candidates
            if (document_ids is None or chunk.document_id in document_ids)
            and (score_threshold is None or chunk.score >= score_threshold)
        ]
        results = [
            chunk.model_copy(update={"rank": rank})
            for rank, chunk in enumerate(kept, start=1)
        ]
        logger.info(
            "Retrieved candidates=%d matches=%d top_k=%d",
            len(candidates), len(results), top_k,
        )
        return results
