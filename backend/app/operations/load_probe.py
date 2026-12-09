"""Bounded, read-only loopback HTTP measurements without provider traffic."""

from __future__ import annotations

import asyncio
from collections import Counter
from dataclasses import dataclass
from datetime import datetime, timezone
import math
from time import perf_counter
from typing import Any
from urllib.parse import urlsplit

import httpx


ALLOWED_ENDPOINTS = frozenset({
    "/health", "/api/v1/auth/me", "/api/v1/documents",
    "/api/v1/subjects", "/api/v1/conversations",
})
PAGED_ENDPOINTS = {"/api/v1/documents", "/api/v1/conversations"}


@dataclass(frozen=True)
class LoadProbeConfig:
    """Explicit limits prevent accidental public, mutating, or unbounded load."""

    base_url: str = "http://127.0.0.1:8000"
    paths: tuple[str, ...] = ("/health",)
    requests: int = 50
    concurrency: int = 2
    requests_per_second: float = 5
    timeout_seconds: float = 5
    duration_seconds: float = 30

    def __post_init__(self) -> None:
        try:
            parsed = urlsplit(self.base_url)
            port = parsed.port
        except ValueError as exc:
            raise ValueError("Supply a valid loopback origin") from exc
        if (
            parsed.scheme not in {"http", "https"}
            or parsed.hostname not in {"127.0.0.1", "localhost", "::1"}
            or parsed.username is not None or parsed.password is not None
            or parsed.path not in {"", "/"} or parsed.query or parsed.fragment
            or any(character.isspace() for character in self.base_url)
            or (port is not None and not 1 <= port <= 65535)
        ):
            raise ValueError("Only an explicit HTTP(S) loopback origin is allowed")
        if not self.paths or any(path not in ALLOWED_ENDPOINTS for path in self.paths):
            raise ValueError("Supply only supported read-only metadata endpoints")
        for value, maximum, name in (
            (self.requests, 1000, "requests"), (self.concurrency, 20, "concurrency"),
        ):
            if type(value) is not int or not 1 <= value <= maximum:
                raise ValueError(f"{name} must be an integer between 1 and {maximum}")
        for value, maximum, name in (
            (self.requests_per_second, 50, "requests_per_second"),
            (self.timeout_seconds, 30, "timeout_seconds"),
            (self.duration_seconds, 60, "duration_seconds"),
        ):
            if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) or not 0 < value <= maximum:
                raise ValueError(f"{name} must be greater than 0 and at most {maximum}")

    @property
    def connection_origin(self) -> str:
        """Avoid localhost DNS or environment proxy configuration leaving loopback."""
        parsed = urlsplit(self.base_url)
        host = "[::1]" if parsed.hostname == "::1" else "127.0.0.1"
        return f"{parsed.scheme}://{host}" + (f":{parsed.port}" if parsed.port else "")


def _latencies(values: list[float]) -> dict[str, float | None]:
    if not values:
        return {name: None for name in ("min", "mean", "p50", "p95", "max")}
    ordered = sorted(values)

    def percentile(fraction: float) -> float:
        position = (len(ordered) - 1) * fraction
        low = math.floor(position)
        high = math.ceil(position)
        return ordered[low] + (ordered[high] - ordered[low]) * (position - low)

    return {
        "min": round(ordered[0], 3), "mean": round(sum(ordered) / len(ordered), 3),
        "p50": round(percentile(0.5), 3), "p95": round(percentile(0.95), 3),
        "max": round(ordered[-1], 3),
    }


async def measure_local_endpoints(
    config: LoadProbeConfig,
    *,
    token: str | None = None,
    transport: httpx.AsyncBaseTransport | None = None,
) -> dict[str, Any]:
    """Measure GET response-header latency; never read, retain or export bodies.

    The duration limit stops scheduling new requests. Already running requests
    finish within their configured timeout. Redirects and environment proxies
    are disabled. Fixture transports are only injected by unit tests.
    """
    if token is not None and (not token.strip() or any(c.isspace() for c in token) or len(token) > 16384):
        raise ValueError("Bearer token must be a single bounded value without whitespace")
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    started = perf_counter()
    deadline = started + config.duration_seconds
    next_start = started
    next_index = 0
    lock = asyncio.Lock()
    statuses: Counter[str] = Counter()
    errors: Counter[str] = Counter()
    endpoints: Counter[str] = Counter()
    latencies: list[float] = []

    async with httpx.AsyncClient(
        base_url=config.connection_origin, headers=headers, timeout=config.timeout_seconds,
        follow_redirects=False, trust_env=False, transport=transport,
        limits=httpx.Limits(max_connections=config.concurrency, max_keepalive_connections=config.concurrency),
    ) as client:

        async def worker() -> None:
            nonlocal next_index, next_start
            while True:
                async with lock:
                    if next_index >= config.requests or perf_counter() >= deadline:
                        return
                    scheduled = max(next_start, perf_counter())
                    if scheduled >= deadline:
                        return
                    # Serialize only admission, not network I/O. Rebase after
                    # sleep so an event-loop stall cannot release a catch-up burst.
                    await asyncio.sleep(max(0, scheduled - perf_counter()))
                    if perf_counter() >= deadline:
                        return
                    next_start = perf_counter() + 1 / config.requests_per_second
                    path = config.paths[next_index % len(config.paths)]
                    next_index += 1
                request_started = perf_counter()
                try:
                    parameters = {"limit": 20, "offset": 0} if path in PAGED_ENDPOINTS else None
                    async with asyncio.timeout(config.timeout_seconds):
                        async with client.stream("GET", path, params=parameters) as response:
                            status_code = str(response.status_code)
                    statuses[status_code] += 1
                except (httpx.TimeoutException, TimeoutError):
                    errors["timeout"] += 1
                except httpx.HTTPError:
                    errors["connection_or_protocol"] += 1
                finally:
                    latencies.append((perf_counter() - request_started) * 1000)
                    endpoints[path] += 1

        await asyncio.gather(*(worker() for _ in range(min(config.concurrency, config.requests))))
    elapsed = perf_counter() - started
    successful = sum(count for code, count in statuses.items() if 200 <= int(code) < 300)
    completed = len(latencies)
    return {
        "schema_version": 1,
        "measured_at": datetime.now(timezone.utc).isoformat(),
        "measurement_kind": "local_read_only_http_response_headers",
        "base_url": config.connection_origin,
        "endpoints": list(config.paths),
        "requested_requests": config.requests,
        "concurrency": config.concurrency,
        "requests_per_second_limit": config.requests_per_second,
        "duration_limit_seconds": config.duration_seconds,
        "timeout_seconds": config.timeout_seconds,
        "completed_requests": completed,
        "successful_requests": successful,
        "failed_requests": completed - successful,
        "error_rate": (completed - successful) / completed if completed else None,
        "elapsed_seconds": round(elapsed, 6),
        "observed_requests_per_second": completed / elapsed if elapsed else None,
        "status_counts": dict(sorted(statuses.items())),
        "transport_error_counts": dict(sorted(errors.items())),
        "endpoint_counts": dict(sorted(endpoints.items())),
        "latency_ms": _latencies(latencies),
        "limitations": [
            "Response-header timing includes failed requests; response bodies are not consumed.",
            "Read-only metadata measurements do not measure retrieval, generation, or LLM capacity.",
            "Loopback measurements do not establish public-network or production-user capacity.",
        ],
    }
