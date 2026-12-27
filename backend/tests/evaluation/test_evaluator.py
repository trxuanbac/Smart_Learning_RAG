"""Evaluator tests use isolated fixtures; no files are research results."""

import csv
import json
from pathlib import Path
import subprocess
import sys
from unittest.mock import create_autospec

import pytest

from app.core.exceptions import RetrievalEvaluationError, VectorStoreError
from app.evaluation.evaluator import RetrievalEvaluator
from app.evaluation.schemas import EvaluationQuestion
from app.rag.retriever import Retriever
from app.rag.schemas import RetrievedChunk


def question(question_id: str = "test-1", out_of_scope: bool = False) -> EvaluationQuestion:
    return EvaluationQuestion(
        question_id=question_id, question="Câu hỏi kiểm thử, không phải câu nghiên cứu?",
        reference_answer="Nhãn fixture kỹ thuật.", question_type="OUT_OF_SCOPE" if out_of_scope else "FACTUAL",
        expected_document_id=None if out_of_scope else "expected",
        expected_document_name=None if out_of_scope else "name-not-used.pdf",
        expected_page_number=None if out_of_scope else 2,
        notes="TEST ONLY — not research data",
    )


def chunk(document_id: str, page: int, rank: int) -> RetrievedChunk:
    return RetrievedChunk(
        chunk_id=f"fixture-{rank}", document_id=document_id, document_name="same-name.pdf",
        page_number=page, chunk_index=rank - 1, text="Fixture text only.", score=1.0 / rank, rank=rank,
    )


def read_rows(directory: Path) -> list[dict[str, str]]:
    with (directory / "retrieval_results.csv").open(encoding="utf-8", newline="") as stream:
        return list(csv.DictReader(stream))


def test_writes_per_question_and_aggregate_metrics_from_returned_chunks(tmp_path: Path) -> None:
    retriever = create_autospec(Retriever, instance=True)
    retriever.retrieve.side_effect = [
        [chunk("wrong", 2, 1), chunk("expected", 9, 2), chunk("expected", 2, 3)],
        [],
    ]
    summary = RetrievalEvaluator(retriever).evaluate([question("a"), question("b")], output_directory=tmp_path)
    assert summary.total_questions == 2
    assert summary.scored_questions == 2
    assert summary.hit_at_1 == 0.0
    assert summary.hit_at_3 == 0.5
    assert summary.hit_at_5 == 0.5
    assert summary.mrr == pytest.approx(1 / 6)
    rows = read_rows(tmp_path)
    assert rows[0]["top_1_document_id"] == "wrong"
    assert rows[0]["top_1_page_number"] == "2"
    assert rows[0]["hit_at_1"] == "0"
    assert rows[0]["hit_at_3"] == "1"
    assert float(rows[0]["reciprocal_rank"]) == pytest.approx(1 / 3)
    assert rows[1]["top_1_document_id"] == ""
    assert rows[1]["hit_at_5"] == "0"
    assert all(float(row["latency_ms"]) >= 0 for row in rows)
    durations = sorted(float(row["latency_ms"]) for row in rows)
    assert summary.p50_retrieval_latency_ms == pytest.approx(durations[0])
    assert summary.p95_retrieval_latency_ms == pytest.approx(durations[1])
    assert summary.average_retrieval_latency_ms == pytest.approx(
        sum(float(row["latency_ms"]) for row in rows) / 2
    )
    stored_summary = json.loads((tmp_path / "retrieval_summary.json").read_text(encoding="utf-8"))
    assert stored_summary["scored_questions"] == 2
    assert stored_summary["mrr"] == pytest.approx(1 / 6)
    assert json.loads(rows[0]["retrieved_sources"])[2]["document_id"] == "expected"


def test_out_of_scope_has_no_hit_or_rr_and_does_not_lower_denominator(tmp_path: Path) -> None:
    retriever = create_autospec(Retriever, instance=True)
    retriever.retrieve.side_effect = [[chunk("expected", 2, 1)], []]
    summary = RetrievalEvaluator(retriever).evaluate([question(), question("oos", True)], output_directory=tmp_path)
    assert summary.scored_questions == 1
    assert summary.out_of_scope_questions == 1
    assert summary.hit_at_1 == 1.0
    assert summary.mrr == 1.0
    assert read_rows(tmp_path)[1]["hit_at_1"] == ""
    assert read_rows(tmp_path)[1]["reciprocal_rank"] == ""
    assert summary.latency_question_count == 2


def test_all_out_of_scope_produces_null_not_invented_hit_metrics(tmp_path: Path) -> None:
    retriever = create_autospec(Retriever, instance=True)
    retriever.retrieve.return_value = []
    summary = RetrievalEvaluator(retriever).evaluate([question("oos", True)], output_directory=tmp_path)
    assert summary.hit_at_1 is None
    assert summary.mrr is None
    stored = json.loads((tmp_path / "retrieval_summary.json").read_text(encoding="utf-8"))
    assert stored["hit_at_5"] is None


def test_empty_dataset_creates_no_reports(tmp_path: Path) -> None:
    with pytest.raises(ValueError, match="empty"):
        RetrievalEvaluator(create_autospec(Retriever, instance=True)).evaluate([], output_directory=tmp_path)
    assert not (tmp_path / "retrieval_results.csv").exists()
    assert not (tmp_path / "retrieval_summary.json").exists()


@pytest.mark.parametrize("top_k", [0, 1, 3, 4, True])
def test_top_k_must_cover_hit_at_five(tmp_path: Path, top_k: int) -> None:
    with pytest.raises(ValueError, match="top_k"):
        RetrievalEvaluator(create_autospec(Retriever, instance=True)).evaluate(
            [question()], top_k=top_k, output_directory=tmp_path,
        )


def test_duplicate_question_ids_are_rejected(tmp_path: Path) -> None:
    with pytest.raises(ValueError, match="unique"):
        RetrievalEvaluator(create_autospec(Retriever, instance=True)).evaluate(
            [question(), question()], output_directory=tmp_path,
        )


def test_retrieval_failure_does_not_publish_partial_results_or_overwrite_old_reports(tmp_path: Path) -> None:
    (tmp_path / "retrieval_results.csv").write_text("prior CSV", encoding="utf-8")
    (tmp_path / "retrieval_summary.json").write_text("prior JSON", encoding="utf-8")
    retriever = create_autospec(Retriever, instance=True)
    retriever.retrieve.side_effect = [[chunk("expected", 2, 1)], VectorStoreError("Unavailable")]
    with pytest.raises(RetrievalEvaluationError, match="b"):
        RetrievalEvaluator(retriever).evaluate([question("a"), question("b")], output_directory=tmp_path)
    assert (tmp_path / "retrieval_results.csv").read_text() == "prior CSV"
    assert (tmp_path / "retrieval_summary.json").read_text() == "prior JSON"


def test_cli_refuses_header_only_dataset_without_creating_metrics(tmp_path: Path) -> None:
    dataset = tmp_path / "questions.csv"
    dataset.write_text(
        "question_id,question,reference_answer,expected_document_id,expected_document_name,expected_page_number,question_type,notes\n",
        encoding="utf-8",
    )
    output = tmp_path / "results"
    backend = Path(__file__).resolve().parents[2]
    result = subprocess.run(
        [sys.executable, str(backend / "scripts/evaluate_retrieval.py"),
         "--dataset", str(dataset), "--top-k", "5", "--output-directory", str(output)],
        cwd=tmp_path, capture_output=True, text=True, check=False,
    )
    assert result.returncode == 1
    assert "empty" in result.stderr.lower()
    assert not output.exists()
    assert "Traceback" not in result.stderr
