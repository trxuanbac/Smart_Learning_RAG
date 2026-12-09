"""Optional streaming capability and bounded Server-Sent Events decoding."""

import json
import re
from collections.abc import Iterator
from typing import Any, Protocol, runtime_checkable

import httpx

from app.core.exceptions import LLMError


class _StreamJSONError(LLMError):
    """A private safe category, retaining no JSON parser input or provider body."""

    telemetry_error_type = "JSON_PARSE_ERROR"


@runtime_checkable
class StreamingLLMProvider(Protocol):
    """Additional capability; the original generate() contract stays unchanged."""

    def stream(self, system_prompt: str, user_prompt: str) -> Iterator[str]:
        """Yield actual visible provider deltas and reject unfinished answers."""
        ...


def iter_sse_objects(response: httpx.Response) -> Iterator[dict[str, Any]]:
    """Decode UTF-8 SSE frames, allowing comments and multiple data lines."""
    data: list[str] = []
    size = 0
    buffer = b""

    def line_value(raw: bytes) -> dict[str, Any] | None:
        nonlocal data, size
        size += len(raw)
        if size > 1_000_000:
            raise LLMError("Language provider returned an oversized stream event")
        try:
            line = raw.decode("utf-8")
        except UnicodeDecodeError:
            raise LLMError("Language provider returned invalid stream encoding") from None
        if not line:
            value = _decode("\n".join(data)) if data else None
            data, size = [], 0
            return value
        if line.startswith("data:"):
            data.append(line[5:].removeprefix(" "))
        return None

    def complete_lines(*, final: bool = False) -> Iterator[dict[str, Any]]:
        nonlocal buffer
        while match := re.search(rb"\r\n|\r|\n", buffer):
            if not final and match.end() == len(buffer) and buffer.endswith(b"\r"):
                break
            raw, buffer = buffer[: match.start()], buffer[match.end() :]
            value = line_value(raw)
            if value is not None:
                yield value
        if len(buffer) + size > 1_000_000:
            raise LLMError("Language provider returned an oversized stream event")

    # Keep provider chunk boundaries: re-chunking to 64 KiB would delay small
    # tokens until the upstream buffer fills. Only subdivide oversized chunks.
    for chunk in response.iter_bytes():
        for offset in range(0, len(chunk), 65536):
            buffer += chunk[offset : offset + 65536]
            yield from complete_lines()
    yield from complete_lines(final=True)
    if buffer:
        value = line_value(buffer)
        if value is not None:
            yield value
    value = line_value(b"")
    if value is not None:
        yield value


def bounded_error_response(response: httpx.Response) -> httpx.Response:
    """Read enough error metadata for retry guidance without buffering a huge body."""
    body = bytearray()
    for chunk in response.iter_bytes():
        if len(body) + len(chunk) > 65536:
            raise LLMError("Language provider returned an oversized error response")
        body.extend(chunk)
    # iter_bytes already decompresses the body. Preserve only retry metadata,
    # otherwise copying Content-Encoding would attempt to decompress it twice.
    headers = {"content-type": "application/json"}
    if "Retry-After" in response.headers:
        headers["Retry-After"] = response.headers["Retry-After"]
    return httpx.Response(response.status_code, headers=headers, content=bytes(body))


def _decode(data: str) -> dict[str, Any]:
    try:
        value = json.loads(data)
    except (ValueError, RecursionError):
        raise _StreamJSONError("Language provider returned an invalid stream event") from None
    if not isinstance(value, dict):
        raise LLMError("Language provider returned an invalid stream event")
    return value
