"""Synthetic fixtures verify comparison mechanics, never thesis measurements."""

import csv
import json

import pymupdf
import pytest

from app.evaluation.retrieval_comparison import (
    ComparisonConfig,
    RetrievalComparisonRunner,
    inspect_comparison_bundle,
)
from app.rag.chunker import DocumentChunker
from app.rag.document_loader import PDFDocumentLoader
from app.rag.embeddings.base import EmbeddingProvider
from app.rag.indexing_service import DocumentIndexingService
from app.rag.lexical import rank_lexical
from app.rag.schemas import DocumentChunk, RetrievedChunk
from app.rag.text_cleaner import TextCleaner
from app.rag.vectorstores.base import VectorStore


class FixtureEmbedding(EmbeddingProvider):
    def __init__(self) -> None:
        self.queries: list[str] = []

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        return [[1.0, 0.0] for _ in texts]

    def embed_query(self, text: str) -> list[float]:
        self.queries.append(text)
        return [1.0, 0.0]

    def get_dimension(self) -> int:
        return 2


class FixtureStore(VectorStore):
    def __init__(self) -> None:
        self.chunks: list[DocumentChunk] = []
        self.clear_count = 0

    def add_chunks(self, chunks, embeddings) -> None:
        self.chunks.extend(chunks)

    def search(self, query_embedding, top_k, document_ids=None) -> list[RetrievedChunk]:
        selected = [c for c in self.chunks if document_ids is None or c.document_id in document_ids]
        return [
            RetrievedChunk(**c.model_dump(), score=0.8, rank=i + 1)
            for i, c in enumerate(selected[:top_k])
        ]

    def search_lexical(
        self, question, query_embedding, top_k, document_ids=None, *, max_chunks=5000
    ):
        chunks = [c for c in self.chunks if document_ids is None or c.document_id in document_ids]
        return [
            RetrievedChunk(**chunks[index].model_dump(), score=0.8, rank=i + 1)
            for i, index in enumerate(rank_lexical(question, [c.text for c in chunks])[:top_k])
        ]

    def delete_document(self, document_id) -> None:
        self.chunks = [c for c in self.chunks if c.document_id != document_id]

    def clear(self) -> None:
        self.clear_count += 1
        self.chunks = []


@pytest.fixture
def inputs(tmp_path):
    pdf_path = tmp_path / "fixture.pdf"
    with pymupdf.open() as pdf:
        pdf.new_page().insert_text((72, 72), "Networking introduction")
        pdf.new_page().insert_text((72, 72), "DNS resolves domain names")
        pdf.save(pdf_path)
    dataset = tmp_path / "questions.csv"
    with dataset.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(
            stream,
            fieldnames=[
                "question_id",
                "question",
                "reference_answer",
                "expected_document_id",
                "expected_document_name",
                "expected_page_number",
                "question_type",
                "notes",
            ],
        )
        writer.writeheader()
        writer.writerow(
            dict(
                question_id="fixture-1",
                question="DNS?",
                reference_answer="SECRET ANSWER NOT A QUERY",
                expected_document_id="doc",
                expected_document_name="fixture.pdf",
                expected_page_number=2,
                question_type="DEFINITION",
                notes="Fixture only",
            )
        )
        writer.writerow(
            dict(
                question_id="fixture-oos",
                question="Cooking?",
                reference_answer="Not in scope",
                question_type="OUT_OF_SCOPE",
            )
        )
    embedding, store = FixtureEmbedding(), FixtureStore()
    indexer = DocumentIndexingService(
        PDFDocumentLoader(), TextCleaner(), DocumentChunker(), embedding, store
    )
    runner = RetrievalComparisonRunner(
        indexer, embedding, store, embedding_model="fixture-only", isolated_index=True
    )
    return runner, dataset, {"doc": str(pdf_path)}, embedding, store


