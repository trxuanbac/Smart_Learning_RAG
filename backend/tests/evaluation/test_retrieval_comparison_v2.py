"""Analytical fixtures exercise mechanics; they are never research measurements."""

import csv
from importlib import import_module
import json
from pathlib import Path
from typing import Any

import pytest

from app.evaluation.dataset_loader import CSV_COLUMNS
from app.rag.embeddings.base import EmbeddingProvider


class LocalEmbedding(EmbeddingProvider):
    """Deterministic unit fixture; no downloaded model or network."""

    def __init__(self) -> None:
        self.questions: list[str] = []

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        raise AssertionError("Runner must reuse frozen document embeddings")

    def embed_query(self, text: str) -> list[float]:
        self.questions.append(text)
        return [1.0, 0.0]

    def get_dimension(self) -> int:
        return 2


def api() -> Any:
    return import_module("app.evaluation.retrieval_comparison_v2")


def corpus() -> Any:
    return api().FrozenComparisonCorpus.model_validate(
        {
            "embedding_model": "fixture-only",
            "embedding_dimension": 2,
            "documents": [
                {
                    "document_id": "doc",
                    "document_name": "lesson.pdf",
                    "source_sha256": "a" * 64,
                    "source_format": "PDF",
                    "location_type": "PAGE",
                    "locator_count": 3,
                }
            ],
            "records": [
                {
                    "chunk": {
                        "chunk_id": "generic",
                        "document_id": "doc",
                        "document_name": "lesson.pdf",
                        "page_number": 1,
                        "chunk_index": 0,
                        "text": "General networking overview.",
                    },
                    "embedding": [1.0, 0.0],
                },
                {
                    "chunk": {
                        "chunk_id": "exact",
                        "document_id": "doc",
                        "document_name": "lesson.pdf",
                        "page_number": 2,
                        "chunk_index": 1,
                        "text": "NL-DB-01 uses PostgreSQL and HTTP/2.",
                    },
                    "embedding": [0.6, 0.8],
                },
                {
                    "chunk": {
                        "chunk_id": "other",
                        "document_id": "doc",
                        "document_name": "lesson.pdf",
                        "page_number": 3,
                        "chunk_index": 2,
                        "text": "Other operations.",
                    },
                    "embedding": [-1.0, 0.0],
                },
            ],
        }
    )


def dataset(path: Path, *, oos: bool = True) -> Path:
    with path.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=CSV_COLUMNS)
        writer.writeheader()
        writer.writerow(
            {
                "question_id": "q1",
                "question": "NL-DB-01",
                "reference_answer": "SECRET GOLD MUST NEVER BECOME A QUERY",
                "expected_document_id": "doc",
                "expected_document_name": "lesson.pdf",
                "expected_page_number": 2,
                "question_type": "FACTUAL",
                "notes": "Test fixture",
            }
        )
        if oos:
            writer.writerow(
                {
                    "question_id": "oos",
                    "question": "Cooking recipes",
                    "reference_answer": "Outside scope",
                    "question_type": "OUT_OF_SCOPE",
                }
            )
    return path


def run(tmp_path: Path, **options: Any) -> Any:
    provider = options.pop("provider", LocalEmbedding())
    config = options.pop(
        "config", api().RetrievalComparisonV2Config(top_k=2, vector_top_k=3, keyword_top_k=3)
    )
    runner = api().RetrievalComparisonV2Runner(provider, embedding_model="fixture-only", **options)
    return runner.run(
        dataset(tmp_path / "questions.csv"), corpus(), config, tmp_path / "v2-output"
    ), provider


