"""Sentence-transformers adapter with batched, L2-normalized embeddings."""

from __future__ import annotations

from collections import OrderedDict
import logging
from math import isfinite
from threading import Lock
from typing import TYPE_CHECKING

from app.core.config import Settings, get_settings
from app.core.exceptions import EmbeddingError
from app.rag.embeddings.base import EmbeddingProvider

if TYPE_CHECKING:
    from sentence_transformers import SentenceTransformer

logger = logging.getLogger(__name__)
_MAX_QUERY_CACHE_SIZE = 128


class SentenceTransformerEmbeddingProvider(EmbeddingProvider):
    """Load the configured model on first use and return plain Python vectors."""

    def __init__(self, settings: Settings | None = None) -> None:
        """Read model configuration without importing or loading the model yet."""
        self._settings = settings if settings is not None else get_settings()
        self._model: SentenceTransformer | None = None
        self._dimension = 0
        self._query_cache: OrderedDict[str, tuple[float, ...]] = OrderedDict()
        self._cache_lock = Lock()

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        """Embed texts in batches; reject empty input before loading any model."""
        if not isinstance(texts, list) or not texts:
            raise ValueError("texts must be a non-empty list of nonblank strings")
        for index, text in enumerate(texts):
            if not isinstance(text, str) or not text.strip():
                raise ValueError(f"texts[{index}] must be a nonblank string")
        return self._encode(texts)

    def embed_query(self, text: str) -> list[float]:
        """Embed one query with the same model and normalization as documents."""
        if not isinstance(text, str) or not text.strip():
            raise ValueError("text must be a nonblank string")
        with self._cache_lock:
            cached = self._query_cache.get(text)
            if cached is not None:
                self._query_cache.move_to_end(text)
                return list(cached)
        vector = self._encode([text])[0]
        with self._cache_lock:
            self._query_cache[text] = tuple(vector)
            self._query_cache.move_to_end(text)
            while len(self._query_cache) > _MAX_QUERY_CACHE_SIZE:
                self._query_cache.popitem(last=False)
        return vector

    def get_dimension(self) -> int:
        """Read the output dimension from the model, loading it if necessary."""
        self._get_model()
        return self._dimension

    def _get_model(self) -> SentenceTransformer:
        """Load and retain one model per provider instance."""
        if self._model is None:
            logger.info("Loading embedding model %s", self._settings.embedding_model_name)
            try:
                from sentence_transformers import SentenceTransformer

                model = SentenceTransformer(
                    self._settings.embedding_model_name,
                    cache_folder=str(self._settings.embedding_cache_dir),
                )
                # Recent versions renamed the dimension accessor; support the
                # older versions allowed by requirements.txt as well.
                dimension_getter = getattr(model, "get_embedding_dimension", None)
                dimension = (
                    dimension_getter() if dimension_getter is not None
                    else model.get_sentence_embedding_dimension()
                )
            except Exception as exc:
                raise EmbeddingError(
                    f"Unable to load embedding model: {self._settings.embedding_model_name}"
                ) from exc
            if not isinstance(dimension, int) or dimension <= 0:
                raise EmbeddingError("Embedding model must declare a positive vector dimension")
            self._dimension = dimension
            self._model = model
            logger.info("Loaded embedding model: dimension=%d", dimension)
        return self._model

    def _encode(self, texts: list[str]) -> list[list[float]]:
        """Batch encode and validate vectors without logging input text."""
        model = self._get_model()
        try:
            encoded = model.encode(
                texts,
                batch_size=self._settings.embedding_batch_size,
                normalize_embeddings=True,
                convert_to_numpy=True,
                show_progress_bar=False,
            )
        except Exception as exc:
            raise EmbeddingError("Embedding model failed to encode input texts") from exc
        if encoded.shape != (len(texts), self._dimension):
            raise EmbeddingError("Embedding model returned an unexpected vector dimension or count")
        vectors: list[list[float]] = encoded.tolist()
        for vector in vectors:
            if not all(isfinite(value) for value in vector):
                raise EmbeddingError("Embedding model returned non-finite vector values")
            if not any(vector):
                raise EmbeddingError("Embedding model returned a zero vector")
        logger.info(
            "Embedded texts=%d dimension=%d batch_size=%d normalized=True",
            len(texts), self._dimension, self._settings.embedding_batch_size,
        )
        return vectors
