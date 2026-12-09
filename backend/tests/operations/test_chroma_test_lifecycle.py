"""Real temporary Chroma clients stop native runtimes without losing persisted data."""

from pathlib import Path

import chromadb
from chromadb.api.client import Client
from chromadb.api.shared_system_client import SharedSystemClient
from chromadb.config import Settings as ChromaSettings
import pytest

from tests.conftest import managed_chroma_clients


def local_client(path: Path) -> Client:
    return chromadb.PersistentClient(
        path=str(path), settings=ChromaSettings(anonymized_telemetry=False),
    )


def test_scope_closes_shared_persistent_clients_and_preserves_original_vectors(tmp_path: Path) -> None:
    baseline = dict(SharedSystemClient._identifier_to_system)
    directory = tmp_path / "retained-vectors"
    with managed_chroma_clients():
        first = local_client(directory)
        second = local_client(directory)
        collection = first.get_or_create_collection("document_chunks", embedding_function=None)
        collection.add(ids=["original"], documents=["Dữ liệu gốc"], embeddings=[[1.0, 0.0]])
        server = first._server
        identifier = first._identifier
        assert second.get_collection("document_chunks", embedding_function=None).count() == 1
        assert identifier in SharedSystemClient._identifier_to_system
    assert first._closed and second._closed
    assert not hasattr(server, "bindings"), "Native runtime must stop, not just disappear from a cache"
    assert SharedSystemClient._identifier_to_system == baseline
    assert (directory / "chroma.sqlite3").is_file()
    with managed_chroma_clients():
        reopened = local_client(directory)
        saved = reopened.get_collection("document_chunks", embedding_function=None).get()
        assert saved["ids"] == ["original"] and saved["documents"] == ["Dữ liệu gốc"]
    assert SharedSystemClient._identifier_to_system == baseline


def test_scope_closes_ephemeral_and_already_closed_clients_on_failure(tmp_path: Path) -> None:
    baseline = dict(SharedSystemClient._identifier_to_system)
    with pytest.raises(ValueError, match="Fixture work failed"):
        with managed_chroma_clients():
            ephemeral = chromadb.EphemeralClient(settings=ChromaSettings(anonymized_telemetry=False))
            persistent = local_client(tmp_path / "failure")
            persistent.close()
            raise ValueError("Fixture work failed")
    assert ephemeral._closed and persistent._closed
    assert SharedSystemClient._identifier_to_system == baseline


@pytest.fixture(scope="module")
def longer_lived_client(tmp_path_factory: pytest.TempPathFactory):
    """An owner established before function-level cleanup must remain available."""
    client = local_client(tmp_path_factory.mktemp("module-owned-chroma"))
    try:
        yield client
    finally:
        client.close()


@pytest.mark.parametrize("attempt", [1, 2])
def test_function_cleanup_preserves_a_longer_lived_client(longer_lived_client: Client, attempt: int) -> None:
    existing = longer_lived_client
    path = Path(existing.get_settings().persist_directory)
    with managed_chroma_clients():
        temporary_owner = local_client(path)
        assert temporary_owner.heartbeat() > 0
    assert temporary_owner._closed
    assert existing._closed is False
    assert existing.heartbeat() > 0
    assert existing._identifier in SharedSystemClient._identifier_to_system


def test_repeated_scopes_keep_live_native_systems_bounded(tmp_path: Path) -> None:
    baseline = dict(SharedSystemClient._identifier_to_system)
    for index in range(12):
        with managed_chroma_clients():
            client = local_client(tmp_path / f"isolated-{index}")
            server = client._server
            assert len(SharedSystemClient._identifier_to_system) <= len(baseline) + 1
            assert client.heartbeat() > 0
        assert not hasattr(server, "bindings")
        assert SharedSystemClient._identifier_to_system == baseline
