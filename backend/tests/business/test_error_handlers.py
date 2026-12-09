"""Global errors have deliberate statuses and never expose raw inputs/tracebacks."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import IntegrityError
from app.main import create_app
from app.core.exceptions import (
    DomainError,
    UnauthorizedError,
    ForbiddenError,
    NotFoundError,
    ConflictError,
)


@pytest.mark.parametrize(
    "exception,status",
    [
        (DomainError("bad"), 400),
        (UnauthorizedError("login"), 401),
        (ForbiddenError("no"), 403),
        (NotFoundError("missing"), 404),
        (ConflictError("duplicate"), 409),
        (RuntimeError("sensitive-internal-value"), 500),
        (
            IntegrityError("SQL with sensitive value", {}, Exception("DB constraint")),
            409,
        ),
    ],
)
def test_global_error_mapping(settings, exception, status) -> None:
    application = create_app(settings)

    @application.get("/api/v1/test-error")
    def raise_error():
        raise exception

    with TestClient(application, raise_server_exceptions=False) as client:
        response = client.get("/api/v1/test-error")
        assert response.status_code == status
        assert "sensitive" not in response.text
        assert "Traceback" not in response.text
        if status == 401:
            assert response.headers["WWW-Authenticate"] == "Bearer"
