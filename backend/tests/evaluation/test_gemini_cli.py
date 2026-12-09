"""Research CLI provider preflight and provenance, without model/API calls."""

from pathlib import Path

import pymupdf
import pytest

from app.core.config import Settings
from app.evaluation import research_cli
from app.evaluation.dataset_loader import CSV_COLUMNS
from app.evaluation.experiment_runner import load_experiments
from app.evaluation.research_corpus import EXPERIMENTS_PATH, discover_research_documents
from app.evaluation.research_io import research_manifest, write_csv, write_json


@pytest.mark.parametrize("selected,prior,expected", [
    ("gemini", "openai", "Do not mix"),
    ("openai", "legacy", "OPENAI_API_KEY"),
    ("gemini", None, "GEMINI_API_KEY"),
    ("gemini", "legacy_policy", "Do not mix"),
    ("gemini", "different_policy", "Do not mix"),
])
def test_cli_checks_selected_key_and_provider_provenance_before_indexing(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str],
    selected: str, prior: str | None, expected: str,
) -> None:
    documents = tmp_path / "documents"
    documents.mkdir()
    with pymupdf.open() as pdf:
        pdf.new_page().insert_text((72, 72), "Machine learning data.")
        pdf.save(documents / "lecture.pdf")
    mapping = discover_research_documents(documents)
    identifier = next(iter(mapping))
    dataset = tmp_path / "questions.csv"
    write_csv(dataset, [{
        "question_id": "Q1", "question": "What is machine learning?",
        "reference_answer": "Fixture reference for evaluation only.",
        "expected_document_id": identifier, "expected_document_name": "lecture.pdf",
        "expected_page_number": 1, "question_type": "DEFINITION", "notes": "TEST ONLY",
    }], CSV_COLUMNS)
    settings = Settings(
        _env_file=None, llm_provider=selected, llm_model_name="shared-model-alias",
        gemini_api_key="", openai_api_key="",
    )
    config = load_experiments(EXPERIMENTS_PATH)[0]
    output = tmp_path / "results"
    if prior is not None:
        manifest = research_manifest(dataset, mapping, settings)
        if prior == "legacy":
            manifest.pop("llm_provider")
        elif prior == "legacy_policy":
            manifest.pop("answer_policy", None)
        elif prior == "different_policy":
            manifest["answer_policy"] = {"version": "different-policy"}
        else:
            manifest["llm_provider"] = prior
        write_json(output / "generation_audit.json", {
            "manifest": manifest, "configuration": config.model_dump(),
        })
    monkeypatch.setattr(research_cli, "get_settings", lambda: settings)
    monkeypatch.setattr(
        research_cli, "build_research_indexer",
        lambda *args, **kwargs: pytest.fail("Provider preflight must precede indexing"),
    )
    result = research_cli.run_answer_evaluation([
        "--experiment-id", config.experiment_id, "--dataset", str(dataset),
        "--documents-directory", str(documents), "--output-directory", str(output),
    ])
    assert result == 1
    assert expected in capsys.readouterr().err
    assert not (output / "generation_results.csv").exists()
