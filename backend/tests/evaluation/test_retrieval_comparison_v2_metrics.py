"""Small ranked lists provide hand-calculated metric expectations."""

from importlib import import_module
from math import log2
from typing import Any

import pytest


def metrics() -> Any:
    return import_module("app.evaluation.retrieval_comparison_v2_metrics")


def test_exhaustive_multi_source_metrics_deduplicate_same_page_credit() -> None:
    observed = [("doc", 2), ("doc", 2), ("doc", 1)]
    gold = [("doc", 1, 3), ("doc", 2, 1), ("doc", 3, 2)]
    values = metrics().source_ranking_metrics(
        observed, gold, top_k=3, relevance_complete=True, graded=True
    )
    assert values["precision_at_k"] == pytest.approx(2 / 3)
    assert values["recall_at_k"] == pytest.approx(2 / 3)
    assert values["mrr"] == 1
    assert values["average_precision_at_k"] == pytest.approx((1 + 2 / 3) / 3)
    assert values["ndcg_at_k"] == pytest.approx((1 + 7 / log2(4)) / (7 + 3 / log2(3) + 1 / log2(4)))


def test_incomplete_primary_gold_does_not_fabricate_precision_or_recall() -> None:
    values = metrics().source_ranking_metrics(
        [("doc", 2)], [("doc", 2, None)], top_k=5, relevance_complete=False, graded=False
    )
    assert values["known_source_coverage_at_k"] == 1
    assert values["mrr"] == 1
    assert values["hit_at_1"] == 1
    assert values["precision_at_k"] is None
    assert values["recall_at_k"] is None
    assert values["ndcg_at_k"] is None
    assert values["average_precision_at_k"] is None


def test_unprovided_grades_and_empty_oos_gold_remain_null() -> None:
    values = metrics().source_ranking_metrics(
        [("doc", 1)], [("doc", 1, None)], top_k=5, relevance_complete=True, graded=True
    )
    assert values["precision_at_k"] == 0.2
    assert values["recall_at_k"] == 1
    assert values["ndcg_at_k"] is None
    oos = metrics().source_ranking_metrics(
        [("doc", 1)], [], top_k=5, relevance_complete=False, graded=False
    )
    assert all(value is None for value in oos.values())


def test_truncated_hit_and_missing_candidates_have_declared_denominators() -> None:
    values = metrics().source_ranking_metrics(
        [], [("doc", 1, None)], top_k=2, relevance_complete=True, graded=False
    )
    assert values["hit_at_1"] == 0
    assert values["hit_at_3"] is None and values["hit_at_5"] is None
    assert values["mrr"] == 0
    assert values["precision_at_k"] == 0 and values["recall_at_k"] == 0
    assert values["ndcg_at_k"] == 0


@pytest.mark.parametrize(
    "gold", [[("doc", 1, 1), ("doc", 1, 2)], [("", 1, 1)], [("doc", 0, 1)], [("doc", 1, 4)]]
)
def test_invalid_or_duplicate_gold_is_rejected(gold: list[Any]) -> None:
    with pytest.raises(ValueError):
        metrics().source_ranking_metrics([], gold, top_k=5, relevance_complete=True, graded=True)
