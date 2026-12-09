"""Retrieval metrics based on exact document-ID and original-page matches."""

from math import isfinite
from statistics import fmean

from app.rag.schemas import RetrievedChunk


def gold_source_coverage(
    chunks: list[RetrievedChunk],
    gold_sources: list[tuple[str, int]],
    k: int | None = None,
) -> float | None:
    """Fraction of distinct gold document/page pairs actually retrieved.

    This supplemental measure does not change the official single-source
    Hit/MRR metrics. Empty gold sets are unscored, including OUT_OF_SCOPE.
    A top-k cutoff uses list positions before deduplication, as retrieval does.
    """
    if k is not None and (isinstance(k, bool) or not isinstance(k, int) or k <= 0):
        raise ValueError("k must be a positive integer or None")
    for document_id, page_number in gold_sources:
        if (
            not isinstance(document_id, str) or not document_id.strip()
            or type(page_number) is not int or page_number < 1
        ):
            raise ValueError("Gold sources require document IDs and positive integer pages")
    expected = set(gold_sources)
    if not expected:
        return None
    retrieved = {(chunk.document_id, chunk.page_number) for chunk in chunks[:k]}
    return len(expected & retrieved) / len(expected)


def first_relevant_rank(
    chunks: list[RetrievedChunk],
    expected_document_id: str,
    expected_page_number: int,
) -> int | None:
    """Return the first matching list position, ignoring filenames and repeats."""
    if not expected_document_id or expected_page_number < 1:
        raise ValueError("An expected document ID and positive page number are required")
    for rank, chunk in enumerate(chunks, start=1):
        if chunk.document_id == expected_document_id and chunk.page_number == expected_page_number:
            return rank
    return None


def hit_at_k(
    chunks: list[RetrievedChunk],
    expected_document_id: str,
    expected_page_number: int,
    k: int,
) -> int:
    """Return one if the expected source occurs within the first k chunks."""
    if isinstance(k, bool) or not isinstance(k, int) or k <= 0:
        raise ValueError("k must be a positive integer")
    rank = first_relevant_rank(chunks, expected_document_id, expected_page_number)
    return int(rank is not None and rank <= k)


def reciprocal_rank(
    chunks: list[RetrievedChunk],
    expected_document_id: str,
    expected_page_number: int,
) -> float:
    """Return 1/rank of the first correct source, or zero for an actual miss."""
    rank = first_relevant_rank(chunks, expected_document_id, expected_page_number)
    return 1.0 / rank if rank is not None else 0.0


def hit_rate(hits: list[int]) -> float:
    """Average per-question 0/1 hits over a nonempty set of scored questions."""
    if not hits or any(hit not in (0, 1) for hit in hits):
        raise ValueError("Hit aggregation requires nonempty 0/1 measurements")
    return fmean(hits)


def mean_reciprocal_rank(reciprocal_ranks: list[float]) -> float:
    """Average measured reciprocal ranks; no questions is not a zero score."""
    if not reciprocal_ranks or any(
        not isfinite(value) or not 0 <= value <= 1 for value in reciprocal_ranks
    ):
        raise ValueError("MRR requires nonempty finite reciprocal ranks in [0, 1]")
    return fmean(reciprocal_ranks)


def average_retrieval_latency(latencies_ms: list[float]) -> float:
    """Average measured wall-clock retrieval durations in milliseconds."""
    if not latencies_ms or any(not isfinite(value) or value < 0 for value in latencies_ms):
        raise ValueError("Latency requires nonempty finite nonnegative measurements")
    return fmean(latencies_ms)
