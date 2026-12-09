"""Persistent Chroma adapter with explicit cosine similarity semantics."""

from collections import OrderedDict
import logging
from math import fsum, isfinite, sqrt
from threading import Lock

import chromadb
from chromadb.api.models.Collection import Collection
from chromadb.api.types import Where
from chromadb.config import Settings as ChromaSettings

from app.core.config import Settings, get_settings
from app.core.exceptions import VectorStoreError
from app.rag.lexical import rank_lexical
from app.rag.schemas import DocumentChunk, RetrievedChunk
from app.rag.vectorstores.base import VectorStore

logger = logging.getLogger(__name__)
_COLLECTION_NAME = "document_chunks"
_PATH_REVISIONS: dict[str, int] = {}
_REVISION_LOCK = Lock()
_MAX_LEXICAL_SCOPE_CACHE = 16


def _bump_path_revision(path: str) -> None:
    with _REVISION_LOCK:
        _PATH_REVISIONS[path] = _PATH_REVISIONS.get(path, 0) + 1


def _get_path_revision(path: str) -> int:
    with _REVISION_LOCK:
        return _PATH_REVISIONS.get(path, 0)


class ChromaVectorStore(VectorStore):
    """Store supplied embeddings in the fixed document_chunks cosine collection."""

    def __init__(self, settings: Settings | None = None) -> None:
        """Open local persistent storage without registering an embedding model."""
        configuration = settings if settings is not None else get_settings()
        self._persist_key = str(configuration.chroma_persist_directory.resolve())
        self._lexical_cache: OrderedDict[
            tuple[int, str, int, tuple[str, ...] | None],
            tuple[list[DocumentChunk], list[list[float]], list[float]],
        ] = OrderedDict()
        self._lexical_cache_lock = Lock()
        try:
            self._client = chromadb.PersistentClient(
                path=str(configuration.chroma_persist_directory),
                settings=ChromaSettings(anonymized_telemetry=False),
            )
        except Exception as exc:
            raise VectorStoreError("Unable to open persistent Chroma storage") from exc
        self._get_collection()
        logger.info("Opened Chroma collection %s", _COLLECTION_NAME)

    def add_chunks(
        self, chunks: list[DocumentChunk], embeddings: list[list[float]],
    ) -> None:
        """Validate aligned vectors and upsert chunks in Chroma-sized batches."""
        if len(chunks) != len(embeddings):
            raise ValueError("chunks and embeddings must have the same length")
        if not chunks:
            return
        ids = [chunk.chunk_id for chunk in chunks]
        if len(set(ids)) != len(ids):
            raise ValueError("chunk_id values must be unique within one add_chunks call")
        for vector in embeddings:
            self._validate_vector(vector)
        dimension = len(embeddings[0])
        if any(len(vector) != dimension for vector in embeddings):
            raise ValueError("All embeddings must have the same dimension")

        metadatas = [
            chunk.model_dump(include={"chunk_id", "document_id", "document_name", "page_number", "chunk_index"})
            for chunk in chunks
        ]
        documents = [chunk.text for chunk in chunks]
        collection = self._get_collection()
        try:
            batch_size = self._client.get_max_batch_size()
            for start in range(0, len(chunks), batch_size):
                end = start + batch_size
                collection.upsert(
                    ids=ids[start:end], embeddings=embeddings[start:end],
                    metadatas=metadatas[start:end], documents=documents[start:end],
                )
        except Exception as exc:
            raise VectorStoreError("Unable to add chunks to Chroma; check embedding dimensions") from exc
        _bump_path_revision(self._persist_key)
        with self._lexical_cache_lock:
            self._lexical_cache.clear()
        logger.info("Upserted chunks=%d dimension=%d", len(chunks), dimension)

    def search(
        self, query_embedding: list[float], top_k: int,
        document_ids: list[str] | None = None,
    ) -> list[RetrievedChunk]:
        """Return cosine similarities (1 - distance), ranked from one.

        Scores lie in [-1, 1]; higher is more relevant, not a probability.
        None searches all documents; an empty document_ids list returns no hits.
        """
        self._validate_vector(query_embedding)
        if isinstance(top_k, bool) or not isinstance(top_k, int) or top_k <= 0:
            raise ValueError("top_k must be a positive integer")
        if document_ids is not None:
            if not isinstance(document_ids, list) or any(not isinstance(value, str) for value in document_ids):
                raise ValueError("document_ids must be a list of strings or None")
            if not document_ids:
                return []
        where: Where | None = (
            {"document_id": {"$in": document_ids}} if document_ids is not None else None
        )
        collection = self._get_collection()
        try:
            count = collection.count()
            if count == 0:
                return []
            result = collection.query(
                query_embeddings=[query_embedding], n_results=min(top_k, count),
                where=where, include=["metadatas", "documents", "distances"],
            )
            if result["metadatas"] is None or result["documents"] is None or result["distances"] is None:
                raise VectorStoreError("Chroma search returned incomplete chunk data")
            chunks: list[RetrievedChunk] = []
            rows = zip(
                result["ids"][0], result["metadatas"][0],
                result["documents"][0], result["distances"][0], strict=True,
            )
            for rank, (chunk_id, metadata, text, distance) in enumerate(rows, start=1):
                if metadata is None or metadata.get("chunk_id") != chunk_id or not isfinite(distance):
                    raise VectorStoreError("Chroma search returned invalid metadata or distance")
                # Cosine distance = 1 - cosine similarity. Clamp roundoff only.
                score = max(-1.0, min(1.0, 1.0 - float(distance)))
                chunks.append(RetrievedChunk(**metadata, text=text, score=score, rank=rank))
        except VectorStoreError:
            raise
        except Exception as exc:
            raise VectorStoreError("Unable to search Chroma; check query dimension and stored data") from exc
        logger.info("Searched Chroma: requested=%d returned=%d", top_k, len(chunks))
        return chunks

    def search_lexical(
        self, question: str, query_embedding: list[float], top_k: int,
        document_ids: list[str] | None = None, *, max_chunks: int = 5000,
    ) -> list[RetrievedChunk]:
        """BM25-rank a bounded authorized corpus, returning actual cosine scores.

        The bound applies after document filtering. An oversized corpus fails
        explicitly instead of scanning only a prefix and hiding missing terms.
        No additional persistent index or embedding model is created.
        """
        if not isinstance(question, str) or not question.strip():
            raise ValueError("question must be a nonblank string")
        self._validate_vector(query_embedding)
        for name, value in (("top_k", top_k), ("max_chunks", max_chunks)):
            if isinstance(value, bool) or not isinstance(value, int) or value <= 0:
                raise ValueError(f"{name} must be a positive integer")
        if document_ids is not None:
            if not isinstance(document_ids, list) or any(not isinstance(value, str) for value in document_ids):
                raise ValueError("document_ids must be a list of strings or None")
            if not document_ids:
                return []
        where: Where | None = (
            {"document_id": {"$in": document_ids}} if document_ids is not None else None
        )
        collection = self._get_collection()
        scope_key = tuple(sorted(set(document_ids))) if document_ids is not None else None
        try:
            revision = _get_path_revision(self._persist_key)
            cache_key = (revision, str(collection.id), collection.count(), scope_key)
            cached_entry = None
            with self._lexical_cache_lock:
                cached = self._lexical_cache.get(cache_key)
                if cached is not None and len(cached[0]) <= max_chunks:
                    self._lexical_cache.move_to_end(cache_key)
                    cached_entry = cached
            if cached_entry is not None:
                chunks, embeddings, norms = cached_entry
                if embeddings and len(embeddings[0]) != len(query_embedding):
                    raise VectorStoreError("Chroma lexical search query dimension differs from stored vectors")
                scanned_count = len(chunks)
            else:
                stored = collection.get(
                    where=where, limit=max_chunks + 1, include=["metadatas", "documents", "embeddings"],
                )
                if len(stored["ids"]) > max_chunks:
                    raise VectorStoreError(
                        f"Lexical search scope exceeds the configured limit of {max_chunks} chunks; "
                        "narrow document_ids or increase RAG_LEXICAL_MAX_CHUNKS",
                    )
                if not stored["ids"]:
                    return []
                if stored["metadatas"] is None or stored["documents"] is None or stored["embeddings"] is None:
                    raise VectorStoreError("Chroma lexical search returned incomplete chunk data")
                # Explicit ID order makes lexical ties repeatable across Chroma reads.
                rows = sorted(zip(
                    stored["ids"], stored["metadatas"], stored["documents"],
                    stored["embeddings"], strict=True,
                ), key=lambda row: row[0])
                chunks = []
                embeddings = []
                norms: list[float] = []
                for chunk_id, metadata, text, embedding in rows:
                    if metadata is None or metadata.get("chunk_id") != chunk_id:
                        raise VectorStoreError("Chroma lexical search returned invalid metadata")
                    chunk = DocumentChunk(**metadata, text=text)
                    if document_ids is not None and chunk.document_id not in document_ids:
                        raise VectorStoreError("Chroma lexical search returned an out-of-scope chunk")
                    vector = [float(value) for value in embedding]
                    self._validate_vector(vector)
                    if len(vector) != len(query_embedding):
                        raise VectorStoreError("Chroma lexical search query dimension differs from stored vectors")
                    chunks.append(chunk)
                    embeddings.append(vector)
                    norms.append(sqrt(fsum(value * value for value in vector)))
                scanned_count = len(rows)
                with self._lexical_cache_lock:
                    self._lexical_cache[cache_key] = (chunks, embeddings, norms)
                    while len(self._lexical_cache) > _MAX_LEXICAL_SCOPE_CACHE:
                        self._lexical_cache.popitem(last=False)
            if not chunks:
                return []
            query_norm = sqrt(fsum(value * value for value in query_embedding))
            matches: list[RetrievedChunk] = []
            for rank, index in enumerate(rank_lexical(question, [chunk.text for chunk in chunks])[:top_k], start=1):
                vector = embeddings[index]
                vector_norm = norms[index]
                score = fsum(
                    query * stored_value for query, stored_value in zip(query_embedding, vector, strict=True)
                ) / (query_norm * vector_norm)
                if not isfinite(score):
                    raise VectorStoreError("Chroma lexical search produced a nonfinite cosine score")
                matches.append(RetrievedChunk(
                    **chunks[index].model_dump(), score=max(-1.0, min(1.0, score)), rank=rank,
                ))
        except VectorStoreError:
            raise
        except Exception as exc:
            raise VectorStoreError("Unable to perform lexical search; check query dimension and stored data") from exc
        logger.info("Lexical search: scanned=%d returned=%d", scanned_count, len(matches))
        return matches

    def delete_document(self, document_id: str) -> None:
        """Delete only chunks with the given document_id; repeated deletion is safe."""
        collection = self._get_collection()
        try:
            collection.delete(where={"document_id": document_id})
        except Exception as exc:
            raise VectorStoreError("Unable to delete document chunks from Chroma") from exc
        _bump_path_revision(self._persist_key)
        with self._lexical_cache_lock:
            self._lexical_cache.clear()
        logger.info("Deleted chunks for document_id=%s", document_id)

    def clear(self) -> None:
        """Recreate only document_chunks, clearing vectors and its dimension lock."""
        try:
            self._client.delete_collection(_COLLECTION_NAME)
        except Exception as exc:
            raise VectorStoreError("Unable to clear Chroma collection document_chunks") from exc
        _bump_path_revision(self._persist_key)
        with self._lexical_cache_lock:
            self._lexical_cache.clear()
        self._get_collection()
        logger.info("Cleared Chroma collection %s", _COLLECTION_NAME)

    def _get_collection(self) -> Collection:
        """Refresh the handle so other instances still work after clear()."""
        try:
            collection = self._client.get_or_create_collection(
                name=_COLLECTION_NAME, embedding_function=None,
                configuration={"hnsw": {"space": "cosine"}},
            )
        except Exception as exc:
            raise VectorStoreError("Unable to open Chroma collection document_chunks") from exc
        hnsw = collection.configuration.get("hnsw")
        if not isinstance(hnsw, dict) or hnsw.get("space") != "cosine":
            raise VectorStoreError("Collection document_chunks must use cosine distance")
        return collection

    @staticmethod
    def _validate_vector(vector: list[float]) -> None:
        """Reject empty, nonnumeric, nonfinite and zero vectors for cosine search."""
        if not isinstance(vector, list) or not vector:
            raise ValueError("Embedding vector must be a non-empty list")
        if any(
            isinstance(value, bool) or not isinstance(value, (int, float)) or not isfinite(value)
            for value in vector
        ):
            raise ValueError("Embedding vector values must be finite numbers")
        if not any(vector):
            raise ValueError("Embedding vector must be nonzero for cosine similarity")
