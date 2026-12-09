"""Exercise CLI entrypoints with real temporary storage and deterministic vectors."""

import builtins
import csv
import json
import logging
from pathlib import Path

import pymupdf
import pytest
from pydantic import SecretStr

from app.core.config import Settings
from app.evaluation import research_cli
from app.evaluation.dataset_loader import CSV_COLUMNS
from app.evaluation.research_corpus import discover_research_documents
from app.evaluation.research_io import write_csv
from app.rag.embeddings.base import EmbeddingProvider
from app.rag.llms.base import LLMProvider
from app.rag.schemas import DocumentChunk
from app.rag.vectorstores.chroma import ChromaVectorStore
from scripts import chat_rag, evaluate_retrieval, measure_performance, run_experiments, search_documents


class FixtureEmbeddings(EmbeddingProvider):
    """Replace only inference; all ranking, indexing, IO and CLI work is real."""

    def embed_query(self, text: str) -> list[float]:
        return [1.0, 0.0]

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        return [[0.6, 0.8] if "--hard" in text else [1.0, 0.0] for text in texts]

    def get_dimension(self) -> int:
        return 2


@pytest.fixture
def cli_fixture(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    pdf_path = tmp_path / "lecture.pdf"
    with pymupdf.open() as pdf:
        pdf.new_page().insert_text((72, 72), "General configuration instructions.")
        pdf.new_page().insert_text((72, 72), "git reset --hard")
        pdf.save(pdf_path)
    dataset = tmp_path / "questions.csv"
    write_csv(dataset, [{
        "question_id": "fixture", "question": "--hard", "reference_answer": "Test fixture only",
        "expected_document_id": "allowed", "expected_document_name": "lecture.pdf",
        "expected_page_number": 2, "question_type": "FACTUAL", "notes": "TEST ONLY",
    }], CSV_COLUMNS)
    settings = Settings(
        _env_file=None, chroma_persist_directory=tmp_path / "application-index",
        rag_hybrid_enabled=True, rag_lexical_max_chunks=10,
    )
    for module in (chat_rag, search_documents, evaluate_retrieval, measure_performance, run_experiments):
        monkeypatch.setattr(module, "get_settings", lambda: settings)
    for module in (chat_rag, search_documents, evaluate_retrieval, run_experiments):
        monkeypatch.setattr(module, "SentenceTransformerEmbeddingProvider", lambda configuration: FixtureEmbeddings())
    monkeypatch.setattr(
        "app.rag.embeddings.sentence_transformer.SentenceTransformerEmbeddingProvider",
        lambda configuration: FixtureEmbeddings(),
    )
    logger = logging.getLogger("app")
    previous_handlers = logger.handlers[:]
    yield settings, pdf_path, dataset
    logger.handlers[:] = previous_handlers


def seed(settings: Settings) -> None:
    store = ChromaVectorStore(settings)
    store.add_chunks([
        DocumentChunk(
            chunk_id=identifier, document_id="allowed", document_name="lecture.pdf",
            page_number=page, chunk_index=page - 1, text=text,
        )
        for identifier, page, text in [
            ("generic", 1, "General configuration instructions."),
            ("exact", 2, "git reset --hard"),
        ]
    ], [[1.0, 0.0], [0.6, 0.8]])


def test_search_cli_uses_configured_hybrid_order(cli_fixture, monkeypatch, capsys) -> None:
    settings, _, _ = cli_fixture
    seed(settings)
    prompts = iter(["--hard"])

    def read_question(prompt):
        try:
            return next(prompts)
        except StopIteration:
            raise EOFError from None

    monkeypatch.setattr(builtins, "input", read_question)
    assert search_documents.main(["--top-k", "1"]) == 0
    output = capsys.readouterr().out
    assert "Chunk ID: exact" in output
    assert "Chunk ID: generic" not in output
    assert "Score: 0.600000" in output


def test_chat_cli_uses_hybrid_order_in_its_actual_prompt(cli_fixture, monkeypatch, capsys) -> None:
    settings, _, _ = cli_fixture
    seed(settings)

    class FixtureLLM(LLMProvider):
        def generate(self, system_prompt, user_prompt):
            context = json.loads(user_prompt)["CONTEXT"]
            return f"First evidence: {context[0]['chunk_id']} [1](source:{context[0]['chunk_id']})."

    monkeypatch.setattr(chat_rag, "create_llm_provider", lambda configuration: FixtureLLM())
    prompts = iter(["--hard"])

    def read_question(prompt):
        try:
            return next(prompts)
        except StopIteration:
            raise EOFError from None

    monkeypatch.setattr(builtins, "input", read_question)
    assert chat_rag.main() == 0
    assert "First evidence: exact" in capsys.readouterr().out


def test_evaluation_cli_measures_configured_hybrid_results(cli_fixture, tmp_path) -> None:
    settings, _, dataset = cli_fixture
    seed(settings)
    output = tmp_path / "evaluation"
    assert evaluate_retrieval.main(["--dataset", str(dataset), "--output-directory", str(output)]) == 0
    with (output / "retrieval_results.csv").open() as stream:
        rows = list(csv.DictReader(stream))
    assert rows[0]["top_1_page_number"] == "2"
    assert rows[0]["hit_at_1"] == "1"


def test_experiment_cli_uses_hybrid_and_records_its_actual_mode(cli_fixture, tmp_path, monkeypatch) -> None:
    _, pdf_path, dataset = cli_fixture
    monkeypatch.setattr(run_experiments, "BACKEND_DIR", tmp_path / "backend")
    config = tmp_path / "experiments.yaml"
    config.write_text("experiments:\n  - experiment_id: fixture\n    chunk_size: 500\n    chunk_overlap: 100\n    top_k: 5\n")
    output = tmp_path / "experiments"
    assert run_experiments.main([
        "--document", f"allowed={pdf_path}", "--dataset", str(dataset),
        "--config", str(config), "--output-directory", str(output),
    ]) == 0
    with (output / "retrieval_experiments.csv").open() as stream:
        rows = list(csv.DictReader(stream))
    assert rows[0]["hit_at_1"] == "1.0"
    manifest = json.loads((output / "retrieval_manifest.json").read_text())
    assert manifest["retrieval_mode"] == "hybrid-bm25-vector-rrf"
    assert manifest["ocr_enabled"] is False


def test_performance_cli_keeps_research_native_text_and_configured_scan_limit(
    cli_fixture, tmp_path, monkeypatch, capsys,
) -> None:
    settings, pdf_path, _ = cli_fixture
    settings = settings.model_copy(update={"rag_lexical_max_chunks": 1, "ocr_enabled": True})
    monkeypatch.setattr(measure_performance, "get_settings", lambda: settings)
    output = tmp_path / "performance.csv"
    assert measure_performance.main([
        str(pdf_path), "--document-id", "allowed", "--question=--hard",
        "--output", str(output),
    ]) == 1
    assert "Lexical search scope exceeds" in capsys.readouterr().err
    assert not output.exists()


def test_performance_csv_records_the_retrieval_algorithm(cli_fixture, tmp_path) -> None:
    _, pdf_path, _ = cli_fixture
    output = tmp_path / "performance.csv"
    assert measure_performance.main([
        str(pdf_path), "--document-id", "allowed", "--question=--hard", "--output", str(output),
    ]) == 0
    with output.open() as stream:
        rows = list(csv.DictReader(stream))
    assert rows[0]["retrieval_mode"] == "hybrid-bm25-vector-rrf"
    assert rows[0]["hybrid_enabled"] == "True"
    assert rows[0]["lexical_max_chunks"] == "10"
    assert rows[0]["ocr_enabled"] == "False"


def test_generation_cli_measures_hybrid_evidence_and_records_matching_policy(
    cli_fixture, tmp_path, monkeypatch,
) -> None:
    settings, pdf_path, dataset = cli_fixture
    mapping = discover_research_documents(pdf_path.parent)
    identifier = next(iter(mapping))
    with dataset.open() as stream:
        rows = list(csv.DictReader(stream))
    rows[0]["expected_document_id"] = identifier
    write_csv(dataset, rows, CSV_COLUMNS)
    settings = settings.model_copy(update={
        "openai_api_key": SecretStr("fixture-key-never-sent"), "rag_require_citations": True,
    })

    class FixtureLLM(LLMProvider):
        def generate(self, system_prompt, user_prompt):
            context = json.loads(user_prompt)["CONTEXT"]
            return f"Command [1](source:{context[0]['chunk_id']})."

    monkeypatch.setattr(research_cli, "get_settings", lambda: settings)
    monkeypatch.setattr(research_cli, "create_llm_provider", lambda configuration: FixtureLLM())
    config = tmp_path / "generation.yaml"
    config.write_text("experiments:\n  - experiment_id: fixture\n    chunk_size: 500\n    chunk_overlap: 100\n    top_k: 1\n")
    output = tmp_path / "generation"
    assert research_cli.run_answer_evaluation([
        "--experiment-id", "fixture", "--config", str(config), "--dataset", str(dataset),
        "--documents-directory", str(pdf_path.parent), "--output-directory", str(output),
    ]) == 0
    with (output / "generation_results.csv").open() as stream:
        generated = list(csv.DictReader(stream))
    assert json.loads(generated[0]["sources"])[0]["page_number"] == 2
    audit = json.loads((output / "generation_audit.json").read_text())
    assert audit["manifest"]["retrieval_mode"] == "hybrid-bm25-vector-rrf"
    assert audit["manifest"]["answer_policy"]["version"] == "scoped-summary-and-context-v4"
    assert audit["manifest"]["answer_policy"]["require_citations"] is True
    assert "fixture-key-never-sent" not in json.dumps(audit)
