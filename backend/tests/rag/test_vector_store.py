"""Exercise the vector-store contract against real, temporary Chroma databases."""

import json
import math
import os
from pathlib import Path
import subprocess
import sys

import chromadb
from chromadb.config import Settings as ChromaSettings
import pytest

from app.core.config import Settings, get_settings
from app.core.exceptions import VectorStoreError
from app.rag.schemas import DocumentChunk, RetrievedChunk
from app.rag.vectorstores.base import VectorStore
from app.rag.vectorstores.chroma import ChromaVectorStore

BACKEND_DIR = Path(__file__).resolve().parents[2]


def make_chunk(
    chunk_id: str, document_id: str = "doc-1", page_number: int = 2,
    chunk_index: int = 0, text: str = "Trí tuệ nhân tạo: dữ liệu học tập.",
) -> DocumentChunk:
    return DocumentChunk(
        chunk_id=chunk_id, document_id=document_id,
        document_name=f"{document_id}.pdf", page_number=page_number,
        chunk_index=chunk_index, text=text,
    )


@pytest.fixture
def store(tmp_path: Path) -> ChromaVectorStore:
    return ChromaVectorStore(Settings(_env_file=None, chroma_persist_directory=tmp_path / "chroma"))


def seed(store: ChromaVectorStore) -> list[DocumentChunk]:
    chunks = [
        make_chunk("chunk-a", "doc-A", 1, 0),
        make_chunk("chunk-b", "doc-B", 3, 0),
        make_chunk("chunk-c", "doc-A", 5, 1),
        make_chunk("chunk-d", "doc-C", 7, 0),
    ]
    store.add_chunks(chunks, [[1.0, 0.0], [0.8, 0.6], [0.0, 1.0], [-1.0, 0.0]])
    return chunks


def test_base_is_abstract() -> None:
    with pytest.raises(TypeError):
        VectorStore()


def test_add_search_preserves_every_field_and_returns_ranked_similarity(
    store: ChromaVectorStore,
) -> None:
    chunks = seed(store)
    results = store.search([1.0, 0.0], top_k=10)
    assert isinstance(store, VectorStore)
    assert len(results) == 4
    assert [result.rank for result in results] == [1, 2, 3, 4]
    assert [result.score for result in results] == pytest.approx([1.0, 0.8, 0.0, -1.0], abs=1e-6)
    for chunk, result in zip(chunks, results, strict=True):
        assert isinstance(result, RetrievedChunk)
        assert result.model_dump(exclude={"score", "rank"}) == chunk.model_dump()
        assert math.isfinite(result.score)


def test_uses_fixed_collection_and_stores_all_metadata(tmp_path: Path) -> None:
    settings = Settings(_env_file=None, chroma_persist_directory=tmp_path / "fixed-name")
    store = ChromaVectorStore(settings)
    chunk = make_chunk("chunk-a")
    store.add_chunks([chunk], [[1.0, 0.0]])
    client = chromadb.PersistentClient(
        path=str(settings.chroma_persist_directory), settings=ChromaSettings(anonymized_telemetry=False),
    )
    assert [collection.name for collection in client.list_collections()] == ["document_chunks"]
    stored = client.get_collection("document_chunks", embedding_function=None).get()
    assert stored["metadatas"] == [{
        "chunk_id": "chunk-a", "document_id": "doc-1", "document_name": "doc-1.pdf",
        "page_number": 2, "chunk_index": 0,
    }]
    assert stored["documents"] == ["Trí tuệ nhân tạo: dữ liệu học tập."]


@pytest.mark.parametrize(("ids", "expected"), [
    (["doc-A"], {"chunk-a", "chunk-c"}),
    (["doc-B", "doc-C"], {"chunk-b", "chunk-d"}),
    (["missing"], set()),
    ([], set()),
])
def test_filters_document_ids(
    store: ChromaVectorStore, ids: list[str], expected: set[str],
) -> None:
    seed(store)
    results = store.search([1.0, 0.0], top_k=10, document_ids=ids)
    assert {result.chunk_id for result in results} == expected
    assert [result.rank for result in results] == list(range(1, len(results) + 1))


def test_top_k_limits_results(store: ChromaVectorStore) -> None:
    seed(store)
    assert [result.chunk_id for result in store.search([1.0, 0.0], 2)] == ["chunk-a", "chunk-b"]


def test_empty_store_and_empty_add_are_valid(store: ChromaVectorStore) -> None:
    store.add_chunks([], [])
    assert store.search([1.0, 0.0], 5) == []


def test_readding_chunk_id_updates_content_and_vector(store: ChromaVectorStore) -> None:
    store.add_chunks([make_chunk("same")], [[1.0, 0.0]])
    updated = make_chunk("same", text="Nội dung đã cập nhật.")
    store.add_chunks([updated], [[0.0, 1.0]])
    results = store.search([0.0, 1.0], 5)
    assert len(results) == 1
    assert results[0].text == "Nội dung đã cập nhật."
    assert results[0].score == pytest.approx(1.0)


def test_delete_document_removes_only_its_chunks(store: ChromaVectorStore) -> None:
    seed(store)
    store.delete_document("doc-A")
    store.delete_document("doc-A")
    store.delete_document("missing")
    assert {chunk.chunk_id for chunk in store.search([1.0, 0.0], 10)} == {"chunk-b", "chunk-d"}


