"""Charts use measured CSV only; fixture artifacts stay in pytest temp storage."""

from pathlib import Path
import pytest
from app.evaluation.plotting import plot_experiment_results

HEADER = "experiment_id,chunk_size,chunk_overlap,top_k,hit_at_1,hit_at_3,hit_at_5,mrr,average_latency_ms\n"


def test_empty_csv_creates_no_figures(tmp_path: Path) -> None:
    source = tmp_path / "results.csv"
    source.write_text(HEADER, encoding="utf-8")
    target = tmp_path / "figures"
    with pytest.raises(ValueError, match="no measured"):
        plot_experiment_results(source, target)
    assert not target.exists()


def test_measured_csv_charts_leave_unmeasured_hit_at_5_blank(tmp_path: Path) -> None:
    source = tmp_path / "results.csv"
    source.write_text(HEADER + "fixture_only,300,50,3,0.5,0.75,,0.6,12.3\n", encoding="utf-8")
    outputs = plot_experiment_results(source, tmp_path / "figures")
    assert {p.name for p in outputs} == {
        "retrieval_hit_at_k.png",
        "retrieval_mrr.png",
        "retrieval_latency.png",
    }
    assert all(p.read_bytes().startswith(b"\x89PNG") for p in outputs)


@pytest.mark.parametrize("values", ["nan,0.5,,0.4,1", "1.5,0.5,,0.4,1", "0.1,0.5,,0.4,-1"])
def test_invalid_metrics_never_create_figures(tmp_path: Path, values: str) -> None:
    source = tmp_path / "results.csv"
    source.write_text(HEADER + f"fixture_only,300,50,3,{values}\n", encoding="utf-8")
    with pytest.raises(ValueError):
        plot_experiment_results(source, tmp_path / "figures")
    assert not (tmp_path / "figures").exists()
