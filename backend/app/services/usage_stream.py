"""Deterministic close for a stream whose allowance slot was acquired already."""

from collections.abc import Callable, Iterator


class GuardedUsageStream(Iterator[dict[str, object]]):
    """Release even when the consumer closes before requesting its first item."""

    def __init__(self, events: Iterator[dict[str, object]], release: Callable[[], None]) -> None:
        self.events, self.release = events, release
        self.closed = False

    def __next__(self) -> dict[str, object]:
        if self.closed:
            raise StopIteration
        try:
            return next(self.events)
        except BaseException:
            self.close()
            raise

    def close(self) -> None:
        if self.closed:
            return
        self.closed = True
        try:
            close = getattr(self.events, "close", None)
            if close:
                close()
        finally:
            self.release()
