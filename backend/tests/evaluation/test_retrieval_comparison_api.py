"""Uploaded reports have an ADMIN-only, bounded inspection boundary."""

from types import SimpleNamespace

from fastapi import FastAPI
from fastapi.testclient import TestClient
import pytest

from app.api.dependencies import get_current_user
from app.api.v1.retrieval_comparisons import router
from app.core.enums import UserRole
from app.core.error_handlers import register_error_handlers
from app.core.exceptions import UnauthorizedError
from app.evaluation.retrieval_comparison import MAX_COMPARISON_BYTES


def client_for(role=None):
    app = FastAPI()
    register_error_handlers(app)
    app.include_router(router, prefix="/api/v1")

    def current_user():
        if role is None:
            raise UnauthorizedError("Authentication required")
        return SimpleNamespace(role=role)

    app.dependency_overrides[get_current_user] = current_user
    return TestClient(app)


@pytest.mark.parametrize(
    "role,status", [(None, 401), (UserRole.STUDENT, 403), (UserRole.LECTURER, 403)]
)
def test_admin_only_before_report_validation(role, status):
    response = client_for(role).post(
        "/api/v1/research/retrieval-comparisons/inspect",
        files={"file": ("run.json", b"{}", "application/json")},
    )
    assert response.status_code == status


def test_invalid_or_html_upload_is_rejected_without_echoing_content():
    client = client_for(UserRole.ADMIN)
    for name, payload in [
        ("run.html", b"<script>private-content</script>"),
        ("run.json", b'{"path":"/etc/passwd"}'),
    ]:
        response = client.post(
            "/api/v1/research/retrieval-comparisons/inspect",
            files={"file": (name, payload, "application/json")},
        )
        assert response.status_code == 400
        assert "private-content" not in response.text
        assert "/etc/passwd" not in response.text


def test_oversized_upload_rejected():
    response = client_for(UserRole.ADMIN).post(
        "/api/v1/research/retrieval-comparisons/inspect",
        files={"file": ("run.json", b" " * (MAX_COMPARISON_BYTES + 1), "application/json")},
    )
    assert response.status_code == 413
