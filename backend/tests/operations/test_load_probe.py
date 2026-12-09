"""Probe fixtures measure only transport behavior, never real application capacity."""

import asyncio
from collections.abc import AsyncIterator
import json
from pathlib import Path
import time

import httpx
import pytest

from app.operations.load_probe import LoadProbeConfig, measure_local_endpoints
from scripts.measure_local_load import main


@pytest.mark.parametrize("base", [
    "https://example.com", "http://localhost.example.org", "http://localhost@evil.test",
    "http://127.0.0.1.evil.test", "http://127.0.0.1/other", "http://localhost?x=1",
    "http://localhost#x", "file:///tmp/test", "http://0.0.0.0", "http://192.168.1.1",
])
def test_only_explicit_loopback_origins_are_allowed(base: str) -> None:
    with pytest.raises(ValueError, match="loopback|origin"):
        LoadProbeConfig(base_url=base)


@pytest.mark.parametrize("path", [
    "/api/v1/conversations/x/messages", "/api/v1/chat", "/api/v1/documents/x/download",
    "//evil.test/health", "/health?secret=1", "/api/v1/research/runs", "/docs",
])
def test_only_small_read_only_allowlist_can_be_probed(path: str) -> None:
    with pytest.raises(ValueError, match="endpoint"):
        LoadProbeConfig(paths=(path,))


@pytest.mark.parametrize("values", [
    {"requests": 0}, {"requests": 1001}, {"concurrency": 0}, {"concurrency": 21},
    {"timeout_seconds": 31}, {"timeout_seconds": 0}, {"requests_per_second": 51},
    {"requests_per_second": 0}, {"duration_seconds": 61},
])
def test_load_limits_are_bounded(values: dict[str, int]) -> None:
    with pytest.raises(ValueError):
        LoadProbeConfig(**values)


def test_real_observations_include_status_timeout_and_no_response_contents() -> None:
    seen = []

    async def handle(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        if len(seen) == 1:
            return httpx.Response(200, json={"private": "never-export-this"})
        if len(seen) == 2:
            return httpx.Response(503, text="provider-private-detail")
        raise httpx.ReadTimeout("private connection detail", request=request)

    result = asyncio.run(measure_local_endpoints(
        LoadProbeConfig(requests=3, concurrency=1, requests_per_second=50),
        token="synthetic-not-a-real-token", transport=httpx.MockTransport(handle),
    ))
    assert result["completed_requests"] == 3
    assert result["successful_requests"] == 1
    assert result["failed_requests"] == 2
    assert result["status_counts"] == {"200": 1, "503": 1}
    assert result["transport_error_counts"] == {"timeout": 1}
    assert result["latency_ms"]["p95"] >= result["latency_ms"]["p50"] >= 0
    assert all(request.method == "GET" for request in seen)
    assert all(request.headers["Authorization"] == "Bearer synthetic-not-a-real-token" for request in seen)
    exported = json.dumps(result)
    assert "synthetic-not-a-real-token" not in exported
    assert "never-export-this" not in exported and "provider-private-detail" not in exported


def test_redirect_is_recorded_without_following_external_location() -> None:
    seen = []

    async def handle(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(302, headers={"Location": "https://external.invalid"})

    result = asyncio.run(measure_local_endpoints(
        LoadProbeConfig(requests=1), transport=httpx.MockTransport(handle),
    ))
    assert len(seen) == 1
    assert result["status_counts"] == {"302": 1}
    assert result["successful_requests"] == 0


def test_stream_close_failure_counts_once_as_a_transport_error() -> None:
    class BrokenClose(httpx.AsyncByteStream):
        async def __aiter__(self) -> AsyncIterator[bytes]:
            yield b"private-body"

        async def aclose(self) -> None:
            raise httpx.ReadError("private close detail")

    result = asyncio.run(measure_local_endpoints(
        LoadProbeConfig(requests=1),
        transport=httpx.MockTransport(lambda request: httpx.Response(200, stream=BrokenClose())),
    ))
    assert result["completed_requests"] == 1
    assert sum(result["status_counts"].values()) + sum(result["transport_error_counts"].values()) == 1
    assert result["successful_requests"] == 0


def test_probe_never_exceeds_configured_concurrency() -> None:
    active = maximum = 0

    async def handle(request: httpx.Request) -> httpx.Response:
        nonlocal active, maximum
        active += 1
        maximum = max(maximum, active)
        await asyncio.sleep(0.04)
        active -= 1
        return httpx.Response(200)

    result = asyncio.run(measure_local_endpoints(
        LoadProbeConfig(requests=8, concurrency=2, requests_per_second=50),
        transport=httpx.MockTransport(handle),
    ))
    assert 1 <= maximum <= 2
    assert result["completed_requests"] == 8


def test_total_timeout_bounds_even_a_transport_that_never_answers() -> None:
    async def handle(request: httpx.Request) -> httpx.Response:
        await asyncio.sleep(10)
        return httpx.Response(200)

    result = asyncio.run(measure_local_endpoints(
        LoadProbeConfig(requests=1, timeout_seconds=0.02), transport=httpx.MockTransport(handle),
    ))
    assert result["transport_error_counts"] == {"timeout": 1}
    assert result["elapsed_seconds"] < 1


def test_duration_stops_new_requests_without_fabricating_missing_latencies() -> None:
    result = asyncio.run(measure_local_endpoints(
        LoadProbeConfig(requests=100, requests_per_second=1, duration_seconds=0.02),
        transport=httpx.MockTransport(lambda request: httpx.Response(200)),
    ))
    assert result["completed_requests"] == 1
    assert result["requested_requests"] == 100
    assert result["latency_ms"]["p50"] is not None


def test_delayed_event_loop_does_not_release_a_catch_up_burst() -> None:
    starts: list[float] = []

    async def handle(request: httpx.Request) -> httpx.Response:
        starts.append(time.perf_counter())
        if len(starts) == 1:
            await asyncio.sleep(0.005)
            time.sleep(0.06)  # Simulate a scheduling stall, not network capacity.
        return httpx.Response(200)

    asyncio.run(measure_local_endpoints(
        LoadProbeConfig(requests=4, concurrency=4, requests_per_second=50),
        transport=httpx.MockTransport(handle),
    ))
    assert all(right - left >= 0.018 for left, right in zip(starts, starts[1:]))


def test_cli_rejects_external_target_before_writing_output(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    output = tmp_path / "not-written.json"
    assert main(["--base-url", "https://external.invalid", "--output", str(output)]) == 2
    assert not output.exists()
    assert "loopback" in capsys.readouterr().err


def test_cli_does_not_overwrite_previous_measurements(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    output = tmp_path / "existing.json"
    output.write_text("keep-original")
    assert main(["--output", str(output)]) == 2
    assert output.read_text() == "keep-original"

