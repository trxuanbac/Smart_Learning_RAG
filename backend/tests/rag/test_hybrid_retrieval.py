"""Test opt-in lexical retrieval using stored vectors in temporary Chroma only."""

from pathlib import Path
import unicodedata

import pytest

from app.core.config import Settings
from app.core.exceptions import VectorStoreError
from app.rag.embeddings.base import EmbeddingProvider
from app.rag.retriever import Retriever
from app.rag.schemas import DocumentChunk, RetrievedChunk
from app.rag.vectorstores.base import VectorStore
from app.rag.vectorstores.chroma import ChromaVectorStore


class FixedEmbeddingProvider(EmbeddingProvider):
    """Keep inference outside these storage/ranking tests without model downloads."""

    def embed_query(self, text: str) -> list[float]:
        return [1.0, 0.0]

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        raise AssertionError("Tests supply hand-derived document vectors")

    def get_dimension(self) -> int:
        return 2


@pytest.fixture
def store(tmp_path: Path) -> ChromaVectorStore:
    return ChromaVectorStore(Settings(_env_file=None, chroma_persist_directory=tmp_path / "chroma"))


def add_chunk(
    store: ChromaVectorStore, chunk_id: str, text: str, vector: list[float],
    document_id: str = "allowed",
) -> None:
    store.add_chunks([
        DocumentChunk(
            chunk_id=chunk_id, document_id=document_id, document_name=f"{document_id}.pdf",
            page_number=2, chunk_index=0, text=text,
        ),
    ], [vector])


def seed(store: ChromaVectorStore) -> None:
    add_chunk(store, "generic-a", "Quy trình lưu trữ tổng quan.", [1.0, 0.0])
    add_chunk(store, "generic-b", "Giới thiệu dữ liệu tổng quan.", [0.8, 0.6])
    add_chunk(store, "exact", "ĐỒNG BỘ cache bằng git reset --hard và HTTP/2.", [0.6, 0.8])
    add_chunk(store, "other-command", "git reset --soft http 2 hard", [0.0, 1.0])
    add_chunk(store, "private", "git reset --hard", [-1.0, 0.0], "private")


def test_opt_in_fusion_promotes_exact_command_without_changing_cosine_scores(
    store: ChromaVectorStore,
) -> None:
    seed(store)
    retriever = Retriever(FixedEmbeddingProvider(), store, hybrid_enabled=True)
    results = retriever.retrieve("--hard", top_k=2, document_ids=["allowed"])
    # The exact command is vector rank 3; lexical rank 1 puts it before rank 1.
    assert [chunk.chunk_id for chunk in results] == ["exact", "generic-a"]
    assert [chunk.score for chunk in results] == pytest.approx([0.6, 1.0], abs=1e-6)
    assert [chunk.rank for chunk in results] == [1, 2]


def test_hybrid_threshold_uses_cosine_and_reindexes_after_fusion(store: ChromaVectorStore) -> None:
    seed(store)
    results = Retriever(FixedEmbeddingProvider(), store, hybrid_enabled=True).retrieve(
        "--hard", top_k=3, document_ids=["allowed"], score_threshold=0.7,
    )
    assert [chunk.chunk_id for chunk in results] == ["generic-a", "generic-b"]
    assert [chunk.rank for chunk in results] == [1, 2]
    assert [chunk.score for chunk in results] == pytest.approx([1.0, 0.8], abs=1e-6)


def test_lexical_search_respects_document_scope_and_actual_negative_cosine(
    store: ChromaVectorStore,
) -> None:
    seed(store)
    private = store.search_lexical("--hard", [1.0, 0.0], 5, ["private"])
    assert [chunk.chunk_id for chunk in private] == ["private"]
    assert private[0].score == pytest.approx(-1.0)
    assert store.search_lexical("--hard", [1.0, 0.0], 5, []) == []
    assert store.search_lexical("--hard", [1.0, 0.0], 5, ["missing"]) == []
    scoped = store.search_lexical("--hard", [1.0, 0.0], 5, ["allowed"])
    assert [chunk.chunk_id for chunk in scoped] == ["exact"]