def test_shared_index_paired_scores_oos_and_finite_reports(inputs, tmp_path):
    runner, dataset, documents, embedding, store = inputs
    output = tmp_path / "new-run"
    result = runner.run(dataset, documents, ComparisonConfig(), output)
    assert store.clear_count == 1
    assert embedding.queries == ["DNS?", "DNS?", "Cooking?", "Cooking?"]
    assert result["strategies"]["vector"]["hit_at_1"] == 0
    assert result["strategies"]["hybrid"]["hit_at_1"] == 1
    assert result["strategies"]["vector"]["mrr"] == 0.5
    assert result["paired_differences"]["hit_at_1"] == 1
    assert result["strategies"]["vector"]["out_of_scope_candidate_false_positive_rate"] == 1
    assert result["scored_questions"] == 1
    assert result["out_of_scope_questions"] == 1
    assert result["latency_question_count"] == 2
    for strategy in result["strategies"].values():
        assert strategy["latency_p95_ms"] >= strategy["latency_p50_ms"] >= 0
    bundle = json.loads((output / "retrieval_comparison_bundle.json").read_text())
    assert bundle["manifest"]["dataset_sha256"]
    assert bundle["manifest"]["documents"]["doc"]["sha256"]
    assert "reference_answer" not in json.dumps(bundle)
    assert [r["first_strategy"] for r in bundle["rows"]] == ["vector", "hybrid"]
    inspected = inspect_comparison_bundle(json.dumps(bundle).encode())
    assert inspected["summary"] == result
    assert inspected["verification_status"] == "IMPORTED_UNVERIFIED"
    assert (output / "retrieval_comparison_report.html").is_file()
    assert (output / "retrieval_comparison_metrics.svg").is_file()
    assert len(list(csv.DictReader((output / "retrieval_comparison_results.csv").open()))) == 2


def test_existing_output_refused_before_mutating_index(inputs, tmp_path):
    runner, dataset, documents, embedding, store = inputs
    output = tmp_path / "already-exists"
    output.mkdir()
    marker = output / "keep.txt"
    marker.write_text("unchanged")
    with pytest.raises(ValueError, match="fresh"):
        runner.run(dataset, documents, ComparisonConfig(), output)
    assert store.clear_count == 0
    assert embedding.queries == []
    assert marker.read_text() == "unchanged"


def test_requires_isolated_index_and_valid_config(inputs, tmp_path):
    runner, dataset, documents, embedding, store = inputs
    with pytest.raises(ValueError, match="isolated"):
        RetrievalComparisonRunner(
            runner._indexer, embedding, store, embedding_model="fixture", isolated_index=False
        ).run(dataset, documents, ComparisonConfig(), tmp_path / "run")
    for options in (
        {"top_k": 3},
        {"score_threshold": float("nan")},
        {"chunk_size": 50, "chunk_overlap": 50},
    ):
        with pytest.raises(ValueError):
            ComparisonConfig(**options)


def test_failure_is_not_published_as_a_miss(inputs, tmp_path, monkeypatch):
    runner, dataset, documents, embedding, store = inputs

    def fail(text):
        raise RuntimeError("fixture storage failure")

    monkeypatch.setattr(embedding, "embed_query", fail)
    output = tmp_path / "failed-run"
    with pytest.raises(RuntimeError, match="fixture storage"):
        runner.run(dataset, documents, ComparisonConfig(), output)
    assert not (output / "retrieval_comparison_summary.json").exists()
    assert not (output / "retrieval_comparison_bundle.json").exists()


def test_modified_dataset_during_measurement_is_rejected(inputs, tmp_path, monkeypatch):
    runner, dataset, documents, embedding, store = inputs

    def mutate(text):
        with dataset.open("a") as stream:
            stream.write("\n")
        return [1.0, 0.0]

    monkeypatch.setattr(embedding, "embed_query", mutate)
    with pytest.raises(ValueError, match="changed"):
        runner.run(dataset, documents, ComparisonConfig(), tmp_path / "changed-run")
    assert not (tmp_path / "changed-run/retrieval_comparison_bundle.json").exists()


