"""Optional local BM25 ranking and rank fusion without changing cosine scores."""

from collections import Counter
from math import log
import re
from typing import Protocol, runtime_checkable
import unicodedata

from app.rag.schemas import RetrievedChunk

# Preserve command switches and names such as C++, C#, .NET and HTTP/2.
# Python's Unicode-aware \w retains Vietnamese letters; NFC joins combining marks.
_TOKEN = re.compile(r"(?:--?|\.)?\w+(?:(?:::|[-./])\w+)*(?:\+\+|#)?")


@runtime_checkable
class LexicalSearchStore(Protocol):
    """An additive store capability whose returned scores are still cosine."""

    def search_lexical(
        self, question: str, query_embedding: list[float], top_k: int,
        document_ids: list[str] | None = None, *, max_chunks: int = 5000,
    ) -> list[RetrievedChunk]:
        """Rank scoped chunks lexically, retaining actual query/vector cosine.

        Raise an explicit error if the scoped corpus exceeds max_chunks rather
        than returning results from an incomplete lexical scan.
        """
        ...


def rank_lexical(question: str, texts: list[str]) -> list[int]:
    """Return positive BM25 matches as text indices, in descending score order.

    The local index lives for one query, so updates/deletions need no second
    persistent index. No stemming removes distinctions between exact terms.
    """
    return [index for index, _ in score_lexical(question, texts)]


def score_lexical(question: str, texts: list[str]) -> list[tuple[int, float]]:
    """Expose real positive BM25 scores; preserve rank_lexical's exact ordering.

    This additive helper permits a BM25-only experiment without query embedding
    or inventing cosine similarities. Existing callers retain their interface.
    """
    query_terms = sorted(set(_TOKEN.findall(unicodedata.normalize("NFC", question).casefold())))
    if not query_terms or not texts:
        return []
    frequencies = [
        Counter(_TOKEN.findall(unicodedata.normalize("NFC", text).casefold()))
        for text in texts
    ]
    lengths = [sum(frequency.values()) for frequency in frequencies]
    average_length = sum(lengths) / len(texts)
    if average_length == 0:
        return []
    document_frequency = Counter(
        term for frequency in frequencies for term in query_terms if frequency[term]
    )
    inverse_frequency = {
        term: log(1 + (len(texts) - count + 0.5) / (count + 0.5))
        for term, count in document_frequency.items()
    }
    scores: list[tuple[int, float]] = []
    for index, frequency in enumerate(frequencies):
        normalization = 1.5 * (0.25 + 0.75 * lengths[index] / average_length)
        score = sum(
            inverse_frequency[term] * frequency[term] * 2.5 / (frequency[term] + normalization)
            for term in inverse_frequency if frequency[term]
        )
        if score > 0:
            scores.append((index, score))
    # Stable ordering resolves equal lexical scores in the input's order.
    return sorted(scores, key=lambda pair: -pair[1])


def reciprocal_rank_fusion(
    vector_chunks: list[RetrievedChunk], lexical_chunks: list[RetrievedChunk],
) -> list[RetrievedChunk]:
    """Fuse ranks using k=60; do not write fused relevance into chunk.score.

    Each chunk contributes at most once per branch. Ties keep the original
    vector order, followed by lexical-only candidates in their lexical order.
    """
    scores: dict[str, float] = {}
    chunks: dict[str, RetrievedChunk] = {}
    for branch in (vector_chunks, lexical_chunks):
        seen: set[str] = set()
        for rank, chunk in enumerate(branch, start=1):
            if chunk.chunk_id in seen:
                continue
            seen.add(chunk.chunk_id)
            chunks.setdefault(chunk.chunk_id, chunk)
            scores[chunk.chunk_id] = scores.get(chunk.chunk_id, 0.0) + 1 / (60 + rank)
    return [chunks[chunk_id] for chunk_id in sorted(chunks, key=lambda key: -scores[key])]
