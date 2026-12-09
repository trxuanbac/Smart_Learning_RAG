"""Hand-checked research fixtures test arithmetic and evidence limits, not thesis results."""

from pathlib import Path
import json
import pytest
from app.evaluation.research_analysis import rank_experiments, analyze_retrieval_errors
from app.evaluation.research_io import write_csv


def test_ranking_uses_lexicographic_metrics_and_keeps_k3_unranked(tmp_path: Path) -> None:
    rows = []
    for name, k, h5, mrr, h1, latency in [
        ("k3", 3, None, 1, 1, 1),
        ("b", 5, 0.8, 0.7, 0.6, 10),
        ("a", 5, 0.9, 0.6, 0.5, 20),
        ("c", 5, 0.8, 0.7, 0.6, 8),
    ]:
        rows.append(
            dict(
                experiment_id=name,
                chunk_size=500,
                chunk_overlap=100,
                top_k=k,
                total_questions=10,
                hit_at_1=h1,
                hit_at_3=0.8,
                hit_at_5=h5,
                mrr=mrr,
                average_latency_ms=latency,
            )
        )
    source = tmp_path / "measured.csv"
    write_csv(source, rows, list(rows[0]))
    ranked = rank_experiments(source, tmp_path / "ranking.csv")
    assert [row["experiment_id"] for row in ranked] == ["a", "c", "b", "k3"]
    assert [row["rank"] for row in ranked] == [1, 2, 3, None]
    assert ranked[-1]["ranking_status"] == "HIT_AT_5_NOT_MEASURED"


def test_errors_confirm_beyond_k_only_when_diagnostic_retrieved_source(tmp_path: Path) -> None:
    def source(identifier, page, score=0.7):
        return dict(
            chunk_id="c",
            document_id=identifier,
            document_name="Fixture.pdf",
            page_number=page,
            score=score,
            rank=1,
        )

    base = dict(
        experiment_id="e",
        question_id="fixture",
        question_type="SYNTHESIS",
        expected_document_id="right",
        expected_page_number=2,
        rank_found="",
        top_k=3,
        top_1_document_id="right",
        top_1_page_number=1,
        top_1_score=0.7,
    )
    primary = [source("right", 1)]
    diagnostic = [source("wrong", 1), source("right", 1), source("wrong", 2), source("right", 2)]
    rows = [
        dict(
            base,
            retrieved_sources=json.dumps(primary),
            diagnostic_sources=json.dumps(diagnostic),
            diagnostic_rank_found=4,
        )
    ]
    file = tmp_path / "details.csv"
    write_csv(file, rows, list(rows[0]))
    errors = analyze_retrieval_errors(file, tmp_path / "errors.csv", 0.3)
    assert "DOCUMENT_FOUND_WRONG_PAGE" in errors[0]["error_categories"]
    assert "EXPECTED_SOURCE_BEYOND_TOP_K_CONFIRMED" in errors[0]["error_categories"]
    assert "COMPARISON_SYNTHESIS_REVIEW" in errors[0]["error_categories"]
    rows[0]["diagnostic_sources"] = "[]"
    rows[0]["diagnostic_rank_found"] = ""
    write_csv(file, rows, list(rows[0]))
    errors = analyze_retrieval_errors(file, tmp_path / "errors.csv", 0.3)
    assert "EXPECTED_SOURCE_BEYOND_TOP_K_CONFIRMED" not in errors[0]["error_categories"]


def test_ranking_rejects_nan_instead_of_choosing_a_winner(tmp_path: Path) -> None:
    row = dict(
        experiment_id="bad",
        chunk_size=500,
        chunk_overlap=100,
        top_k=5,
        total_questions=1,
        hit_at_1=1,
        hit_at_3=1,
        hit_at_5=1,
        mrr="nan",
        average_latency_ms=1,
    )
    source = tmp_path / "results.csv"
    write_csv(source, [row], list(row))
    with pytest.raises(ValueError):
        rank_experiments(source, tmp_path / "ranking.csv")
    assert not (tmp_path / "ranking.csv").exists()
