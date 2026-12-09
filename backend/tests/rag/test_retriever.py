"""Test retrieval filtering and the interactive CLI without an LLM."""

import math
import os
from pathlib import Path
import subprocess
import sys
from unittest.mock import create_autospec

import pytest

from app.core.config import Settings
from app.core.exceptions import EmbeddingError, VectorStoreError
from app.rag.embeddings.base import EmbeddingProvider
from app.rag.embeddings.sentence_transformer import SentenceTransformerEmbeddingProvider
from app.rag.retriever import Retriever
from app.rag.schemas import DocumentChunk, RetrievedChunk
from app.rag.vectorstores.base import VectorStore
from app.rag.vectorstores.chroma import ChromaVectorStore

BACKEND_DIR = Path(__file__).resolve().parents[2]
QUESTION = "Trí tuệ nhân tạo là gì?"


def make_candidate(chunk_id: str, score: float, rank: int) -> RetrievedChunk:
    return RetrievedChunk(
        chunk_id=chunk_id, document_id="doc-1", document_name="giao_trinh_ai.pdf",
        page_number=3, chunk_index=rank - 1, text="Trí tuệ nhân tạo — dữ liệu học tập.",
        score=score, rank=rank,
    )


@pytest.fixture
def candidates() -> list[RetrievedChunk]:
    return [make_candidate("a", 0.9, 1), make_candidate("b", 0.6, 3), make_candidate("c", -0.1, 5)]


@pytest.fixture
def retriever(candidates: list[RetrievedChunk]) -> Retriever:
    """Isolate Retriever's own threshold/rank logic from inference and storage."""
    provider = create_autospec(EmbeddingProvider, instance=True)
    provider.embed_query.return_value = [1.0, 0.0]
    store = create_autospec(VectorStore, instance=True)
    store.search.return_value = candidates
    return Retriever(embedding_provider=provider, vector_store=store)


def test_unfiltered_results_preserve_content_and_normalize_ranks(
    retriever: Retriever, candidates: list[RetrievedChunk],
) -> None:
    results = retriever.retrieve(QUESTION)
    assert [result.rank for result in results] == [1, 2, 3]
    assert [result.model_dump(exclude={"rank"}) for result in results] == [
        candidate.model_dump(exclude={"rank"}) for candidate in candidates
    ]


@pytest.mark.parametrize(("threshold", "expected_ids"), [
    (0.6, ["a", "b"]), (0.0, ["a", "b"]), (0.9, ["a"]),
    (1.0, []), (-1.0, ["a", "b", "c"]),
])
def test_threshold_is_inclusive_and_reindexes_kept_results(
    retriever: Retriever, threshold: float, expected_ids: list[str],
) -> None:
    results = retriever.retrieve(QUESTION, score_threshold=threshold)
    assert [result.chunk_id for result in results] == expected_ids
    assert [result.rank for result in results] == list(range(1, len(expected_ids) + 1))


def test_filtering_does_not_mutate_store_owned_results(
    retriever: Retriever, candidates: list[RetrievedChunk],
) -> None:
    before = [candidate.model_dump() for candidate in candidates]
    results = retriever.retrieve(QUESTION, score_threshold=0.6)
    results[0].text = "Changed by the caller"
    assert [candidate.model_dump() for candidate in candidates] == before


@pytest.mark.parametrize("question", ["", " \t\n", "\u00a0\u2003"])
def test_blank_questions_fail_before_calling_dependencies(question: str) -> None:
    provider = create_autospec(EmbeddingProvider, instance=True)
    provider.embed_query.side_effect = AssertionError("Embedding must not run")
    store = create_autospec(VectorStore, instance=True)
    store.search.side_effect = AssertionError("Search must not run")
    with pytest.raises(ValueError, match="question"):
        Retriever(provider, store).retrieve(question)


@pytest.mark.parametrize("top_k", [0, -1, True, 1.5])
def test_invalid_top_k_fails_before_embedding(top_k: int) -> None:
    provider = create_autospec(EmbeddingProvider, instance=True)
    provider.embed_query.side_effect = AssertionError("Embedding must not run")
    with pytest.raises(ValueError, match="top_k"):
        Retriever(provider, create_autospec(VectorStore, instance=True)).retrieve(QUESTION, top_k=top_k)


@pytest.mark.parametrize("threshold", [math.nan, math.inf, -math.inf, True])
def test_invalid_threshold_fails_before_embedding(threshold: float) -> None:
    provider = create_autospec(EmbeddingProvider, instance=True)
    provider.embed_query.side_effect = AssertionError("Embedding must not run")
    with pytest.raises(ValueError, match="score_threshold"):
        Retriever(provider, create_autospec(VectorStore, instance=True)).retrieve(
            QUESTION, score_threshold=threshold,
        )


def test_embedding_failure_propagates_without_searching() -> None:
    provider = create_autospec(EmbeddingProvider, instance=True)
    provider.embed_query.side_effect = EmbeddingError("Model unavailable")
    store = create_autospec(VectorStore, instance=True)
    store.search.side_effect = AssertionError("Search must not run")
    with pytest.raises(EmbeddingError, match="Model unavailable"):
        Retriever(provider, store).retrieve(QUESTION)


