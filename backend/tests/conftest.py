"""Release native resources owned by each test without changing application code."""

from collections.abc import Iterator
from contextlib import contextmanager
from functools import wraps
from typing import Any

import pytest
from chromadb.api.client import Client


@contextmanager
def managed_chroma_clients() -> Iterator[None]:
    """Close successfully created clients, preserving pre-existing shared owners.

    Tracking the real constructor covers PersistentClient, EphemeralClient and
    imported factory aliases. Public close() releases the SDK's reference counts
    and stops a native System only after its last owner is released. Clearing the
    cache alone would leave the Rust worker runtimes alive.
    """
    original_init = Client.__init__
    clients: list[Client] = []

    @wraps(original_init)
    def track(client: Client, *args: Any, **kwargs: Any) -> None:
        original_init(client, *args, **kwargs)
        clients.append(client)

    Client.__init__ = track
    try:
        yield
    finally:
        Client.__init__ = original_init
        failures: list[Exception] = []
        for client in reversed(clients):
            try:
                client.close()
            except Exception as error:
                failures.append(error)
        if failures:
            raise ExceptionGroup("Unable to close temporary Chroma test clients", failures)


@pytest.fixture(autouse=True)
def close_test_chroma_clients() -> Iterator[None]:
    """Run after dependent function fixtures, including API workers, are torn down."""
    with managed_chroma_clients():
        yield
