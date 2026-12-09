"""Controlled retrieval fixtures exercise experiment logic, not research results."""

import csv
from unittest.mock import Mock
import pytest
from app.evaluation.experiment_runner import (
    ExperimentRunner,
    ExperimentConfig,
    load_experiments,
)
from app.evaluation.schemas import EvaluationQuestion
from app.rag.schemas import RetrievedChunk


def question() -> EvaluationQuestion:
    return EvaluationQuestion(
        question_id="fixture-only",
        question="Test?",
        reference_answer="Test answer",
        expected_document_id="doc",
        expected_document_name="fixture.pdf",
        expected_page_number=2,
        question_type="FACTUAL",
    )


def test_runs_same_corpus_and_keeps_top_k_measurement_honest(tmp_path) -> None:
    indexer, retriever, store = Mock(), Mock(), Mock()
    retriever.retrieve.return_value = [
        RetrievedChunk(
            chunk_id="c",
            document_id="doc",
            document_name="fixture.pdf",
            page_number=2,
            chunk_index=0,
            text="Fixture",
            score=0.7,
            rank=1,
        )
    ]
    runner = ExperimentRunner(indexer, retriever, store, isolated_index=True)
    rows = runner.run(
        {"doc": "fixture.pdf"},
        [question()],
        [
            ExperimentConfig(experiment_id="e3", chunk_size=300, chunk_overlap=50, top_k=3),
            ExperimentConfig(experiment_id="e5", chunk_size=500, chunk_overlap=100, top_k=5),
        ],
        tmp_path,
    )
    assert store.clear.call_count == 2
    assert indexer.index_pdf.call_args_list[0].kwargs == {
        "file_path": "fixture.pdf",
        "document_id": "doc",
        "chunk_size": 300,
        "chunk_overlap": 50,
    }
    assert [call.kwargs["top_k"] for call in retriever.retrieve.call_args_list] == [
        3,
        5,
    ]
    assert rows[0]["hit_at_1"] == 1
    assert rows[0]["hit_at_5"] is None
    assert rows[1]["hit_at_5"] == 1
    assert rows[1]["mrr"] == 1
    assert rows[1]["average_latency_ms"] >= 0
    with (tmp_path / "experiment_results.csv").open() as stream:
        assert list(csv.DictReader(stream))[0]["hit_at_5"] == ""


def test_requires_explicit_isolation_before_clear(tmp_path) -> None:
    store = Mock()
    with pytest.raises(ValueError, match="isolated"):
        ExperimentRunner(Mock(), Mock(), store).run(
            {"doc": "fixture.pdf"},
            [question()],
            [ExperimentConfig(experiment_id="x", chunk_size=500, chunk_overlap=100, top_k=5)],
            tmp_path,
        )
    store.clear.assert_not_called()


def test_empty_dataset_does_not_touch_index(tmp_path) -> None:
    store = Mock()
    with pytest.raises(ValueError, match="empty"):
        ExperimentRunner(Mock(), Mock(), store, isolated_index=True).run(
            {"doc": "fixture.pdf"}, [], [], tmp_path
        )
    store.clear.assert_not_called()


def test_invalid_config_and_duplicate_ids(tmp_path) -> None:
    path = tmp_path / "config.yaml"
    path.write_text(
        "experiments:\n - {experiment_id: x, chunk_size: 500, chunk_overlap: 100, top_k: 5}\n - {experiment_id: x, chunk_size: 500, chunk_overlap: 100, top_k: 5}\n"
    )
    with pytest.raises(ValueError, match="unique"):
        load_experiments(path)
    with pytest.raises(ValueError):
        ExperimentConfig(experiment_id="bad", chunk_size=50, chunk_overlap=50, top_k=5)


def test_retrieval_failure_does_not_publish_summary(tmp_path) -> None:
    retriever = Mock()
    retriever.retrieve.side_effect = RuntimeError("storage down")
    with pytest.raises(RuntimeError):
        ExperimentRunner(Mock(), retriever, Mock(), isolated_index=True).run(
            {"doc": "fixture.pdf"},
            [question()],
            [ExperimentConfig(experiment_id="x", chunk_size=500, chunk_overlap=100, top_k=5)],
            tmp_path,
        )
    assert not (tmp_path / "experiment_results.csv").exists()


def test_research_exports_details_oos_and_confirmed_beyond_top_k(tmp_path) -> None:
    import json

    correct = RetrievedChunk(
        chunk_id="right",
        document_id="doc",
        document_name="fixture.pdf",
        page_number=2,
        chunk_index=1,
        text="Fixture",
        score=0.6,
        rank=4,
    )
    wrong = correct.model_copy(
        update={"chunk_id": "wrong", "page_number": 1, "rank": 1, "score": 0.8}
    )

    class FixtureRetriever:
        def retrieve(self, question, top_k=5):
            return [wrong] if top_k == 3 else [wrong, wrong, wrong, correct]

    oos = EvaluationQuestion(
        question_id="oos",
        question="Outside?",
        reference_answer="Refuse",
        question_type="OUT_OF_SCOPE",
    )
    rows = ExperimentRunner(
        Mock(), FixtureRetriever(), Mock(), isolated_index=True, diagnostic_top_k=10
    ).run(
        {"doc": "fixture.pdf"},
        [question(), oos],
        [ExperimentConfig(experiment_id="e3", chunk_size=300, chunk_overlap=50, top_k=3)],
        tmp_path,
    )
    assert rows[0]["total_questions"] == 2
    assert rows[0]["hit_at_1"] == 0 and rows[0]["mrr"] == 0
    details = list(csv.DictReader((tmp_path / "retrieval_details.csv").open()))
    assert details[0]["rank_found"] == ""
    assert details[0]["diagnostic_rank_found"] == "4"
    assert details[0]["hit_at_5"] == ""
    assert details[1]["hit_at_1"] == "" and details[1]["reciprocal_rank"] == ""
    assert details[0]["top_1_page_number"] == "1"
    assert json.loads(details[0]["retrieved_sources"])[0]["document_id"] == "doc"
    assert (tmp_path / "retrieval_experiments.csv").exists()