def test_three_real_modes_use_frozen_corpus_and_only_vector_modes_embed(tmp_path: Path) -> None:
    result, provider = run(tmp_path)
    bundle = result.bundle
    assert bundle.schema_version == "2"
    assert [row.strategy for row in bundle.observations] == [
        "vector",
        "bm25",
        "hybrid",
        "bm25",
        "hybrid",
        "vector",
    ]
    assert provider.questions == ["NL-DB-01", "NL-DB-01", "Cooking recipes", "Cooking recipes"]
    rows = {row.strategy: row for row in bundle.observations if row.question_id == "q1"}
    assert rows["vector"].sources[0].chunk_id == "generic"
    assert rows["bm25"].sources[0].chunk_id == "exact"
    assert rows["bm25"].sources[0].score > 0
    assert rows["bm25"].sources[0].score_kind == "BM25"
    assert rows["hybrid"].sources[0].chunk_id == "exact"
    assert all(
        [s.rank for s in row.sources] == list(range(1, len(row.sources) + 1))
        for row in bundle.observations
    )
    assert bundle.manifest.search_engine == "IN_MEMORY_EXACT_COSINE"
    assert bundle.summary["strategies"]["vector"]["metrics"]["mrr"]["value"] == 0.5
    assert bundle.summary["strategies"]["bm25"]["metrics"]["mrr"]["value"] == 1
    assert bundle.summary["strategies"]["vector"]["metrics"]["recall_at_k"]["value"] is None
    assert bundle.summary["strategies"]["vector"]["metrics"]["answer_refusal_rate"]["value"] is None
    assert not any(s == "hybrid_rerank" for s in bundle.summary["strategies"])


def test_repetitions_are_question_paired_not_independent_quality_samples(tmp_path: Path) -> None:
    config = api().RetrievalComparisonV2Config(
        top_k=2, repetitions=3, vector_top_k=3, keyword_top_k=3
    )
    result, _ = run(tmp_path, config=config)
    assert len(result.bundle.observations) == 18
    vector = result.bundle.summary["strategies"]["vector"]
    assert vector["metrics"]["mrr"]["denominator"] == 1
    assert vector["metrics"]["mrr"]["sample_count"] == 1
    assert vector["latency"]["invocation_count"] == 6
    assert vector["latency"]["question_count"] == 2
    assert vector["latency"]["p95_ms"] >= vector["latency"]["p50_ms"] >= 0
    paired = result.bundle.summary["paired_differences"]["bm25_minus_vector"]
    assert paired["mrr"]["sample_count"] == 1
    assert paired["mrr"]["value"] == 0.5
    assert paired["latency_ms"]["sample_count"] == 2


def test_vector_threshold_never_filters_bm25_or_raw_rrf(tmp_path: Path) -> None:
    config = api().RetrievalComparisonV2Config(
        top_k=2, vector_top_k=3, keyword_top_k=3, vector_score_threshold=0.8
    )
    result, _ = run(tmp_path, config=config)
    observed = {r.strategy: r for r in result.bundle.observations if r.question_id == "q1"}
    assert [s.chunk_id for s in observed["vector"].sources] == ["generic"]
    assert [s.chunk_id for s in observed["bm25"].sources] == ["exact"]
    assert "exact" in [s.chunk_id for s in observed["hybrid"].sources]


def test_fresh_reports_reject_existing_output_before_provider_calls(tmp_path: Path) -> None:
    output = tmp_path / "already"
    output.mkdir()
    marker = output / "keep.txt"
    marker.write_text("keep")
    provider = LocalEmbedding()
    with pytest.raises(ValueError, match="fresh|existing"):
        api().RetrievalComparisonV2Runner(provider, embedding_model="fixture-only").run(
            dataset(tmp_path / "questions.csv"),
            corpus(),
            api().RetrievalComparisonV2Config(),
            output,
        )
    assert provider.questions == []
    assert marker.read_text() == "keep"


def test_result_has_hashes_private_inputs_and_tamper_checked_summary(tmp_path: Path) -> None:
    result, _ = run(tmp_path)
    assert (
        result.bundle_path.is_file()
        and result.summary_path.is_file()
        and result.report_path.is_file()
    )
    assert result.bundle.manifest.dataset_sha256
    assert result.bundle.manifest.corpus_sha256
    assert result.bundle.manifest.configuration_sha256
    assert result.bundle.manifest.source_sha256
    assert not (result.output_directory / "incomplete.json").exists()
    assert "<table" in result.report_path.read_text()
    inspected = api().inspect_comparison_v2_bundle(result.bundle_path.read_bytes())
    assert inspected["verification_status"] == "IMPORTED_UNVERIFIED"
    changed = json.loads(result.bundle_path.read_text())
    changed["summary"]["strategies"]["vector"]["metrics"]["mrr"]["value"] = 0.99
    with pytest.raises(ValueError):
        api().inspect_comparison_v2_bundle(json.dumps(changed).encode())