def test_import_recomputes_summary_and_rejects_inconsistent_or_unsafe_bundles(inputs, tmp_path):
    runner, dataset, documents, embedding, store = inputs
    runner.run(
        dataset, documents, ComparisonConfig(score_threshold=0.9), tmp_path / "threshold-run"
    )
    bundle = json.loads((tmp_path / "threshold-run/retrieval_comparison_bundle.json").read_text())
    inspected = inspect_comparison_bundle(json.dumps(bundle).encode())
    assert (
        inspected["summary"]["strategies"]["vector"]["out_of_scope_candidate_false_positive_rate"]
        == 0
    )
    bundle["summary"]["strategies"]["vector"]["hit_at_1"] = 1
    with pytest.raises(ValueError, match="summary"):
        inspect_comparison_bundle(json.dumps(bundle).encode())
    with pytest.raises(ValueError):
        inspect_comparison_bundle(b'{"path":"/etc/passwd"}')
    with pytest.raises(ValueError, match="large"):
        inspect_comparison_bundle(b" " * (4 * 1024 * 1024 + 1))


def test_report_escapes_untrusted_question_text(inputs, tmp_path):
    runner, dataset, documents, embedding, store = inputs
    contents = dataset.read_text()
    dataset.write_text(contents.replace("DNS?", "<script>alert(1)</script>"))
    output = tmp_path / "escape-run"
    runner.run(dataset, documents, ComparisonConfig(), output)
    report = (output / "retrieval_comparison_report.html").read_text()
    assert "<script>" not in report
    assert "&lt;script&gt;alert(1)&lt;/script&gt;" in report
    assert "Content-Security-Policy" in report
    assert "connect-src 'none'" in report


def test_import_rejects_duplicate_json_keys(inputs, tmp_path):
    runner, dataset, documents, embedding, store = inputs
    output = tmp_path / "duplicate-keys"
    runner.run(dataset, documents, ComparisonConfig(), output)
    payload = (output / "retrieval_comparison_bundle.json").read_text()
    payload = payload.replace(
        '"schema_version": "1",', '"schema_version": "1", "schema_version": "1",', 1
    )
    with pytest.raises(ValueError, match="Duplicate"):
        inspect_comparison_bundle(payload.encode())


def test_only_oos_is_unscored_and_uses_explicit_candidate_denominator(inputs, tmp_path):
    runner, dataset, documents, embedding, store = inputs
    with dataset.open(newline="") as stream:
        reader = csv.DictReader(stream)
        columns = reader.fieldnames
        rows = [row for row in reader if row["question_type"] == "OUT_OF_SCOPE"]
    with dataset.open("w", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=columns)
        writer.writeheader()
        writer.writerows(rows)
    result = runner.run(dataset, documents, ComparisonConfig(), tmp_path / "only-oos")
    assert result["scored_questions"] == 0
    for strategy in result["strategies"].values():
        assert strategy["hit_at_1"] is None
        assert strategy["mrr"] is None
        assert strategy["out_of_scope_candidate_false_positive_rate"] == 1
    assert result["paired_differences"]["hit_at_1"] is None
    assert result["paired_differences"]["out_of_scope_candidate_false_positive_rate"] == 0


def test_completed_bundle_is_inspected_through_admin_http_boundary(inputs, tmp_path):
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    from app.api.dependencies import require_admin
    from app.api.v1.retrieval_comparisons import router

    runner, dataset, documents, embedding, store = inputs
    output = tmp_path / "http-inspection"
    summary = runner.run(dataset, documents, ComparisonConfig(), output)
    app = FastAPI()
    app.dependency_overrides[require_admin] = lambda: object()
    app.include_router(router, prefix="/api/v1")
    response = TestClient(app).post(
        "/api/v1/research/retrieval-comparisons/inspect",
        files={
            "file": (
                "retrieval_comparison_bundle.json",
                (output / "retrieval_comparison_bundle.json").read_bytes(),
                "application/json",
            )
        },
    )
    assert response.status_code == 200
    assert response.json()["summary"] == summary
    assert response.json()["verification_status"] == "IMPORTED_UNVERIFIED"
    assert "reference_answer" not in response.text
