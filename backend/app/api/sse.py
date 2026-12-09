"""Encode chat events and propagate HTTP disconnects without leaking errors."""

import json
import asyncio
from collections.abc import AsyncIterator, Iterator
from threading import Event

import anyio


async def encode_chat_events(
    events: Iterator[dict[str, object]],
    cancelled: Event,
) -> AsyncIterator[str]:
    """Mark cancellation immediately; the producer checks before committing."""
    try:
        while True:
            pending = asyncio.create_task(anyio.to_thread.run_sync(next, events, None))
            try:
                item = await asyncio.shield(pending)
            except asyncio.CancelledError:
                cancelled.set()
                # Keep the request's Session alive until its in-flight producer
                # has observed cancellation and left all database operations.
                with anyio.CancelScope(shield=True):
                    await pending
                raise
            if item is None:
                return
            yield (
                f"event: {item['event']}\n"
                f"data: {json.dumps(item['data'], ensure_ascii=False, allow_nan=False)}\n\n"
            )
    finally:
        cancelled.set()
        try:
            events.close()
        except (ValueError, AttributeError):
            # An in-flight next() sees the cancellation flag and rolls back.
            pass
