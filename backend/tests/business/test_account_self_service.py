"""Account changes require proof and invalidate credentials without widening roles."""

from datetime import datetime, timedelta, timezone
import hashlib
import importlib.util
from pathlib import Path

import jwt
import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import create_engine, inspect, text

from app.core.security import verify_password


def test_account_capabilities_and_name_only_update(client, headers, accounts):
    account = client.get("/api/v1/auth/account", headers=headers["student"])
    assert account.status_code == 200
    assert account.json() == {
        "has_password": True,
        "google_linked": False,
        "password_reset_enabled": False,
        "email_verified": False,
        "email_verification_enabled": False,
    }
    response = client.patch(
        "/api/v1/auth/me", headers=headers["student"], json={"full_name": "  Nguyễn Học  "}
    )
    assert response.status_code == 200
    assert response.json()["full_name"] == "Nguyễn Học"
    assert set(response.json()) == {
        "id",
        "full_name",
        "email",
        "role",
        "is_active",
        "created_at",
        "updated_at",
        "avatar_updated_at",
    }
    for field, value in [
        ("role", "ADMIN"),
        ("email", "stolen@example.com"),
        ("google_subject", "other"),
        ("token_version", 0),
    ]:
        assert (
            client.patch(
                "/api/v1/auth/me", headers=headers["student"], json={"full_name": "A", field: value}
            ).status_code
            == 422
        )
    assert accounts["student"].role.value == "STUDENT"


def test_change_password_rejects_wrong_proof_and_preserves_session(client, headers):
    response = client.post(
        "/api/v1/auth/change-password",
        headers=headers["student"],
        json={"current_password": "wrong", "new_password": "New-password-123!"},
    )
    assert response.status_code == 400
    assert client.get("/api/v1/auth/me", headers=headers["student"]).status_code == 200


def test_password_change_revokes_sessions_and_pending_reset(client, headers, accounts, db):
    user = accounts["student"]
    user.password_reset_token_hash = "a" * 64
    user.password_reset_expires_at = datetime.now(timezone.utc) + timedelta(minutes=10)
    db.commit()
    response = client.post(
        "/api/v1/auth/change-password",
        headers=headers["student"],
        json={"current_password": "Test-password-123!", "new_password": "New-password-123!"},
    )
    assert response.status_code == 204
    assert user.token_version == 1
    assert user.password_reset_token_hash is None
    assert client.get("/api/v1/auth/me", headers=headers["student"]).status_code == 401
    assert (
        client.post(
            "/api/v1/auth/login", json={"email": user.email, "password": "Test-password-123!"}
        ).status_code
        == 401
    )
    login = client.post(
        "/api/v1/auth/login", json={"email": user.email, "password": "New-password-123!"}
    )
    assert login.status_code == 200
    assert (
        client.get(
            "/api/v1/auth/me", headers={"Authorization": "Bearer " + login.json()["access_token"]}
        ).status_code
        == 200
    )


def test_legacy_tokens_only_work_at_version_zero(client, accounts, settings, db):
    user = accounts["student"]
    now = datetime.now(timezone.utc)
    claims = {
        "sub": str(user.id),
        "iat": now,
        "exp": now + timedelta(hours=1),
        "iss": settings.app_name,
        "aud": settings.app_name,
    }

    def request(payload):
        token = jwt.encode(payload, settings.jwt_secret_key.get_secret_value(), algorithm="HS256")
        return client.get("/api/v1/auth/me", headers={"Authorization": "Bearer " + token})

    assert request(claims).status_code == 200
    for version in [-1, True, "0", None]:
        assert request({**claims, "ver": version}).status_code == 401
    user.token_version = 1
    db.commit()
    assert request(claims).status_code == 401