@pytest.mark.parametrize(("question", "expected"), [
    ("--HARD", ["hard"]), ("--soft", ["soft"]),
    ("C++", ["cpp"]), ("C#", ["csharp"]), (".NET", ["dotnet"]),
    ("HTTP/2", ["http2"]), ("foo_bar", ["underscore"]),
    (unicodedata.normalize("NFD", "ĐỒNG BỘ"), ["vietnamese"]),
])
def test_lexical_tokens_preserve_commands_unicode_and_technical_names(
    store: ChromaVectorStore, question: str, expected: list[str],
) -> None:
    for chunk_id, text in [
        ("hard", "--hard"), ("soft", "--soft"), ("cpp", "C++"),
        ("csharp", "C#"), ("dotnet", ".NET"), ("http2", "HTTP/2"),
        ("underscore", "foo_bar"), ("vietnamese", "đồng bộ"),
        ("near-miss", "hard soft C NET HTTP 2 foo bar"),
    ]:
        add_chunk(store, chunk_id, text, [1.0, 0.0])
    hits = store.search_lexical(question, [1.0, 0.0], 10)
    assert [chunk.chunk_id for chunk in hits] == expected


def test_bm25_rewards_repeated_terms_but_normalizes_document_length(
    store: ChromaVectorStore,
) -> None:
    add_chunk(store, "once", "backpropagation filler filler filler", [0.0, 1.0])
    add_chunk(store, "twice", "backpropagation backpropagation filler filler", [0.6, 0.8])
    add_chunk(store, "long", "backpropagation " + "filler " * 30, [1.0, 0.0])
    hits = store.search_lexical("backpropagation", [1.0, 0.0], 5)
    assert [chunk.chunk_id for chunk in hits] == ["twice", "once", "long"]
    assert [chunk.score for chunk in hits] == pytest.approx([0.6, 0.0, 1.0], abs=1e-6)
    assert [chunk.rank for chunk in hits] == [1, 2, 3]


def test_scan_limit_errors_instead_of_silently_ignoring_late_chunks(
    store: ChromaVectorStore,
) -> None:
    seed(store)
    with pytest.raises(VectorStoreError, match="(?i)lexical.*limit"):
        store.search_lexical("--hard", [1.0, 0.0], 2, max_chunks=2)
    # The bound applies to the permitted corpus, never unrelated private documents.
    scoped = store.search_lexical("--hard", [1.0, 0.0], 2, ["private"], max_chunks=1)
    assert [chunk.chunk_id for chunk in scoped] == ["private"]
    with pytest.raises(VectorStoreError, match="(?i)lexical.*limit"):
        Retriever(
            FixedEmbeddingProvider(), store, hybrid_enabled=True, lexical_max_chunks=2,
        ).retrieve("--hard")


def test_exact_scan_bound_and_empty_store_are_supported(store: ChromaVectorStore) -> None:
    assert store.search_lexical("--hard", [1.0, 0.0], 5, max_chunks=1) == []
    add_chunk(store, "one", "--hard", [1.0, 0.0])
    assert [chunk.chunk_id for chunk in store.search_lexical(
        "--hard", [1.0, 0.0], 5, max_chunks=1,
    )] == ["one"]


def test_lexical_only_candidate_is_fused_with_its_stored_negative_cosine(
    store: ChromaVectorStore,
) -> None:
    for index in range(21):
        add_chunk(store, f"vector-{index:02d}", "General storage guidance", [1.0, index / 100])
    add_chunk(store, "lexical-only", "--force-with-lease", [-1.0, 0.0])
    retriever = Retriever(FixedEmbeddingProvider(), store, hybrid_enabled=True)
    hits = retriever.retrieve("--force-with-lease", top_k=2)
    # Only vector rank 1 and lexical rank 1 tie at 1/61. The vector tie wins.
    assert [chunk.chunk_id for chunk in hits] == ["vector-00", "lexical-only"]
    assert [chunk.score for chunk in hits] == pytest.approx([1.0, -1.0])
    assert [chunk.rank for chunk in hits] == [1, 2]
    filtered = retriever.retrieve("--force-with-lease", top_k=2, score_threshold=0.0)
    assert [chunk.chunk_id for chunk in filtered] == ["vector-00"]


