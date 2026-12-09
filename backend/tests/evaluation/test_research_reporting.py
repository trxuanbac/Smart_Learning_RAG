"""No-data and measured-artifact export rules keep fixtures out of official research."""

from pathlib import Path
import json

import pymupdf
import pytest
from app.core.config import Settings
from app.evaluation.research_corpus import discover_research_documents
from app.evaluation.research_io import research_manifest, sha256_file, write_csv, write_json
from app.evaluation.research_scoring import summarize_manual_answers
from app.evaluation.research_visualization import generate_research_charts
from app.evaluation.research_reporting import build_research_report
from app.evaluation.generation_evaluator import ANSWER_COLUMNS
from app.rag.prompt_builder import INSUFFICIENT_CONTEXT_ANSWER


def test_no_data_creates_waiting_tables_and_no_fake_charts(tmp_path: Path) -> None:
    documents = tmp_path / "documents"
    documents.mkdir()
    dataset = tmp_path / "questions.csv"
    dataset.write_text(
        "question_id,question,reference_answer,expected_document_id,expected_document_name,expected_page_number,question_type,notes\n"
    )
    config = tmp_path / "experiments.yaml"
    config.write_text(
        "experiments:\n - {experiment_id: e, chunk_size: 500, chunk_overlap: 100, top_k: 5}\n"
    )
    results = tmp_path / "results"
    results.mkdir()
    write_csv(results / "answer_evaluation.csv", [], ANSWER_COLUMNS)
    charts = tmp_path / "figures"
    assert generate_research_charts(results, charts) == []
    assert not charts.exists()
    report, tables = build_research_report(documents, dataset, config, results, tmp_path / "docs")
    assert "WAITING_FOR_DATA" in report.read_text()
    assert "WAITING_FOR_DATA" in tables.read_text()
    assert "500" in tables.read_text()  # Actual config, no metric result.


def test_manual_blanks_stay_unscored_and_invalid_points_are_rejected(tmp_path: Path) -> None:
    path = tmp_path / "answers.csv"
    rows = [
        dict(
            question_id="fixture1",
            question_type="FACTUAL",
            reference_answer="ref",
            system_answer="answer",
            correctness_score="",
            faithfulness_score="",
            citation_score="",
            notes="",
        )
    ]
    write_csv(path, rows, ANSWER_COLUMNS)
    summary = summarize_manual_answers(path)
    assert summary["correctness_score"]["count"] == 0
    assert summary["correctness_score"]["average"] is None
    rows[0]["correctness_score"] = "2"
    write_csv(path, rows, ANSWER_COLUMNS)
    summary = summarize_manual_answers(path)
    assert summary["correctness_score"]["average"] == 2
    assert summary["correctness_score"]["distribution"] == {0: 0, 1: 0, 2: 1}
    rows[0]["faithfulness_score"] = "nan"
    write_csv(path, rows, ANSWER_COLUMNS)
    with pytest.raises(ValueError):
        summarize_manual_answers(path)


def test_only_available_scored_data_creates_chart(tmp_path: Path) -> None:
    results = tmp_path / "results"
    results.mkdir()
    row = dict(
        question_id="fixture",
        question_type="FACTUAL",
        reference_answer="ref",
        system_answer="answer",
        correctness_score="1",
        faithfulness_score="",
        citation_score="",
        notes="",
    )
    write_csv(results / "answer_evaluation.csv", [row], ANSWER_COLUMNS)
    charts = generate_research_charts(results, tmp_path / "figures")
    assert [path.name for path in charts] == ["answer_correctness.png"]
    assert charts[0].read_bytes().startswith(b"\x89PNG")


def test_csv_parser_reports_malformed_csv_as_validation_error(tmp_path: Path) -> None:
    from app.evaluation.research_io import read_csv

    path = tmp_path / "broken.csv"
    path.write_text('question_id\n"unterminated\n')
    with pytest.raises(ValueError, match="CSV"):
        read_csv(path, {"question_id"})


def test_oos_only_retrieval_does_not_publish_empty_hit_or_mrr_charts(tmp_path: Path) -> None:
    results = tmp_path / "results"
    results.mkdir()
    row = dict(
        experiment_id="oos_fixture_only",
        chunk_size=500,
        chunk_overlap=100,
        top_k=5,
        total_questions=1,
        hit_at_1="",
        hit_at_3="",
        hit_at_5="",
        mrr="",
        average_latency_ms=1.5,
    )
    write_csv(results / "retrieval_experiments.csv", [row], list(row))
    charts = generate_research_charts(results, tmp_path / "figures")
    assert [path.name for path in charts] == ["retrieval_latency_comparison.png"]
    assert not (tmp_path / "figures/hit_at_k_comparison.png").exists()
    assert not (tmp_path / "figures/mrr_comparison.png").exists()