def test_google_only_accounts_cannot_set_local_password(client, accounts, headers, db):
    user = accounts["student"]
    user.google_subject = "verified-google-subject"
    user.password_hash = None
    db.commit()
    assert (
        client.get("/api/v1/auth/account", headers=headers["student"]).json()["has_password"]
        is False
    )
    response = client.post(
        "/api/v1/auth/change-password",
        headers=headers["student"],
        json={"current_password": "anything", "new_password": "New-password-123!"},
    )
    assert response.status_code == 400
    assert user.password_hash is None
    assert user.google_subject == "verified-google-subject"


def test_recovery_disabled_returns_safe_uniform_error(client):
    assert client.get("/api/v1/auth/recovery/config").json() == {"enabled": False}
    responses = [
        client.post("/api/v1/auth/forgot-password", json={"email": email})
        for email in ["student@example.com", "missing@example.com"]
    ]
    assert [response.status_code for response in responses] == [503, 503]
    assert responses[0].json() == responses[1].json()
    assert "smtp" not in responses[0].text.lower()


@pytest.fixture
def recovery(client, settings, monkeypatch, db):
    from contextlib import contextmanager
    from sqlalchemy.orm import Session
    from app.api.dependencies import get_configuration
    from app.services.password_recovery import SmtpPasswordResetMailer

    configured = settings.model_copy(
        update={
            "smtp_host": "mail.example.com",
            "smtp_port": 587,
            "smtp_username": "",
            "smtp_password": "",
            "smtp_from_email": "learning@example.com",
            "smtp_starttls": True,
            "smtp_ssl": False,
            "smtp_timeout_seconds": 10,
            "frontend_base_url": "https://learning.example.com",
            "password_reset_token_minutes": 30,
            "password_reset_cooldown_seconds": 60,
        }
    )
    client.app.dependency_overrides[get_configuration] = lambda: configured

    @contextmanager
    def recovery_session():
        with Session(db.get_bind(), expire_on_commit=False) as session:
            assert session is not db
            yield session
        db.expire_all()

    monkeypatch.setattr(
        "app.services.password_recovery_jobs.get_session_factory",
        lambda config: recovery_session,
    )
    messages = []
    monkeypatch.setattr(
        SmtpPasswordResetMailer, "send", lambda self, email, token: messages.append((email, token))
    )
    return configured, messages


def test_forgot_password_is_uniform_hashes_token_and_throttles(client, accounts, recovery):
    _, messages = recovery
    known = client.post("/api/v1/auth/forgot-password", json={"email": "STUDENT@example.com"})
    unknown = client.post("/api/v1/auth/forgot-password", json={"email": "missing@example.com"})
    assert known.status_code == unknown.status_code == 202
    assert known.json() == unknown.json()
    assert len(messages) == 1
    email, token = messages[0]
    assert email == "student@example.com"
    assert token not in known.text
    assert (
        accounts["student"].password_reset_token_hash == hashlib.sha256(token.encode()).hexdigest()
    )
    assert accounts["student"].password_reset_token_hash != token
    client.post("/api/v1/auth/forgot-password", json={"email": email})
    assert len(messages) == 1


def test_reset_is_single_use_and_invalidates_sessions(client, headers, accounts, recovery):
    _, messages = recovery
    user = accounts["student"]
    client.post("/api/v1/auth/forgot-password", json={"email": user.email})
    token = messages[0][1]
    data = {"token": token, "new_password": "Recovered-password-123!"}
    response = client.post("/api/v1/auth/reset-password", json=data)
    assert response.status_code == 204
    assert verify_password(data["new_password"], user.password_hash)
    assert user.token_version == 1
    assert user.password_reset_token_hash is None
    assert client.get("/api/v1/auth/me", headers=headers["student"]).status_code == 401
    assert client.post("/api/v1/auth/reset-password", json=data).status_code == 400


def test_expired_reset_and_inactive_accounts_are_rejected(client, accounts, db, recovery):
    _, messages = recovery
    user = accounts["student"]
    client.post("/api/v1/auth/forgot-password", json={"email": user.email})
    token = messages[0][1]
    user.password_reset_expires_at = datetime.now(timezone.utc) - timedelta(seconds=1)
    db.commit()
    assert (
        client.post(
            "/api/v1/auth/reset-password",
            json={"token": token, "new_password": "Recovered-password-123!"},
        ).status_code
        == 400
    )
    user.is_active = False
    db.commit()
    first = client.post("/api/v1/auth/forgot-password", json={"email": user.email})
    second = client.post("/api/v1/auth/forgot-password", json={"email": "absent@example.com"})
    assert first.status_code == second.status_code == 202
    assert first.json() == second.json()
    assert len(messages) == 1