def test_clear_allows_reuse_with_new_dimension(store: ChromaVectorStore) -> None:
    seed(store)
    store.clear()
    store.clear()
    assert store.search([1.0, 0.0], 10) == []
    store.add_chunks([make_chunk("new")], [[1.0, 0.0, 0.0]])
    assert store.search([1.0, 0.0, 0.0], 5)[0].chunk_id == "new"


def test_clear_preserves_other_collections_and_existing_store_instances(tmp_path: Path) -> None:
    settings = Settings(_env_file=None, chroma_persist_directory=tmp_path / "shared")
    first = ChromaVectorStore(settings)
    second = ChromaVectorStore(settings)
    client = chromadb.PersistentClient(
        path=str(settings.chroma_persist_directory), settings=ChromaSettings(anonymized_telemetry=False),
    )
    # This unrelated collection belongs to another consumer, not ChromaVectorStore.
    unrelated = client.create_collection("unrelated", embedding_function=None)
    unrelated.add(ids=["keep"], embeddings=[[1.0, 0.0]])
    seed(first)
    first.clear()
    assert second.search([1.0, 0.0], 5) == []
    second.add_chunks([make_chunk("after-clear")], [[1.0, 0.0]])
    assert first.search([1.0, 0.0], 5)[0].chunk_id == "after-clear"
    assert unrelated.count() == 1


def test_data_persists_across_processes(tmp_path: Path) -> None:
    directory = tmp_path / "persist"
    store = ChromaVectorStore(Settings(_env_file=None, chroma_persist_directory=directory))
    store.add_chunks([make_chunk("persisted")], [[1.0, 0.0]])
    environment = os.environ.copy()
    environment["PYTHONPATH"] = str(BACKEND_DIR)
    result = subprocess.run(
        [sys.executable, "-c", """
import json
import sys
from app.core.config import Settings
from app.rag.vectorstores.chroma import ChromaVectorStore
store = ChromaVectorStore(Settings(_env_file=None, chroma_persist_directory=sys.argv[1]))
print(json.dumps([chunk.model_dump() for chunk in store.search([1.0, 0.0], 5)]))
""", str(directory)],
        cwd=tmp_path, env=environment, check=True, text=True, capture_output=True,
    )
    results = json.loads(result.stdout)
    assert len(results) == 1
    assert results[0]["chunk_id"] == "persisted"
    assert results[0]["text"] == "Trí tuệ nhân tạo: dữ liệu học tập."


@pytest.mark.parametrize("embeddings", [[], [[1.0, 0.0], [0.0, 1.0]]])
def test_rejects_mismatched_chunk_vector_count(
    store: ChromaVectorStore, embeddings: list[list[float]],
) -> None:
    with pytest.raises(ValueError, match="same length"):
        store.add_chunks([make_chunk("one")], embeddings)


@pytest.mark.parametrize("vector", [[], [0.0, 0.0], [math.nan, 1.0], [math.inf, 1.0]])
def test_rejects_invalid_vectors_for_add_and_search(
    store: ChromaVectorStore, vector: list[float],
) -> None:
    with pytest.raises(ValueError):
        store.add_chunks([make_chunk("bad")], [vector])
    with pytest.raises(ValueError):
        store.search(vector, 5)


def test_rejects_mixed_dimensions_before_writing(store: ChromaVectorStore) -> None:
    with pytest.raises(ValueError, match="dimension"):
        store.add_chunks([make_chunk("a"), make_chunk("b")], [[1.0, 0.0], [1.0, 0.0, 0.0]])
    assert store.search([1.0, 0.0], 5) == []


def test_rejects_duplicate_ids_in_one_batch(store: ChromaVectorStore) -> None:
    with pytest.raises(ValueError, match="unique"):
        store.add_chunks([make_chunk("same"), make_chunk("same")], [[1.0, 0.0], [0.0, 1.0]])


@pytest.mark.parametrize("top_k", [0, -1, True, 1.5])
def test_rejects_invalid_top_k(store: ChromaVectorStore, top_k: int) -> None:
    with pytest.raises(ValueError, match="top_k"):
        store.search([1.0, 0.0], top_k)


def test_dimension_mismatch_has_clear_application_exception(store: ChromaVectorStore) -> None:
    seed(store)
    with pytest.raises(VectorStoreError, match="search"):
        store.search([1.0, 0.0, 0.0], 3)


def test_existing_collection_with_wrong_metric_is_rejected(tmp_path: Path) -> None:
    directory = tmp_path / "wrong-metric"
    client = chromadb.PersistentClient(
        path=str(directory), settings=ChromaSettings(anonymized_telemetry=False),
    )
    client.create_collection("document_chunks", embedding_function=None, configuration={"hnsw": {"space": "l2"}})
    with pytest.raises(VectorStoreError, match="cosine"):
        ChromaVectorStore(Settings(_env_file=None, chroma_persist_directory=directory))


def test_persist_directory_is_read_from_environment(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    directory = tmp_path / "from-env"
    monkeypatch.setenv("CHROMA_PERSIST_DIRECTORY", str(directory))
    get_settings.cache_clear()
    try:
        store = ChromaVectorStore()
        store.add_chunks([make_chunk("env")], [[1.0, 0.0]])
        assert (directory / "chroma.sqlite3").is_file()
    finally:
        get_settings.cache_clear()