@pytest.fixture
def paired_answer_artifacts(tmp_path: Path) -> tuple[Path, Path, Path, Path, Path]:
    """Create temporary export fixtures; these are never official research results."""
    documents_directory = tmp_path / "documents"
    documents_directory.mkdir()
    with pymupdf.open() as pdf:
        pdf.new_page().insert_text((72, 72), "Fixture academic definition.")
        pdf.save(documents_directory / "Fixture.pdf")
    documents = discover_research_documents(documents_directory)
    identifier = next(iter(documents))
    dataset = tmp_path / "questions.csv"
    questions = [
        dict(
            question_id="fixture_in", question="What is the fixture definition?",
            reference_answer="Fixture academic definition.", expected_document_id=identifier,
            expected_document_name="Fixture.pdf", expected_page_number=1,
            question_type="DEFINITION", notes="TEST ONLY",
        ),
        dict(
            question_id="fixture_out", question="What is the weather?",
            reference_answer="Refuse", expected_document_id="", expected_document_name="",
            expected_page_number="", question_type="OUT_OF_SCOPE", notes="TEST ONLY",
        ),
    ]
    write_csv(dataset, questions, list(questions[0]))
    experiments = tmp_path / "experiments.yaml"
    experiments.write_text(
        "experiments:\n - {experiment_id: fixture, chunk_size: 500, chunk_overlap: 100, top_k: 5}\n"
    )
    configuration = {"experiment_id": "fixture", "chunk_size": 500, "chunk_overlap": 100, "top_k": 5}
    manifest = research_manifest(
        dataset, documents, Settings(_env_file=None, llm_model_name="same-model-string")
    )
    results = tmp_path / "results"
    for prefix in ("generation", "out_of_scope"):
        row = dict(
            question_id="fixture_in" if prefix == "generation" else "fixture_out",
            system_answer="Fixture academic definition." if prefix == "generation" else INSUFFICIENT_CONTEXT_ANSWER,
            retrieval_latency_ms=1.0, llm_latency_ms="", latency_ms=2.0,
            rejected_correctly=True, retrieved_count=0, max_similarity_score="",
        )
        path = results / f"{prefix}_results.csv"
        write_csv(path, [row], list(row))
        write_json(
            results / f"{prefix}_audit.json",
            {"manifest": manifest.copy(), "configuration": configuration, "results_sha256": sha256_file(path)},
        )
    return documents_directory, dataset, experiments, results, tmp_path / "docs"


def set_audit_provider(results: Path, prefix: str, provider: str | None) -> None:
    """A missing provider represents an actual legacy OpenAI audit format."""
    path = results / f"{prefix}_audit.json"
    audit = json.loads(path.read_text())
    if provider is None:
        audit["manifest"].pop("llm_provider", None)
    else:
        audit["manifest"]["llm_provider"] = provider
    write_json(path, audit)


@pytest.mark.parametrize("policy", [None, {"version": "different-policy"}])
def test_report_rejects_mixed_answer_policies(
    paired_answer_artifacts: tuple[Path, Path, Path, Path, Path],
    policy: dict[str, str] | None,
) -> None:
    results = paired_answer_artifacts[3]
    path = results / "out_of_scope_audit.json"
    audit = json.loads(path.read_text())
    if policy is None:
        audit["manifest"].pop("answer_policy", None)
    else:
        audit["manifest"]["answer_policy"] = policy
    write_json(path, audit)
    with pytest.raises(ValueError, match="configurations/models"):
        build_research_report(*paired_answer_artifacts)
    assert not (paired_answer_artifacts[4] / "RESEARCH_RESULTS.md").exists()


def test_report_accepts_two_legacy_answer_policies(
    paired_answer_artifacts: tuple[Path, Path, Path, Path, Path],
) -> None:
    for prefix in ("generation", "out_of_scope"):
        path = paired_answer_artifacts[3] / f"{prefix}_audit.json"
        audit = json.loads(path.read_text())
        audit["manifest"].pop("answer_policy", None)
        write_json(path, audit)
    report, _ = build_research_report(*paired_answer_artifacts)
    assert report.is_file()


def test_report_rejects_different_gemini_thinking_settings(
    paired_answer_artifacts: tuple[Path, Path, Path, Path, Path],
) -> None:
    for prefix, level in (("generation", "low"), ("out_of_scope", "high")):
        path = paired_answer_artifacts[3] / f"{prefix}_audit.json"
        audit = json.loads(path.read_text())
        audit["manifest"].update(llm_provider="gemini", gemini_thinking_level=level)
        write_json(path, audit)
    with pytest.raises(ValueError, match="configurations/models"):
        build_research_report(*paired_answer_artifacts)


@pytest.mark.parametrize("generation_provider,oos_provider", [
    ("openai", "gemini"), ("gemini", "openai"), (None, "gemini"), ("gemini", None),
])
def test_report_rejects_mixed_providers_even_when_model_names_match(
    paired_answer_artifacts: tuple[Path, Path, Path, Path, Path],
    generation_provider: str | None, oos_provider: str | None,
) -> None:
    """Catch reports silently merging measurements from different API providers."""
    results = paired_answer_artifacts[3]
    set_audit_provider(results, "generation", generation_provider)
    set_audit_provider(results, "out_of_scope", oos_provider)
    with pytest.raises(ValueError, match="configurations/models"):
        build_research_report(*paired_answer_artifacts)
    assert not (paired_answer_artifacts[4] / "RESEARCH_RESULTS.md").exists()


@pytest.mark.parametrize("generation_provider,oos_provider", [
    (None, None), (None, "openai"), ("openai", None), ("openai", "openai"), ("gemini", "gemini"),
])
def test_report_accepts_matching_providers_and_legacy_openai_audits(
    paired_answer_artifacts: tuple[Path, Path, Path, Path, Path],
    generation_provider: str | None, oos_provider: str | None,
) -> None:
    results = paired_answer_artifacts[3]
    set_audit_provider(results, "generation", generation_provider)
    set_audit_provider(results, "out_of_scope", oos_provider)
    report, tables = build_research_report(*paired_answer_artifacts)
    assert report.is_file() and tables.is_file()
    assert "WAITING_FOR_MANUAL_SCORES" in report.read_text()
    assert "Exact refusals" in tables.read_text()
