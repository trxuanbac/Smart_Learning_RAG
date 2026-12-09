"""Public documentation, configured CORS and complete versioned routes."""

from fastapi.testclient import TestClient
from app.main import create_app


def test_documentation_and_all_routers(settings) -> None:
    with TestClient(create_app(settings)) as client:
        assert client.get("/docs").status_code == 200
        assert client.get("/api/v1/docs").status_code == 200
        assert client.get("/health").json() == {"status": "ok"}
        paths = client.get("/api/v1/openapi.json").json()["paths"]
        for path in (
            "auth/register",
            "auth/login",
            "auth/me",
            "users",
            "majors",
            "subjects",
            "documents",
            "conversations",
            "conversations/{conversation_id}/messages",
        ):
            assert f"/api/v1/{path}" in paths


def test_cors_allows_configured_frontend(settings) -> None:
    with TestClient(
        create_app(
            settings.model_copy(update={"cors_origins": ["http://localhost:5173"]})
        )
    ) as client:
        response = client.options(
            "/api/v1/auth/login",
            headers={
                "Origin": "http://localhost:5173",
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "authorization,content-type",
            },
        )
        assert response.status_code == 200
        assert (
            response.headers["access-control-allow-origin"] == "http://localhost:5173"
        )
        assert (
            client.options(
                "/api/v1/auth/login",
                headers={
                    "Origin": "http://untrusted.test",
                    "Access-Control-Request-Method": "POST",
                },
            ).status_code
            == 400
        )