def test_no_lexical_match_preserves_vector_order_and_empty_scope_is_safe(
    store: ChromaVectorStore,
) -> None:
    seed(store)
    retriever = Retriever(FixedEmbeddingProvider(), store, hybrid_enabled=True)
    hits = retriever.retrieve("nonexistent-exact-term", top_k=3, document_ids=["allowed"])
    assert [chunk.chunk_id for chunk in hits] == ["generic-a", "generic-b", "exact"]
    assert retriever.retrieve("--hard", document_ids=[]) == []
    assert retriever.retrieve("--hard", document_ids=["missing"]) == []


@pytest.mark.parametrize(("argument", "value"), [
    ("top_k", 0), ("top_k", True), ("top_k", 1.5),
    ("max_chunks", 0), ("max_chunks", True), ("max_chunks", 1.5),
    ("document_ids", "allowed"), ("document_ids", [1]),
    ("question", "  "), ("query_embedding", [0.0, 0.0]),
])
def test_lexical_search_rejects_invalid_inputs(
    store: ChromaVectorStore, argument: str, value: object,
) -> None:
    arguments = {"question": "--hard", "query_embedding": [1.0, 0.0], "top_k": 5}
    arguments[argument] = value
    with pytest.raises(ValueError):
        store.search_lexical(**arguments)


def test_lexical_dimension_mismatch_is_an_application_error(store: ChromaVectorStore) -> None:
    add_chunk(store, "exact", "--hard", [1.0, 0.0])
    with pytest.raises(VectorStoreError, match="dimension"):
        store.search_lexical("--hard", [1.0, 0.0, 0.0], 5)


def test_vector_default_keeps_original_order_and_scores(store: ChromaVectorStore) -> None:
    seed(store)
    results = Retriever(FixedEmbeddingProvider(), store).retrieve(
        "--hard", 3, ["allowed"], 0.0,
    )
    assert [chunk.chunk_id for chunk in results] == ["generic-a", "generic-b", "exact"]
    assert [chunk.score for chunk in results] == pytest.approx([1.0, 0.8, 0.6], abs=1e-6)


class VectorOnlyStore(VectorStore):
    """An existing provider need not implement any new abstract method."""

    def add_chunks(self, chunks: list[DocumentChunk], embeddings: list[list[float]]) -> None:
        raise NotImplementedError

    def search(
        self, query_embedding: list[float], top_k: int,
        document_ids: list[str] | None = None,
    ) -> list[RetrievedChunk]:
        return [RetrievedChunk(
            chunk_id="old-provider", document_id="allowed", document_name="allowed.pdf",
            page_number=1, chunk_index=0, text="legacy vector result", score=0.8, rank=1,
        )]

    def delete_document(self, document_id: str) -> None:
        raise NotImplementedError

    def clear(self) -> None:
        raise NotImplementedError


def test_vector_only_provider_works_by_default_and_hybrid_failure_is_explicit() -> None:
    provider, store = FixedEmbeddingProvider(), VectorOnlyStore()
    assert Retriever(provider, store).retrieve("--hard")[0].chunk_id == "old-provider"
    with pytest.raises(VectorStoreError, match="(?i)lexical.*capability"):
        Retriever(provider, store, hybrid_enabled=True).retrieve("--hard")


def test_empty_scope_returns_nothing_even_if_provider_ignores_document_filters() -> None:
    assert Retriever(FixedEmbeddingProvider(), VectorOnlyStore()).retrieve("--hard", document_ids=[]) == []


def test_retriever_rejects_out_of_scope_results_from_a_provider() -> None:
    assert Retriever(FixedEmbeddingProvider(), VectorOnlyStore()).retrieve(
        "--hard", document_ids=["different-document"],
    ) == []
