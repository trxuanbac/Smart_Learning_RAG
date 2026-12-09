"""Request-local, content-free observations without changing provider contracts."""

import re
from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar
from datetime import datetime, timezone
from math import isfinite
from threading import Lock
from time import perf_counter
from typing import Any
from typing import TypeVar
from uuid import UUID, uuid4

import httpx

_current: ContextVar["GenerationTelemetry | None"] = ContextVar(
    "generation_telemetry", default=None
)
MAX_REQUESTS = 256
ERROR_TYPES = {
    "INVALID_API_KEY",
    "QUOTA_EXCEEDED",
    "RATE_LIMIT",
    "TIMEOUT",
    "NETWORK_ERROR",
    "INVALID_RESPONSE",
    "JSON_PARSE_ERROR",
    "MODEL_ERROR",
    "CONTENT_FILTERING",
    "CANCELLED",
}
T = TypeVar("T")


def safe_model(value: str) -> str:
    """Model identifiers are bounded; never accept arbitrary response strings."""
    return value if re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}", value) else "UNSPECIFIED"


def token_count(value: Any) -> int | None:
    return value if type(value) is int and 0 <= value <= 10**10 else None


def observation_id(value: Any) -> str | None:
    if not isinstance(value, str) or len(value) != 36:
        return None
    try:
        return str(UUID(value))
    except ValueError:
        return None


class GenerationTelemetry:
    """One collector per exchange, shared only with that exchange's native worker."""

    def __init__(self) -> None:
        self.started = perf_counter()
        self._lock = Lock()
        self._records: list[dict[str, Any]] = []
        self.dropped = 0
        self.operation_id = str(uuid4())
        self._first: datetime | None = None
        self._last: datetime | None = None

    def add(self, record: dict[str, Any]) -> None:
        with self._lock:
            timestamp = datetime.fromisoformat(record["started_at"]).astimezone(timezone.utc)
            self._first = min(self._first, timestamp) if self._first else timestamp
            self._last = max(self._last, timestamp) if self._last else timestamp
            if len(self._records) < MAX_REQUESTS:
                self._records.append(record.copy())
            else:
                self.dropped += 1

    def snapshot(self) -> dict[str, Any]:
        with self._lock:
            return {
                "version": 1,
                "operation_id": self.operation_id,
                "latency_ms": round((perf_counter() - self.started) * 1000, 3),
                "requests": [row.copy() for row in self._records],
                "dropped_requests": self.dropped,
                "request_started_min": self._first.isoformat() if self._first else None,
                "request_started_max": self._last.isoformat() if self._last else None,
            }


@contextmanager
def bind_telemetry(collector: GenerationTelemetry) -> Iterator[None]:
    token = _current.set(collector)
    try:
        yield
    finally:
        _current.reset(token)


class TelemetryIterator(Iterator[T]):
    """Bind within each next/close: ASGI can resume an iterator on another thread."""

    def __init__(self, iterator: Iterator[T], collector: GenerationTelemetry) -> None:
        self.iterator, self.collector = iterator, collector

    def __next__(self) -> T:
        with bind_telemetry(self.collector):
            return next(self.iterator)

    def close(self) -> None:
        with bind_telemetry(self.collector):
            close = getattr(self.iterator, "close", None)
            if close:
                close()


class ProviderRequest:
    """A single observable adapter request; stream usage replaces cumulative values."""

    def __init__(self, provider: str, model: str) -> None:
        self.collector = _current.get()
        self.started = perf_counter()
        self.record: dict[str, Any] = {
            "request_id": str(uuid4()),
            "provider": provider,
            "model": safe_model(model),
            "started_at": datetime.now(timezone.utc).isoformat(),
            "latency_ms": None,
            "status": "SUCCESS",
            "error_type": None,
            "input_tokens": None,
            "output_tokens": None,
        }

    def http_status(self, code: int) -> None:
        if code >= 400:
            self.record.update(
                status="FAILURE",
                error_type={401: "INVALID_API_KEY", 408: "TIMEOUT", 429: "RATE_LIMIT"}.get(
                    code, "MODEL_ERROR"
                ),
            )

    def gemini_error(self, response: httpx.Response) -> None:
        """Classify structured quota identifiers; never retain raw provider errors."""
        if response.status_code != 429:
            return
        try:
            error = response.json().get("error", {})
            details = error.get("details", []) if isinstance(error, dict) else []
            for detail in details if isinstance(details, list) else []:
                violations = detail.get("violations", []) if isinstance(detail, dict) else []
                if isinstance(violations, list) and any(
                    isinstance(row, dict) and "perday" in str(row.get("quotaId", "")).casefold()
                    for row in violations
                ):
                    self.fail("QUOTA_EXCEEDED")
        except (ValueError, AttributeError):
            pass

    def usage(self, data: Any, *, gemini: bool = True) -> None:
        if not isinstance(data, dict):
            return
        for field, source in (
            ("input_tokens", "promptTokenCount" if gemini else "prompt_tokens"),
            ("output_tokens", "candidatesTokenCount" if gemini else "completion_tokens"),
        ):
            value = token_count(data.get(source))
            if value is not None:
                self.record[field] = value

    def gemini_result(self, data: dict[str, Any]) -> None:
        feedback = data.get("promptFeedback")
        candidates = data.get("candidates", [])
        if isinstance(feedback, dict) and feedback.get("blockReason"):
            self.fail("CONTENT_FILTERING")
        if isinstance(candidates, list):
            for candidate in candidates:
                if not isinstance(candidate, dict):
                    continue
                ratings = candidate.get("safetyRatings", [])
                reason = candidate.get("finishReason")
                if (
                    isinstance(reason, str)
                    and reason
                    in {"SAFETY", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII", "IMAGE_SAFETY"}
                ) or (
                    isinstance(ratings, list)
                    and any(isinstance(row, dict) and row.get("blocked") is True for row in ratings)
                ):
                    self.fail("CONTENT_FILTERING")

    def fail(self, kind: str) -> None:
        self.record.update(
            status="FAILURE", error_type=kind if kind in ERROR_TYPES else "MODEL_ERROR"
        )

    def __enter__(self) -> "ProviderRequest":
        return self

    def __exit__(self, error_class: Any, error: Any, traceback: Any) -> None:
        if error is not None and self.record["status"] == "SUCCESS":
            if getattr(error, "telemetry_error_type", None) == "JSON_PARSE_ERROR":
                self.fail("JSON_PARSE_ERROR")
            elif isinstance(error, GeneratorExit):
                self.fail("CANCELLED")
            elif (
                isinstance(error, httpx.TimeoutException)
                or type(error).__name__ == "APITimeoutError"
            ):
                self.fail("TIMEOUT")
            elif (
                isinstance(error, httpx.TransportError)
                or type(error).__name__ == "APIConnectionError"
            ):
                self.fail("NETWORK_ERROR")
            else:
                code = getattr(error, "status_code", None)
                self.http_status(code if type(code) is int else 200)
                if self.record["status"] == "SUCCESS":
                    self.fail("INVALID_RESPONSE")
        self.record["latency_ms"] = round((perf_counter() - self.started) * 1000, 3)
        if self.collector is not None:
            self.collector.add(self.record)


def finite_measurement(value: Any) -> float | None:
    if type(value) not in (int, float) or not isfinite(value) or value < 0:
        return None
    return float(value)
