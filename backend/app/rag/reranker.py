"""Second-stage reranking for Hybrid (Vector + BM25 + RRF) academic retrieval."""

from __future__ import annotations

from collections import Counter
from math import exp, log
from pathlib import Path
import re
from threading import Lock
from typing import Any, Protocol, runtime_checkable
import unicodedata

from app.core.config import Settings
from app.rag.heading_context import extract_heading_prefix
from app.rag.schemas import RetrievedChunk

_TOKEN_RE = re.compile(r"(?:--?|\.)?\w+(?:(?:::|[-./])\w+)*(?:\+\+|#)?")
_TECH_TOKEN_RE = re.compile(
    r"(?:--?[A-Za-z0-9][\w-]*|\b[A-Z]{2,}[A-Z0-9_./+-]*\b|\b\w*(?:\d+|[_./:#+])\w*\b)"
)

# Light bilingual function-word set used only to focus IDF coverage on domain terms.
_STOP_PARTICLES = frozenset(
    {
        "là",
        "gì",
        "của",
        "và",
        "có",
        "trong",
        "cho",
        "với",
        "các",
        "những",
        "một",
        "được",
        "này",
        "đó",
        "như",
        "thế",
        "nào",
        "khi",
        "về",
        "từ",
        "theo",
        "hay",
        "hoặc",
        "the",
        "is",
        "are",
        "of",
        "in",
        "to",
        "and",
        "for",
        "on",
        "with",
        "what",
        "how",
        "a",
        "an",
    }
)


@runtime_checkable
class Reranker(Protocol):
    """Protocol compatible with both RAGService and ComparisonReranker."""

    def rerank(
        self,
        question: str,
        chunks: list[RetrievedChunk],
        top_n: int | None = None,
    ) -> list[RetrievedChunk]:
        """Order candidate chunks by query relevance without inventing sources."""
        ...


def _normalize_tokens(text: str) -> list[str]:
    normalized = unicodedata.normalize("NFC", text).casefold()
    return _TOKEN_RE.findall(normalized)


def _tech_tokens(text: str) -> set[str]:
    normalized = unicodedata.normalize("NFC", text)
    return {tok.casefold() for tok in _TECH_TOKEN_RE.findall(normalized) if len(tok) >= 2}


def _validate_top_n(top_n: int | None, default_len: int) -> int:
    if top_n is None:
        return default_len
    if isinstance(top_n, bool) or not isinstance(top_n, int) or top_n < 1:
        raise ValueError("top_n must be a positive integer")
    return min(top_n, default_len)


def _sigmoid(value: float) -> float:
    if value >= 0:
        z = exp(-min(value, 60.0))
        return 1.0 / (1.0 + z)
    z = exp(max(value, -60.0))
    return z / (1.0 + z)


class HybridAcademicReranker:
    """Deterministic local second-stage reranker for Vietnamese & English courseware.

    Combines semantic cosine prior, RRF rank consensus, candidate-pool IDF lexical
    saturation, contiguous phrase/bigram continuity, technical symbol matching, and
    chapter/section heading breadcrumb alignment.
    """

    def __init__(self, *, preserve_cosine_score: bool = True) -> None:
        self._preserve_cosine_score = preserve_cosine_score

    def score_candidates(self, question: str, chunks: list[RetrievedChunk]) -> list[float]:
        """Return calibrated [0.0, 1.0] relevance scores aligned with `chunks`."""
        if not chunks:
            return []
        q_seq = _normalize_tokens(question)
        if not q_seq:
            return [max(0.0, min(1.0, chunk.score)) for chunk in chunks]

        content_terms = [tok for tok in dict.fromkeys(q_seq) if tok not in _STOP_PARTICLES]
        query_terms = content_terms or list(dict.fromkeys(q_seq))
        q_bigrams = set(zip(q_seq, q_seq[1:])) if len(q_seq) >= 2 else set()
        q_tech = _tech_tokens(question)

        doc_freqs_list: list[Counter[str]] = []
        doc_bigrams_list: list[set[tuple[str, str]]] = []
        doc_heading_tokens: list[set[str]] = []
        doc_tech_list: list[set[str]] = []

        for chunk in chunks:
            tokens = _normalize_tokens(chunk.text)
            doc_freqs_list.append(Counter(tokens))
            doc_bigrams_list.append(set(zip(tokens, tokens[1:])) if len(tokens) >= 2 else set())
            heading = extract_heading_prefix(chunk.text)
            doc_heading_tokens.append(set(_normalize_tokens(heading)) if heading else set())
            doc_tech_list.append(_tech_tokens(chunk.text))

        pool_size = len(chunks)
        df = Counter(
            term for freq in doc_freqs_list for term in query_terms if freq[term] > 0
        )
        idf = {
            term: log(1.0 + (pool_size - df[term] + 0.5) / (df[term] + 0.5)) + 0.35
            for term in query_terms
        }
        total_idf = sum(idf.values()) or 1.0

        scores: list[float] = []
        for idx, chunk in enumerate(chunks):
            cosine_prior = max(0.0, min(1.0, float(chunk.score)))
            rank_prior = 1.0 / (1.0 + idx * 0.15)

            freq = doc_freqs_list[idx]
            saturated_idf = sum(
                idf[term] * min(1.0, 0.72 + 0.28 * min(freq[term], 3) / 3.0)
                for term in query_terms
                if freq[term] > 0
            )
            idf_coverage = saturated_idf / total_idf

            bigram_cov = (
                len(q_bigrams & doc_bigrams_list[idx]) / len(q_bigrams)
                if q_bigrams
                else 0.0
            )
            tech_cov = (
                len(q_tech & doc_tech_list[idx]) / len(q_tech)
                if q_tech
                else 0.0
            )
            heading_tokens = doc_heading_tokens[idx]
            heading_cov = (
                sum(idf[t] for t in query_terms if t in heading_tokens) / total_idf
                if heading_tokens
                else 0.0
            )

            raw = (
                0.42 * cosine_prior
                + 0.12 * rank_prior
                + 0.24 * idf_coverage
                + 0.11 * bigram_cov
                + 0.06 * tech_cov
                + 0.05 * heading_cov
            )
            scores.append(max(0.0, min(1.0, raw)))
        return scores

    def rerank(
        self,
        question: str,
        chunks: list[RetrievedChunk],
        top_n: int | None = None,
    ) -> list[RetrievedChunk]:
        if not isinstance(question, str) or not question.strip():
            raise ValueError("question must contain non-whitespace text")
        if not chunks:
            return []
        limit = _validate_top_n(top_n, len(chunks))
        scores = self.score_candidates(question, chunks)
        ranked_indices = sorted(
            range(len(chunks)),
            key=lambda idx: (-round(scores[idx], 8), idx),
        )[:limit]
        output: list[RetrievedChunk] = []
        for new_rank, idx in enumerate(ranked_indices, start=1):
            chunk = chunks[idx]
            updates: dict[str, Any] = {"rank": new_rank}
            if not self._preserve_cosine_score:
                updates["score"] = scores[idx]
            output.append(chunk.model_copy(update=updates))
        return output