def test_recovery_does_not_add_password_to_google_only_account(client, accounts, db, recovery):
    _, messages = recovery
    user = accounts["student"]
    user.google_subject = "verified-google-subject"
    user.password_hash = None
    db.commit()
    assert (
        client.post("/api/v1/auth/forgot-password", json={"email": user.email}).status_code == 202
    )
    assert messages == []
    assert user.password_hash is None


def test_delivery_error_is_uniform_and_contains_no_token(
    client, recovery, monkeypatch, caplog, accounts
):
    from app.services.password_recovery import SmtpPasswordResetMailer

    def fail(self, email, token):
        raise OSError("secret-token-and-transport-password")

    monkeypatch.setattr(SmtpPasswordResetMailer, "send", fail)
    known = client.post("/api/v1/auth/forgot-password", json={"email": "student@example.com"})
    unknown = client.post("/api/v1/auth/forgot-password", json={"email": "missing@example.com"})
    assert known.status_code == unknown.status_code == 202
    assert known.json() == unknown.json()
    assert "secret-token-and-transport-password" not in caplog.text + known.text
    assert accounts["student"].password_reset_token_hash is None


def test_smtp_transport_uses_trusted_url_and_tls(recovery, monkeypatch):
    from app.services.password_recovery import SmtpPasswordResetMailer

    configured, _ = recovery
    sent = []

    class Mailbox:
        def __init__(self, *args, **kwargs):
            sent.append(("connect", args, kwargs))

        def __enter__(self):
            return self

        def __exit__(self, *args):
            pass

        def starttls(self, **kwargs):
            sent.append(("tls",))

        def send_message(self, message):
            sent.append(("message", message))

    monkeypatch.undo()
    monkeypatch.setattr("app.services.password_recovery.smtplib.SMTP", Mailbox)
    SmtpPasswordResetMailer(configured).send("student@example.com", "one-time-reset-token")
    assert sent[1] == ("tls",)
    message = sent[2][1]
    assert message["To"] == "student@example.com"
    assert (
        "https://learning.example.com/reset-password#token=one-time-reset-token"
        in message.get_content()
    )


def test_account_migration_preserves_existing_rows_and_login_methods():
    path = Path(__file__).parents[2] / "alembic/versions/c4f8a1d92e70_account_recovery.py"
    assert path.exists(), "Account self-service requires an additive migration"
    spec = importlib.util.spec_from_file_location("account_migration", path)
    migration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(migration)
    assert migration.down_revision == "8b13f6a29c40"
    engine = create_engine("sqlite://")
    with engine.begin() as connection:
        connection.execute(
            text(
                "CREATE TABLE users (id INTEGER PRIMARY KEY, email VARCHAR(320), password_hash VARCHAR(255), google_subject VARCHAR(255), role VARCHAR(20))"
            )
        )
        connection.execute(
            text("INSERT INTO users VALUES (1, 'google@example.com', NULL, 'google-sub', 'ADMIN')")
        )
        migration.op = Operations(MigrationContext.configure(connection))
        migration.upgrade()
        assert inspect(connection).get_table_names() == ["users"]
        row = connection.execute(
            text("SELECT email,password_hash,google_subject,role,token_version FROM users")
        ).one()
        assert tuple(row) == ("google@example.com", None, "google-sub", "ADMIN", 0)
        migration.downgrade()
        assert connection.execute(
            text("SELECT email,password_hash,google_subject,role FROM users")
        ).one() == ("google@example.com", None, "google-sub", "ADMIN")
    engine.dispose()