def test_store_failure_is_not_treated_as_an_empty_search() -> None:
    provider = create_autospec(EmbeddingProvider, instance=True)
    provider.embed_query.return_value = [1.0, 0.0]
    store = create_autospec(VectorStore, instance=True)
    store.search.side_effect = VectorStoreError("Store unavailable")
    with pytest.raises(VectorStoreError, match="Store unavailable"):
        Retriever(provider, store).retrieve(QUESTION)


@pytest.fixture
def settings(tmp_path: Path, local_model: tuple[Path, int]) -> Settings:
    return Settings(
        _env_file=None, embedding_model_name=str(local_model[0]),
        embedding_cache_dir=tmp_path / "model-cache", chroma_persist_directory=tmp_path / "chroma",
    )


def seed_store(settings: Settings) -> tuple[EmbeddingProvider, VectorStore]:
    """Persist real local-model vectors to exercise query embedding and scoping."""
    provider = SentenceTransformerEmbeddingProvider(settings)
    store = ChromaVectorStore(settings)
    chunks = [
        DocumentChunk(
            chunk_id="ai", document_id="doc-A", document_name="ai.pdf",
            page_number=2, chunk_index=0, text=QUESTION,
        ),
        DocumentChunk(
            chunk_id="weather", document_id="doc-B", document_name="weather.pdf",
            page_number=5, chunk_index=0, text="Hôm nay trời có mưa không?",
        ),
    ]
    store.add_chunks(chunks, provider.embed_documents([chunk.text for chunk in chunks]))
    return provider, store


@pytest.mark.integration
def test_real_query_embedding_search_top_k_and_document_scope(settings: Settings) -> None:
    provider, store = seed_store(settings)
    retriever = Retriever(provider, store)
    results = retriever.retrieve(QUESTION, top_k=1)
    assert len(results) == 1
    assert results[0].chunk_id == "ai"
    assert results[0].text == QUESTION
    assert results[0].page_number == 2
    scoped = retriever.retrieve(QUESTION, document_ids=["doc-B"])
    assert [result.chunk_id for result in scoped] == ["weather"]
    assert scoped[0].rank == 1
    assert retriever.retrieve(QUESTION, document_ids=[]) == []
    assert retriever.retrieve(QUESTION, document_ids=["missing"]) == []
    assert retriever.retrieve(QUESTION, score_threshold=2.0) == []


@pytest.mark.integration
def test_real_empty_store_returns_no_matches(settings: Settings) -> None:
    retriever = Retriever(SentenceTransformerEmbeddingProvider(settings), ChromaVectorStore(settings))
    assert retriever.retrieve(QUESTION) == []


def run_cli(settings: Settings, questions: str, *arguments: str) -> subprocess.CompletedProcess[str]:
    environment = os.environ.copy()
    environment.pop("PYTHONPATH", None)
    environment.update(
        EMBEDDING_MODEL_NAME=settings.embedding_model_name,
        EMBEDDING_CACHE_DIR=str(settings.embedding_cache_dir),
        CHROMA_PERSIST_DIRECTORY=str(settings.chroma_persist_directory), HF_HUB_OFFLINE="1",
    )
    return subprocess.run(
        [sys.executable, str(BACKEND_DIR / "scripts/search_documents.py"), *arguments],
        cwd=settings.chroma_persist_directory.parent, env=environment,
        input=questions, text=True, capture_output=True, check=False,
    )


@pytest.mark.integration
def test_cli_handles_multiple_questions_and_displays_all_fields(settings: Settings) -> None:
    seed_store(settings)
    result = run_cli(settings, f"\n{QUESTION}\nHôm nay trời có mưa không?\n", "--top-k", "1")
    assert result.returncode == 0, result.stderr
    assert result.stdout.count("Result 1") == 2
    assert result.stdout.count("Question:") == 4
    for label in ("Rank: 1", "Score:", "Document:", "Page:", "Chunk ID:", "Text:"):
        assert label in result.stdout
    assert "Document: ai.pdf" in result.stdout
    assert "Document: weather.pdf" in result.stdout
    assert QUESTION in result.stdout
    assert "question" in result.stderr
    assert "Traceback" not in result.stderr


@pytest.mark.integration
def test_cli_reports_no_results_when_threshold_filters_everything(settings: Settings) -> None:
    seed_store(settings)
    result = run_cli(settings, f"{QUESTION}\n", "--score-threshold", "2")
    assert result.returncode == 0, result.stderr
    assert "No relevant information found." in result.stdout
    assert "Result 1" not in result.stdout


@pytest.mark.integration
def test_cli_passes_document_filter(settings: Settings) -> None:
    seed_store(settings)
    result = run_cli(settings, f"{QUESTION}\n", "--document-ids", "doc-B")
    assert result.returncode == 0, result.stderr
    assert "Document: weather.pdf" in result.stdout
    assert "Document: ai.pdf" not in result.stdout


@pytest.mark.integration
def test_cli_distinguishes_model_failure_from_no_matches(settings: Settings) -> None:
    invalid = settings.model_copy(update={"embedding_model_name": str(settings.embedding_cache_dir / "missing-model")})
    result = run_cli(invalid, f"{QUESTION}\n")
    assert result.returncode == 1
    assert "Error:" in result.stderr
    assert "No relevant information found." not in result.stdout
    assert "Traceback" not in result.stderr
