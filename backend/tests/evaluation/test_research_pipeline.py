"""Temporary PDFs + real local embedding/Chroma prove tooling; never thesis observations."""

import csv
import json
from pathlib import Path
import pymupdf
import pytest
import yaml
from app.core.config import Settings
from app.evaluation.dataset_loader import load_evaluation_dataset
from app.evaluation.corpus_validation import validate_dataset_sources
from app.evaluation.research_corpus import (
    discover_research_documents,
    build_research_indexer,
    index_research_documents,
)
from app.evaluation.research_io import write_csv, write_json, research_manifest, sha256_file
from app.evaluation.experiment_runner import ExperimentRunner, ExperimentConfig
from app.evaluation.research_analysis import rank_experiments, analyze_retrieval_errors
from app.evaluation.generation_evaluator import evaluate_answers, evaluate_citations, ANSWER_COLUMNS
from app.evaluation.research_visualization import generate_research_charts
from app.evaluation.research_reporting import build_research_report
from app.rag.retriever import Retriever
from app.rag.llms.base import LLMProvider


@pytest.mark.integration
def test_complete_research_toolchain_with_temporary_real_components(tmp_path: Path) -> None:
    from sentence_transformers import SentenceTransformer

    try:
        from sentence_transformers.sentence_transformer.modules import BoW
    except ImportError:
        from sentence_transformers.models import BoW
    model = tmp_path / "model"
    SentenceTransformer(
        modules=[
            BoW(
                vocab=[
                    "artificial",
                    "intelligence",
                    "algorithms",
                    "machine",
                    "learning",
                    "data",
                    "mathematics",
                    "science",
                ]
            )
        ]
    ).save(str(model))
    documents_dir = tmp_path / "documents"
    documents_dir.mkdir()
    with pymupdf.open() as pdf:
        pdf.new_page().insert_text((72, 72), "Artificial intelligence algorithms.")
        pdf.new_page()
        pdf.new_page().insert_text((72, 72), "Machine learning data.")
        pdf.save(documents_dir / "Fixture.pdf")
    documents = discover_research_documents(documents_dir)
    identifier = next(iter(documents))
    dataset = tmp_path / "questions.csv"
    questions_rows = [
        dict(
            question_id="fixture_in",
            question="Artificial intelligence?",
            reference_answer="Fixture reference",
            expected_document_id=identifier,
            expected_document_name="Fixture.pdf",
            expected_page_number=1,
            question_type="FACTUAL",
            notes="TEST ONLY",
        ),
        dict(
            question_id="fixture_oos",
            question="Mathematics science?",
            reference_answer="Refuse",
            expected_document_id="",
            expected_document_name="",
            expected_page_number="",
            question_type="OUT_OF_SCOPE",
            notes="TEST ONLY",
        ),
    ]
    write_csv(dataset, questions_rows, list(questions_rows[0]))
    questions = load_evaluation_dataset(dataset)
    validate_dataset_sources(questions, documents)
    settings = Settings(
        _env_file=None,
        embedding_model_name=str(model),
        chroma_persist_directory=tmp_path / "app-protected",
    )
    indexer, embedding, store = build_research_indexer(settings, tmp_path / "research-index")
    results = tmp_path / "results"
    mapping = index_research_documents(documents, indexer, results / "document_index.csv", 500, 100)
    assert mapping[0]["page_count"] == 3 and mapping[0]["text_page_count"] == 2
    configs = [
        ExperimentConfig(experiment_id="fixture_k3", chunk_size=300, chunk_overlap=50, top_k=3),
        ExperimentConfig(experiment_id="fixture_k5", chunk_size=500, chunk_overlap=100, top_k=5),
    ]
    config_path = tmp_path / "experiments.yaml"
    config_path.write_text(yaml.safe_dump({"experiments": [c.model_dump() for c in configs]}))
    retriever = Retriever(embedding, store)
    rows = ExperimentRunner(
        indexer, retriever, store, isolated_index=True, diagnostic_top_k=10
    ).run(documents, questions, configs, results)
    assert rows[0]["hit_at_1"] == 1 and rows[0]["hit_at_5"] is None
    assert rows[1]["hit_at_5"] == 1 and rows[1]["scored_questions"] == 1
    manifest = research_manifest(dataset, documents, settings)
    manifest["experiments"] = [c.model_dump() for c in configs]
    manifest["artifact_sha256"] = {
        name: sha256_file(results / name)
        for name in ("retrieval_experiments.csv", "retrieval_details.csv", "experiment_audit.json")
    }
    write_json(results / "retrieval_manifest.json", manifest)
    ranking = rank_experiments(
        results / "retrieval_experiments.csv", results / "experiment_ranking.csv"
    )
    assert ranking[0]["experiment_id"] == "fixture_k5"
    analyze_retrieval_errors(
        results / "retrieval_details.csv", results / "retrieval_error_analysis.csv", 0.3
    )

    class FixtureLLM(LLMProvider):
        def generate(self, system_prompt: str, user_prompt: str) -> str:
            return "TEST ONLY: " + json.loads(user_prompt)["CONTEXT"][0]["text"]

    # The test chooses a config explicitly; application settings are unchanged.
    evaluate_answers(questions, retriever, FixtureLLM(), settings, configs[1], results, manifest)
    evaluate_answers(
        questions,
        retriever,
        FixtureLLM(),
        settings,
        configs[1],
        results,
        manifest,
        out_of_scope=True,
    )
    evaluate_citations(
        questions, results / "generation_results.csv", results / "citation_results.csv"
    )
    manual = list(csv.DictReader((results / "answer_evaluation.csv").open()))
    manual[0].update(correctness_score="1", faithfulness_score="2", citation_score="2")
    write_csv(results / "answer_evaluation.csv", manual, ANSWER_COLUMNS)
    charts = generate_research_charts(results, tmp_path / "figures")
    assert {path.name for path in charts} == {
        "hit_at_k_comparison.png",
        "mrr_comparison.png",
        "retrieval_latency_comparison.png",
        "answer_correctness.png",
        "citation_accuracy.png",
        "out_of_scope_rejection.png",
    }
    report, tables = build_research_report(
        documents_dir, dataset, config_path, results, tmp_path / "docs"
    )
    assert "fixture_k5" in report.read_text()
    assert "Out-of-scope evaluation" in tables.read_text()
    original = dataset.read_text()
    dataset.write_text(original.replace("Fixture reference", "Edited reference"))
    with pytest.raises(ValueError, match="fingerprints"):
        build_research_report(documents_dir, dataset, config_path, results, tmp_path / "docs")
