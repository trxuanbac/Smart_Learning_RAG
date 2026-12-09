"""Bounded in-process request facts; no raw paths, payloads or credentials."""

from collections import Counter, deque
from datetime import datetime, timezone
import logging
from threading import Lock
from time import perf_counter
from typing import Any
from uuid import uuid4

from starlette.types import ASGIApp, Receive, Scope, Send, Message
from starlette.responses import JSONResponse

logger = logging.getLogger(__name__)


def _percentile(values: deque[float], percentile: float) -> float | None:
    if not values:
        return None
    ordered = sorted(values)
    position = (len(ordered) - 1) * percentile
    low = int(position)
    high = min(low + 1, len(ordered) - 1)
    return round(ordered[low] + (ordered[high] - ordered[low]) * (position - low), 3)


class RequestMetrics:
    """Metrics reset on application restart; percentiles cover bounded samples."""

    def __init__(self, sample_limit: int = 512) -> None:
        if not 1 <= sample_limit <= 4096:
            raise ValueError("sample_limit must be 1..4096")
        self.sample_limit = sample_limit
        self.started_at = datetime.now(timezone.utc)
        self.started_clock = perf_counter()
        self.lock = Lock()
        self.active = self.completed = self.aborted = 0
        self.routes: dict[tuple[str, str], dict[str, Any]] = {}

    def begin(self) -> None:
        with self.lock:
            self.active += 1

    def finish(
        self, method: str, route: str, status: int, latency_ms: float, *, complete: bool
    ) -> None:
        method = (
            method
            if method in {"GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"}
            else "OTHER"
        )
        with self.lock:
            self.active -= 1
            self.completed += int(complete)
            self.aborted += int(not complete)
            key = method, route
            if key not in self.routes and len(self.routes) >= 128:
                key = "OTHER", "OVERFLOW"
            if key not in self.routes:
                self.routes[key] = {
                    "count": 0,
                    "aborted": 0,
                    "statuses": Counter(),
                    "latencies": deque(maxlen=self.sample_limit),
                }
            entry = self.routes[key]
            entry["count"] += 1
            entry["aborted"] += int(not complete)
            entry["statuses"][str(status)] += 1
            if complete:
                entry["latencies"].append(latency_ms)

    def snapshot(self) -> dict[str, Any]:
        with self.lock:
            return {
                "started_at": self.started_at.isoformat(),
                "uptime_seconds": round(perf_counter() - self.started_clock, 3),
                "active_requests": self.active,
                "completed_requests": self.completed,
                "aborted_requests": self.aborted,
                "sample_limit_per_route": self.sample_limit,
                "routes": [
                    {
                        "method": method,
                        "route": route,
                        "requests": entry["count"],
                        "aborted": entry["aborted"],
                        "statuses": dict(sorted(entry["statuses"].items())),
                        "latency_sample_count": len(entry["latencies"]),
                        "p50_latency_ms": _percentile(entry["latencies"], 0.5),
                        "p95_latency_ms": _percentile(entry["latencies"], 0.95),
                    }
                    for (method, route), entry in sorted(self.routes.items())
                ],
            }


class RequestMetricsMiddleware:
    """Observe the final ASGI body, so streaming duration is measured honestly."""

    def __init__(self, app: ASGIApp, collector: RequestMetrics) -> None:
        self.app, self.collector = app, collector

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        started = perf_counter()
        identifier = uuid4().hex
        status = 500
        complete = False
        response_started = False
        self.collector.begin()

        async def observed(message: Message) -> None:
            nonlocal status, complete, response_started
            if message["type"] == "http.response.start":
                status = message["status"]
                response_started = True
                message = {
                    **message,
                    "headers": [
                        *message.get("headers", []),
                        (b"x-request-id", identifier.encode("ascii")),
                    ],
                }
            await send(message)
            if message["type"] == "http.response.body" and not message.get("more_body", False):
                complete = True

        try:
            await self.app(scope, receive, observed)
        except Exception as error:
            if response_started:
                raise
            # Handle pre-header failures inside the measured boundary. Sending
            # a second response after streaming started would corrupt HTTP.
            logger.error(
                "Unhandled request error: request_id=%s type=%s", identifier, type(error).__name__
            )
            await JSONResponse(status_code=500, content={"detail": "Internal server error"})(
                scope, receive, observed
            )
        finally:
            # Router template comes from registered application code. Never use
            # scope.path/query_string, even for unmatched or malicious requests.
            route = getattr(scope.get("route"), "path", "UNMATCHED")
            elapsed = (perf_counter() - started) * 1000
            self.collector.finish(scope["method"], route, status, elapsed, complete=complete)
            logger.info(
                "request_id=%s method=%s route=%s status=%d complete=%s duration_ms=%.3f",
                identifier,
                scope["method"]
                if scope["method"] in {"GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"}
                else "OTHER",
                route,
                status,
                complete,
                elapsed,
            )
