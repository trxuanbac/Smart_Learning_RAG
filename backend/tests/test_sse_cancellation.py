"""The HTTP generator must finish an in-flight producer before session cleanup."""

import asyncio
from threading import Event

import pytest

from app.api.sse import encode_chat_events


def test_disconnect_waits_for_producer_before_request_cleanup() -> None:
    started, release, stopped = Event(), Event(), Event()
    cancelled = Event()

    def producer():
        try:
            yield {"event": "status", "data": {"stage": "retrieving"}}
            started.set()
            release.wait(timeout=3)
            yield {"event": "delta", "data": {"text": "provisional"}}
        finally:
            stopped.set()

    async def exercise():
        stream = encode_chat_events(producer(), cancelled)
        await anext(stream)
        pending = asyncio.create_task(anext(stream))
        await asyncio.to_thread(started.wait, 2)
        pending.cancel()
        await asyncio.sleep(0.05)
        try:
            assert cancelled.is_set()
            assert not pending.done(), "request/session cleanup must wait for its producer"
        finally:
            release.set()
        with pytest.raises(asyncio.CancelledError):
            await pending
        assert stopped.is_set()

    asyncio.run(exercise())