@pytest.mark.parametrize(
    "change",
    [
        {"embedding": [0.0, 0.0]},
        {"embedding": [float("nan"), 0.0]},
        {"embedding": [1.0]},
        {"chunk": {"document_id": "foreign"}},
        {"chunk": {"page_number": 4}},
    ],
)
def test_invalid_or_foreign_corpus_records_are_rejected(change: dict[str, Any]) -> None:
    payload = corpus().model_dump()
    if "chunk" in change:
        payload["records"][0]["chunk"].update(change["chunk"])
    else:
        payload["records"][0].update(change)
    with pytest.raises(ValueError):
        api().FrozenComparisonCorpus.model_validate(payload)


def test_word_locator_is_segment_and_cannot_be_claimed_as_pdf_page() -> None:
    payload = corpus().model_dump()
    payload["documents"][0].update(
        document_name="lesson.docx", source_format="DOCX", location_type="SEGMENT"
    )
    for record in payload["records"]:
        record["chunk"]["document_name"] = "lesson.docx"
    frozen = api().FrozenComparisonCorpus.model_validate(payload)
    assert frozen.documents[0].location_type == "SEGMENT"
    payload["documents"][0]["location_type"] = "PAGE"
    with pytest.raises(ValueError):
        api().FrozenComparisonCorpus.model_validate(payload)


def test_real_pdf_and_docx_build_snapshot_preserving_original_bytes(tmp_path: Path) -> None:
    import pymupdf
    from tests.rag.test_word_document_loader import write_docx

    pdf_path, word_path = tmp_path / "lecture.pdf", tmp_path / "lecture.docx"
    with pymupdf.open() as pdf:
        pdf.new_page().insert_text((70, 70), "HTTP/2 overview")
        pdf.save(pdf_path)
    write_docx(
        word_path,
        "<w:p><w:r><w:t>Trí tuệ nhân tạo là gì?</w:t></w:r></w:p>"
        "<w:p><w:r><w:t>English learning documents.</w:t></w:r></w:p>",
    )
    before = pdf_path.read_bytes(), word_path.read_bytes()

    class BuilderEmbedding(LocalEmbedding):
        def embed_documents(self, texts: list[str]) -> list[list[float]]:
            return [[1.0, 0.0] for _ in texts]

    snapshot = api().build_frozen_comparison_corpus(
        {"pdf": str(pdf_path), "word": str(word_path)},
        BuilderEmbedding(),
        embedding_model="fixture-only",
    )
    assert {d.document_id: d.location_type for d in snapshot.documents} == {
        "pdf": "PAGE",
        "word": "SEGMENT",
    }
    assert before == (pdf_path.read_bytes(), word_path.read_bytes())
    assert any("Trí tuệ" in row.chunk.text for row in snapshot.records)
    assert not list(tmp_path.glob("*.converted.pdf"))


def test_invalid_configuration_and_mismatched_embedding_are_rejected(tmp_path: Path) -> None:
    for options in (
        {"top_k": True},
        {"vector_weight": -1.0},
        {"keyword_weight": 0.0, "vector_weight": 0.0},
        {"repetitions": 0},
        {"rrf_k": 0},
        {"vector_score_threshold": float("inf")},
    ):
        with pytest.raises(ValueError):
            api().RetrievalComparisonV2Config(**options)
    with pytest.raises(ValueError, match="model"):
        api().RetrievalComparisonV2Runner(LocalEmbedding(), embedding_model="different").run(
            dataset(tmp_path / "questions.csv"),
            corpus(),
            api().RetrievalComparisonV2Config(),
            tmp_path / "bad",
        )


def test_provider_failure_never_publishes_false_miss(tmp_path: Path) -> None:
    class FailingEmbedding(LocalEmbedding):
        def embed_query(self, text: str) -> list[float]:
            raise RuntimeError("Synthetic provider failure")

    with pytest.raises(RuntimeError):
        run(tmp_path, provider=FailingEmbedding())
    output = tmp_path / "v2-output"
    assert not (output / "retrieval_comparison_v2_bundle.json").exists()
    assert (output / "incomplete.json").exists()