def test_reset_secrets_are_not_echoed_in_validation(client):
    token = "private-reset-token"
    password = "private-password"
    response = client.post(
        "/api/v1/auth/reset-password", json={"token": token, "new_password": password}
    )
    assert response.status_code == 422
    assert token not in response.text
    assert password not in response.text


def test_password_change_rejects_reusing_current_password(client, headers):
    response = client.post(
        "/api/v1/auth/change-password",
        headers=headers["student"],
        json={"current_password": "Test-password-123!", "new_password": "Test-password-123!"},
    )
    assert response.status_code == 400
    assert client.get("/api/v1/auth/me", headers=headers["student"]).status_code == 200


def test_downgrade_cannot_reactivate_revoked_access_tokens():
    path = Path(__file__).parents[2] / "alembic/versions/c4f8a1d92e70_account_recovery.py"
    spec = importlib.util.spec_from_file_location("account_migration_guard", path)
    migration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(migration)
    engine = create_engine("sqlite://")
    with engine.begin() as connection:
        connection.execute(
            text(
                "CREATE TABLE users (id INTEGER PRIMARY KEY, email VARCHAR(320), password_hash VARCHAR(255), google_subject VARCHAR(255), role VARCHAR(20))"
            )
        )
        connection.execute(
            text("INSERT INTO users VALUES (1, 'student@example.com', 'hash', NULL, 'STUDENT')")
        )
        migration.op = Operations(MigrationContext.configure(connection))
        migration.upgrade()
        connection.execute(text("UPDATE users SET token_version = 1 WHERE id = 1"))
        with pytest.raises(RuntimeError, match="revoked"):
            migration.downgrade()
        assert connection.execute(text("SELECT token_version FROM users")).scalar_one() == 1
    engine.dispose()


def test_recovery_lookup_is_deferred_until_after_uniform_response(settings):
    import asyncio
    from fastapi import BackgroundTasks, Response
    from starlette.responses import JSONResponse
    from app.api.v1 import auth as routes
    from app.schemas.auth import ForgotPasswordRequest

    assert hasattr(routes, "run_password_recovery"), (
        "Forgot-password must queue an account-agnostic background job"
    )
    configured = settings.model_copy(
        update={
            "smtp_host": "mail.example.com",
            "smtp_from_email": "learning@example.com",
        }
    )
    events = []
    original = routes.run_password_recovery
    routes.run_password_recovery = lambda data, config: events.append(("job", data.email))
    try:
        background = BackgroundTasks()
        response = Response()
        result = routes.forgot_password(
            data=ForgotPasswordRequest(email="student@example.com"),
            background_tasks=background,
            response=response,
            settings=configured,
        )
        assert events == []

        async def send(message):
            events.append((message["type"], message.get("status")))

        async def receive():
            return {"type": "http.request"}

        asyncio.run(
            JSONResponse(result.model_dump(), status_code=202, background=background)(
                {"type": "http"}, receive, send
            )
        )
        assert [event[0] for event in events] == [
            "http.response.start",
            "http.response.body",
            "job",
        ]
        assert events[0][1] == 202
    finally:
        routes.run_password_recovery = original


def test_production_recovery_rejects_plaintext_transport(settings, monkeypatch):
    from app.services.password_recovery import SmtpPasswordResetMailer, password_recovery_enabled
    from app.core.exceptions import ServiceUnavailableError

    plaintext = settings.model_copy(
        update={
            "app_env": "production",
            "smtp_host": "mail.example.com",
            "smtp_from_email": "learning@example.com",
            "smtp_starttls": False,
            "smtp_ssl": False,
            "frontend_base_url": "https://learning.example.com",
        }
    )
    assert password_recovery_enabled(plaintext) is False
    monkeypatch.setattr(
        "app.services.password_recovery.smtplib.SMTP",
        lambda *args, **kwargs: pytest.fail("Unsafe SMTP must never open a connection"),
    )
    with pytest.raises(ServiceUnavailableError):
        SmtpPasswordResetMailer(plaintext).send("student@example.com", "token")
