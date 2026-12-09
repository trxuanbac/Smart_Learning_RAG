"""Track native background generation lifetime without changing RAG interfaces."""

from collections.abc import Callable, Iterator
from contextvars import ContextVar
from threading import Lock
from typing import TypeVar

T = TypeVar("T")
_current: ContextVar["BackgroundGenerationTracker | None"] = ContextVar(
    "background_generation_tracker", default=None
)


class BackgroundGenerationTracker:
    """Release external resources only after owner and all provider workers exit."""

    def __init__(self, release: Callable[[], None]) -> None:
        self._release: Callable[[], None] | None = release
        self._lock = Lock()
        self._workers = 0
        self._closed = False

    def worker_started(self) -> None:
        with self._lock:
            if self._closed:
                raise GeneratorExit
            self._workers += 1

    def worker_finished(self) -> None:
        with self._lock:
            self._workers -= 1
            callback = self._take_release()
        if callback:
            callback()

    def _take_release(self) -> Callable[[], None] | None:
        if self._closed and self._workers == 0:
            callback, self._release = self._release, None
            return callback
        return None

    def close(self) -> None:
        with self._lock:
            self._closed = True
            callback = self._take_release()
        if callback:
            callback()


def current_generation_tracker() -> BackgroundGenerationTracker | None:
    return _current.get()


class _TrackedIterator(Iterator[T]):
    def __init__(self, iterator: Iterator[T], tracker: BackgroundGenerationTracker) -> None:
        self.iterator, self.tracker = iterator, tracker

    def __next__(self) -> T:
        # ASGI may resume next() on another thread/context. Bind/reset within a
        # single invocation, never keep a ContextVar token across yield points.
        token = _current.set(self.tracker)
        try:
            return next(self.iterator)
        finally:
            _current.reset(token)

    def close(self) -> None:
        token = _current.set(self.tracker)
        try:
            close = getattr(self.iterator, "close", None)
            if close:
                close()
        finally:
            _current.reset(token)


def tracked_generation(iterator: Iterator[T], tracker: BackgroundGenerationTracker) -> Iterator[T]:
    """Attach optional lifecycle observation to existing iterator calls only."""
    return _TrackedIterator(iterator, tracker)