def test_reranker_only_when_explicit_and_foreign_result_is_rejected(tmp_path: Path) -> None:
    class Reranker:
        def rerank(self, question: str, chunks: list[Any], top_n: int) -> list[Any]:
            return list(reversed(chunks))[:top_n]

    result, _ = run(tmp_path, reranker=Reranker(), reranker_name="fixture-reranker")
    assert "hybrid_rerank" in result.bundle.summary["strategies"]
    assert result.bundle.manifest.reranker_name == "fixture-reranker"

    class ForeignReranker:
        def rerank(self, question: str, chunks: list[Any], top_n: int) -> list[Any]:
            return [chunks[0].model_copy(update={"chunk_id": "foreign"})]

    other = tmp_path / "foreign-case"
    other.mkdir()
    with pytest.raises(ValueError, match="rerank|foreign|trusted"):
        run(other, reranker=ForeignReranker(), reranker_name="fixture-bad")


def test_explicit_exhaustive_gold_unlocks_only_supported_metrics(tmp_path: Path) -> None:
    module = api()
    path = dataset(tmp_path / "questions.csv")
    frozen = corpus()
    labels = module.ComparisonGold(
        dataset_sha256=module.sha256_file(path),
        corpus_sha256=module.canonical_hash(frozen.model_dump(mode="json")),
        questions=[
            module.QuestionGold(
                question_id="q1",
                relevance_complete=True,
                graded=True,
                sources=[
                    module.GoldSource(
                        document_id="doc", page_number=2, location_type="PAGE", grade=3
                    )
                ],
            ),
            module.QuestionGold(question_id="oos"),
        ],
    )
    result = module.RetrievalComparisonV2Runner(
        LocalEmbedding(), embedding_model="fixture-only"
    ).run(
        path,
        frozen,
        module.RetrievalComparisonV2Config(top_k=2),
        tmp_path / "complete",
        gold=labels,
    )
    bm25 = result.summary["strategies"]["bm25"]["metrics"]
    assert bm25["recall_at_k"]["value"] == 1
    assert bm25["precision_at_k"]["value"] == 0.5
    assert bm25["ndcg_at_k"]["value"] == 1


def test_import_cannot_rehash_foreign_or_out_of_bounds_gold_into_validity(tmp_path: Path) -> None:
    module = api()
    result, _ = run(tmp_path)
    payload = json.loads(result.bundle_path.read_text())
    payload["gold"]["questions"][0]["sources"][0]["page_number"] = 99
    payload["manifest"]["gold_sha256"] = module.canonical_hash(payload["gold"])
    metric_module = import_module("app.evaluation.retrieval_comparison_v2_metrics")
    payload["summary"] = metric_module.summarize_observations(
        result.bundle.observations,
        result.bundle.questions,
        module.ComparisonGold.model_validate(payload["gold"]),
        result.bundle.manifest.configuration,
    )
    with pytest.raises(ValueError):
        module.inspect_comparison_v2_bundle(json.dumps(payload).encode())


def test_import_cannot_reorder_counterbalanced_methods(tmp_path: Path) -> None:
    module = api()
    result, _ = run(tmp_path)
    payload = json.loads(result.bundle_path.read_text())
    payload["observations"][0], payload["observations"][1] = (
        payload["observations"][1],
        payload["observations"][0],
    )
    with pytest.raises(ValueError):
        module.inspect_comparison_v2_bundle(json.dumps(payload).encode())


def test_dataset_edit_during_measurement_rejects_publication(tmp_path: Path) -> None:
    class EditingEmbedding(LocalEmbedding):
        def embed_query(self, text: str) -> list[float]:
            with (tmp_path / "questions.csv").open("a") as stream:
                stream.write("\n")
            return super().embed_query(text)

    with pytest.raises(ValueError, match="changed"):
        run(tmp_path, provider=EditingEmbedding())
    assert not (tmp_path / "v2-output" / "retrieval_comparison_v2_bundle.json").exists()


def test_real_bm25_scores_preserve_unicode_command_token_order() -> None:
    from app.rag.lexical import rank_lexical, score_lexical

    texts = ["đồng bộ HTTP/2 --hard", "đồng bộ HTTP 2 hard", "English DNS overview"]
    assert [
        index for index, score in score_lexical("ĐỒNG BỘ HTTP/2 --hard", texts) if score > 0
    ] == rank_lexical("ĐỒNG BỘ HTTP/2 --hard", texts)
    assert score_lexical("HTTP/2 --hard", texts)[0][0] == 0
