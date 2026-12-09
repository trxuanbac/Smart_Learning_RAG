"""Measured evaluation of local test fixtures; never writes thesis result files."""

import csv
import json
import math
import os
from pathlib import Path
import subprocess
import sys

import pymupdf
import pytest

from app.core.config import Settings
from app.evaluation.evaluator import RetrievalEvaluator
from app.evaluation.schemas import EvaluationQuestion
from app.rag.chunker import DocumentChunker
from app.rag.document_loader import PDFDocumentLoader
from app.rag.embeddings.sentence_transformer import SentenceTransformerEmbeddingProvider
from app.rag.indexing_service import DocumentIndexingService
from app.rag.retriever import Retriever
from app.rag.text_cleaner import TextCleaner
from app.rag.vectorstores.chroma import ChromaVectorStore

pytestmark = pytest.mark.integration
BACKEND_DIR = Path(__file__).resolve().parents[2]


@pytest.fixture
def indexed_settings(tmp_path: Path, local_model: tuple[Path, int]) -> Settings:
    settings = Settings(
        _env_file=None, embedding_model_name=str(local_model[0]),
        embedding_cache_dir=tmp_path / "model-cache", chroma_persist_directory=tmp_path / "chroma",
    )
    provider = SentenceTransformerEmbeddingProvider(settings)
    store = ChromaVectorStore(settings)
    service = DocumentIndexingService(PDFDocumentLoader(), TextCleaner(), DocumentChunker(), provider, store)
    for document_id, text in (
        ("fixture-A", "Trí tuệ nhân tạo là gì?"),
        ("fixture-B", "Hôm nay trời có mưa không?"),
    ):
        path = tmp_path / f"{document_id}.pdf"
        with pymupdf.open() as document:
            document.new_page().insert_htmlbox(pymupdf.Rect(40, 40, 550, 300), f"<p>{text}</p>")
            document.save(path)
        service.index_pdf(str(path), document_id)
    return settings


@pytest.fixture
def fixture_questions() -> list[EvaluationQuestion]:
    """Include a deliberate wrong label to detect expected-source leakage."""
    return [
        EvaluationQuestion(
            question_id="fixture-hit", question="Trí tuệ nhân tạo là gì?",
            reference_answer="TEST FIXTURE ONLY", expected_document_id="fixture-A",
            expected_document_name="different-name-is-irrelevant.pdf", expected_page_number=1,
            question_type="FACTUAL", notes="Not research data",
        ),
        EvaluationQuestion(
            question_id="fixture-miss-at-one", question="Hôm nay trời có mưa không?",
            reference_answer="DELIBERATE WRONG LABEL FOR A TECHNICAL TEST",
            expected_document_id="fixture-A", expected_document_name="fixture-A.pdf",
            expected_page_number=1, question_type="FACTUAL", notes="Not research data",
        ),
        EvaluationQuestion(
            question_id="fixture-oos", question="Hôm nay trời có mưa không?",
            reference_answer="TEST FIXTURE ONLY", question_type="OUT_OF_SCOPE", notes="Not research data",
        ),
    ]


def test_actual_retriever_is_not_filtered_by_expected_document(
    indexed_settings: Settings, fixture_questions: list[EvaluationQuestion], tmp_path: Path,
) -> None:
    retriever = Retriever(
        SentenceTransformerEmbeddingProvider(indexed_settings), ChromaVectorStore(indexed_settings),
    )
    output = tmp_path / "measured-test-results"
    summary = RetrievalEvaluator(retriever).evaluate(fixture_questions, top_k=5, output_directory=output)
    with (output / "retrieval_results.csv").open(encoding="utf-8", newline="") as stream:
        rows = list(csv.DictReader(stream))
    assert rows[0]["top_1_document_id"] == "fixture-A"
    assert rows[0]["hit_at_1"] == "1"
    assert rows[1]["top_1_document_id"] == "fixture-B"
    assert rows[1]["hit_at_1"] == "0"
    assert rows[1]["hit_at_3"] == "1"
    assert rows[2]["hit_at_1"] == ""
    assert summary.hit_at_1 == 0.5
    assert summary.hit_at_3 == 1.0
    assert summary.mrr == 0.75
    assert all(math.isfinite(float(row["latency_ms"])) and float(row["latency_ms"]) >= 0 for row in rows)


def test_cli_measures_and_exports_from_real_indexed_test_pdfs(
    indexed_settings: Settings, fixture_questions: list[EvaluationQuestion], tmp_path: Path,
) -> None:
    dataset = tmp_path / "fixture-questions.csv"
    with dataset.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=list(EvaluationQuestion.model_fields))
        writer.writeheader()
        writer.writerows(question.model_dump() for question in fixture_questions)
    output = tmp_path / "cli-test-results"
    environment = os.environ.copy()
    environment.pop("PYTHONPATH", None)
    environment.update(
        EMBEDDING_MODEL_NAME=indexed_settings.embedding_model_name,
        EMBEDDING_CACHE_DIR=str(indexed_settings.embedding_cache_dir),
        CHROMA_PERSIST_DIRECTORY=str(indexed_settings.chroma_persist_directory), HF_HUB_OFFLINE="1",
    )
    result = subprocess.run(
        [sys.executable, str(BACKEND_DIR / "scripts/evaluate_retrieval.py"),
         "--dataset", str(dataset), "--top-k", "5", "--output-directory", str(output)],
        cwd=tmp_path, env=environment, capture_output=True, text=True, check=False,
    )
    assert result.returncode == 0, result.stderr
    assert "Questions: 3" in result.stdout
    assert "Scored questions: 2" in result.stdout
    assert "Average Retrieval Latency:" in result.stdout
    summary = json.loads((output / "retrieval_summary.json").read_text(encoding="utf-8"))
    assert summary["top_k"] == 5
    assert summary["total_questions"] == 3
    assert summary["scored_questions"] == 2
    assert summary["out_of_scope_questions"] == 1
    assert summary["average_retrieval_latency_ms"] >= 0