class CrossEncoderReranker:
    """Lazy neural Cross-Encoder reranker with local cache support."""

    def __init__(
        self,
        model_name: str,
        *,
        cache_dir: Path | str | None = None,
        batch_size: int = 16,
        preserve_cosine_score: bool = True,
    ) -> None:
        if not model_name or not model_name.strip():
            raise ValueError("CrossEncoderReranker requires a non-empty model_name")
        self._model_name = model_name.strip()
        self._cache_dir = str(cache_dir) if cache_dir is not None else None
        self._batch_size = max(1, batch_size)
        self._preserve_cosine_score = preserve_cosine_score
        self._academic_prior = HybridAcademicReranker(preserve_cosine_score=True)
        self._model: Any = None
        self._lock = Lock()

    def _get_model(self) -> Any:
        if self._model is None:
            with self._lock:
                if self._model is None:
                    from sentence_transformers import CrossEncoder

                    kwargs: dict[str, Any] = {}
                    if self._cache_dir:
                        kwargs["cache_folder"] = self._cache_dir
                    self._model = CrossEncoder(self._model_name, **kwargs)
        return self._model

    def rerank(
        self,
        question: str,
        chunks: list[RetrievedChunk],
        top_n: int | None = None,
    ) -> list[RetrievedChunk]:
        if not isinstance(question, str) or not question.strip():
            raise ValueError("question must contain non-whitespace text")
        if not chunks:
            return []
        limit = _validate_top_n(top_n, len(chunks))
        model = self._get_model()
        pairs = [(question, chunk.text) for chunk in chunks]
        raw_logits = model.predict(
            pairs,
            batch_size=self._batch_size,
            show_progress_bar=False,
        )
        prior_scores = self._academic_prior.score_candidates(question, chunks)
        combined_scores = [
            max(0.0, min(1.0, 0.85 * _sigmoid(float(logit)) + 0.15 * prior))
            for logit, prior in zip(raw_logits, prior_scores)
        ]
        ranked_indices = sorted(
            range(len(chunks)),
            key=lambda idx: (-round(combined_scores[idx], 8), idx),
        )[:limit]
        output: list[RetrievedChunk] = []
        for new_rank, idx in enumerate(ranked_indices, start=1):
            chunk = chunks[idx]
            updates: dict[str, Any] = {"rank": new_rank}
            if not self._preserve_cosine_score:
                updates["score"] = combined_scores[idx]
            output.append(chunk.model_copy(update=updates))
        return output


def create_reranker(settings: Settings) -> Reranker | None:
    """Construct the configured reranker, or None when disabled."""
    if not settings.rag_reranker_enabled:
        return None
    model_name = settings.rag_reranker_model_name.strip()
    if model_name:
        return CrossEncoderReranker(
            model_name,
            cache_dir=settings.embedding_cache_dir,
            batch_size=min(32, settings.embedding_batch_size),
            preserve_cosine_score=True,
        )
    return HybridAcademicReranker(preserve_cosine_score=True)
