"""Check the application shell without external services."""

from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app


def test_application_starts_and_serves_versioned_documentation() -> None:
    settings = Settings(_env_file=None, app_env="test", app_name="Test application", log_level="WARNING")
    with TestClient(create_app(settings)) as client:
        response = client.get("/api/v1/openapi.json")
        assert response.status_code == 200
        assert response.json()["info"]["title"] == "Test application"
        assert client.get("/api/v1/docs").status_code == 200


def test_test_app_lifespan_does_not_construct_a_background_worker(monkeypatch) -> None:
    from app import main

    def forbidden(settings):
        raise AssertionError("Tests must not construct a worker against local storage")

    monkeypatch.setattr(main, "create_document_worker", forbidden, raising=False)
    with TestClient(create_app(Settings(_env_file=None, app_env="test"))) as client:
        assert client.get("/health").status_code == 200


def test_enabled_document_worker_starts_and_stops_with_application(monkeypatch) -> None:
    from app import main
    calls = []

    class Worker:
        def start(self):
            calls.append("start")

        def close(self):
            calls.append("close")

    monkeypatch.setattr(main, "create_document_worker", lambda settings: Worker(), raising=False)
    configuration = Settings(_env_file=None, app_env="test", document_processing_enabled=True)
    with TestClient(create_app(configuration)) as client:
        assert client.get("/health").status_code == 200
        assert calls == ["start"]
    assert calls == ["start", "close"]
