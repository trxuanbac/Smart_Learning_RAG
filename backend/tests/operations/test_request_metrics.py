"""Operational telemetry contains real bounded request facts without user content."""

import asyncio


def test_monitor_counts_complete_response_and_excludes_sensitive_request_values():
    from app.operations.request_metrics import RequestMetrics, RequestMetricsMiddleware

    collector = RequestMetrics(sample_limit=3)

    async def app(scope, receive, send):
        scope["route"] = type("Route", (), {"path": "/api/v1/documents/{id}"})()
        await send({"type": "http.response.start", "status": 200, "headers": []})
        await send({"type": "http.response.body", "body": b"private-answer"})

    messages = []

    async def send(message):
        messages.append(message)

    scope = {
        "type": "http",
        "method": "GET",
        "path": "/api/v1/documents/private-id",
        "query_string": b"token=private-token",
        "headers": [(b"authorization", b"Bearer secret")],
    }
    asyncio.run(RequestMetricsMiddleware(app, collector)(scope, None, send))
    snapshot = collector.snapshot()
    assert snapshot["completed_requests"] == 1
    assert snapshot["active_requests"] == 0
    assert snapshot["routes"][0]["route"] == "/api/v1/documents/{id}"
    assert snapshot["routes"][0]["latency_sample_count"] == 1
    assert snapshot["routes"][0]["p95_latency_ms"] >= 0
    text = str(snapshot)
    assert not any(
        value in text for value in ["private-id", "private-token", "secret", "private-answer"]
    )
    assert any(name == b"x-request-id" for name, value in messages[0]["headers"])


def test_monitor_measures_entire_stream_and_records_aborted_response():
    from app.operations.request_metrics import RequestMetrics, RequestMetricsMiddleware

    collector = RequestMetrics(sample_limit=2)

    async def broken(scope, receive, send):
        await send({"type": "http.response.start", "status": 200, "headers": []})
        await send({"type": "http.response.body", "body": b"data", "more_body": True})
        raise RuntimeError("private error")

    async def send(message):
        pass

    try:
        asyncio.run(
            RequestMetricsMiddleware(broken, collector)(
                {"type": "http", "method": "GET", "path": "/private"}, None, send
            )
        )
    except RuntimeError:
        pass
    snapshot = collector.snapshot()
    assert snapshot["aborted_requests"] == 1 and snapshot["completed_requests"] == 0
    assert snapshot["routes"][0]["route"] == "UNMATCHED"
    assert snapshot["routes"][0]["latency_sample_count"] == 0


def test_monitor_latency_window_is_bounded():
    from app.operations.request_metrics import RequestMetrics

    collector = RequestMetrics(sample_limit=3)
    for value in range(20):
        collector.begin()
        collector.finish("GET", "/health", 200, float(value), complete=True)
    snapshot = collector.snapshot()
    assert snapshot["completed_requests"] == 20
    assert snapshot["routes"][0]["latency_sample_count"] == 3
    assert snapshot["routes"][0]["p50_latency_ms"] == 18


def test_fastapi_unhandled_error_has_request_id_and_completed_500_measurement():
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    from app.operations.request_metrics import RequestMetrics, RequestMetricsMiddleware

    collector = RequestMetrics()
    app = FastAPI()
    app.add_middleware(RequestMetricsMiddleware, collector=collector)

    @app.get("/broken")
    def broken():
        raise RuntimeError("private failure details")

    with TestClient(app, raise_server_exceptions=False) as client:
        response = client.get("/broken")
    assert response.status_code == 500
    assert response.headers.get("x-request-id")
    assert response.json() == {"detail": "Internal server error"}
    snapshot = collector.snapshot()
    assert snapshot["completed_requests"] == 1 and snapshot["aborted_requests"] == 0
