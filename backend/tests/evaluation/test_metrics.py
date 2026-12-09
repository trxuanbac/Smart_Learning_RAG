"""Hand-calculated metric cases are technical tests, not research measurements."""

from collections.abc import Callable
import math

import pytest

from app.evaluation.metrics import average_retrieval_latency, hit_at_k, hit_rate, mean_reciprocal_rank, reciprocal_rank
from app.rag.schemas import RetrievedChunk


def candidate(document_id: str, page: int, rank: int, name: str = "same-name.pdf") -> RetrievedChunk:
    return RetrievedChunk(
        chunk_id=f"test-{rank}", document_id=document_id, document_name=name,
        page_number=page, chunk_index=rank - 1, text="Technical fixture only.",
        score=1.0 / rank, rank=rank,
    )


@pytest.mark.parametrize(("rank", "hits"), [(1, [1, 1, 1]), (3, [0, 1, 1]), (5, [0, 0, 1]), (6, [0, 0, 0])])
def test_hit_cutoffs_and_first_relevant_rank(rank: int, hits: list[int]) -> None:
    results = [candidate("wrong", 2, position) for position in range(1, rank)]
    results.append(candidate("correct", 2, rank))
    assert [hit_at_k(results, "correct", 2, k) for k in (1, 3, 5)] == hits
    assert reciprocal_rank(results, "correct", 2) == pytest.approx(1 / rank)


def test_document_id_and_page_must_both_match() -> None:
    results = [candidate("wrong-id", 2, 1), candidate("correct", 9, 2)]
    assert hit_at_k(results, "correct", 2, 5) == 0
    assert reciprocal_rank(results, "correct", 2) == 0.0


def test_filename_is_not_used_when_document_id_matches() -> None:
    results = [candidate("correct", 2, 1, name="renamed-source.pdf")]
    assert hit_at_k(results, "correct", 2, 1) == 1


def test_duplicate_source_chunks_do_not_count_more_than_one_hit() -> None:
    results = [candidate("wrong", 1, 1), candidate("correct", 2, 2), candidate("correct", 2, 3)]
    assert hit_at_k(results, "correct", 2, 5) == 1
    assert reciprocal_rank(results, "correct", 2) == 0.5


def test_real_search_with_no_hits_has_zero_retrieval_metrics() -> None:
    assert hit_at_k([], "correct", 2, 5) == 0
    assert reciprocal_rank([], "correct", 2) == 0.0


def test_aggregation_uses_the_number_of_scored_questions() -> None:
    assert hit_rate([1, 0, 1]) == pytest.approx(2 / 3)
    assert mean_reciprocal_rank([1.0, 0.5, 0.0]) == 0.5
    assert average_retrieval_latency([12.0, 18.0, 30.0]) == 20.0


@pytest.mark.parametrize("metric", [hit_rate, mean_reciprocal_rank, average_retrieval_latency])
def test_aggregation_of_no_measurements_is_not_fabricated_as_zero(
    metric: Callable[[list[float]], float],
) -> None:
    with pytest.raises(ValueError):
        metric([])


@pytest.mark.parametrize("latencies", [[-1.0], [math.nan], [math.inf]])
def test_latency_requires_finite_nonnegative_measurements(latencies: list[float]) -> None:
    with pytest.raises(ValueError):
        average_retrieval_latency(latencies)
