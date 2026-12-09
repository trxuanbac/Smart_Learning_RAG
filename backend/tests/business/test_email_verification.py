"""Real verification workflow with an isolated mail transport, never an SMTP call."""

from datetime import datetime, timedelta, timezone
import hashlib
import smtplib
import pytest
from pydantic import SecretStr
from app.core.exceptions import DomainError
from app.repositories.user_repository import UserRepository
from app.services.email_verification import EmailVerificationService


@pytest.fixture
def verification(db, settings):
    class Mailer:
        messages = []

        def send(self, email, token):
            self.messages.append((email, token))

    mailer = Mailer()
    configuration = settings.model_copy(
        update={
            "email_verification_enabled": True,
            "smtp_host": "localhost",
            "smtp_from_email": "noreply@example.com",
            "smtp_starttls": False,
        }
    )
    return EmailVerificationService(UserRepository(db), configuration, mailer=mailer), mailer


def test_verification_stores_only_hash_and_consumes_token_once(verification, accounts, db):
    service, mailer = verification
    user = accounts["student"]
    service.request(user.email)
    assert len(mailer.messages) == 1
    email, token = mailer.messages[0]
    db.refresh(user)
    assert email == user.email and token not in user.email_verification_token_hash
    assert (
        user.email_verification_token_hash
        == hashlib.sha256(("email-verification:" + token).encode()).hexdigest()
    )
    service.verify(SecretStr(token))
    db.refresh(user)
    assert user.email_verified_at is not None and user.email_verification_token_hash is None
    with pytest.raises(DomainError):
        service.verify(SecretStr(token))


def test_unknown_inactive_verified_and_cooldown_addresses_do_not_send(verification, accounts, db):
    service, mailer = verification
    service.request("missing@example.com")
    user = accounts["student"]
    user.is_active = False
    db.commit()
    service.request(user.email)
    assert mailer.messages == []
    user.is_active = True
    db.commit()
    service.request(user.email)
    service.request(user.email)
    assert len(mailer.messages) == 1
    service.verify(SecretStr(mailer.messages[0][1]))
    service.request(user.email)
    assert len(mailer.messages) == 1


def test_expired_and_reset_purpose_tokens_cannot_verify_email(verification, accounts, db):
    service, mailer = verification
    user = accounts["student"]
    service.request(user.email)
    token = mailer.messages[0][1]
    user.email_verification_expires_at = datetime.now(timezone.utc) - timedelta(seconds=1)
    db.commit()
    with pytest.raises(DomainError):
        service.verify(SecretStr(token))
    with pytest.raises(DomainError):
        service.verify(SecretStr("reset-purpose-token-" + "a" * 32))
    assert user.email_verified_at is None


def test_delivery_failure_clears_unsent_secret_and_never_logs_transport_detail(
    verification, accounts, db, caplog
):
    service, _ = verification

    class FailingMailer:
        def send(self, email, token):
            raise smtplib.SMTPAuthenticationError(535, b"private-transport-secret")

    service.mailer = FailingMailer()
    service.request(accounts["student"].email)
    db.refresh(accounts["student"])
    assert accounts["student"].email_verification_token_hash is None
    assert "private-transport-secret" not in caplog.text


def test_verification_feature_is_disabled_without_configured_transport(settings, db):
    from app.services.email_verification import email_verification_enabled

    assert not email_verification_enabled(settings)


def test_public_verification_routes_are_uniform_and_tokens_are_never_echoed(
    client, monkeypatch, settings, accounts, db
):
    from app.api.dependencies import get_configuration
    from app.services.email_verification import SmtpEmailVerificationMailer
    from contextlib import nullcontext

    monkeypatch.setattr(
        "app.db.session.get_session_factory", lambda configuration: lambda: nullcontext(db)
    )

    configured = settings.model_copy(
        update={
            "email_verification_enabled": True,
            "smtp_host": "localhost",
            "smtp_from_email": "noreply@example.com",
            "smtp_starttls": False,
        }
    )
    sent = []
    monkeypatch.setattr(
        SmtpEmailVerificationMailer, "send", lambda self, email, token: sent.append((email, token))
    )
    client.app.dependency_overrides[get_configuration] = lambda: configured
    try:
        known = client.post(
            "/api/v1/auth/verification/request", json={"email": accounts["student"].email}
        )
        unknown = client.post(
            "/api/v1/auth/verification/request", json={"email": "missing@example.com"}
        )
        assert known.status_code == unknown.status_code == 202 and known.json() == unknown.json()
        assert len(sent) == 1 and sent[0][1] not in known.text
        response = client.post("/api/v1/auth/verification/confirm", json={"token": sent[0][1]})
        assert response.status_code == 204
        assert (
            client.post("/api/v1/auth/verification/confirm", json={"token": sent[0][1]}).status_code
            == 400
        )
    finally:
        client.app.dependency_overrides.pop(get_configuration, None)


def test_required_verification_register_mail_confirm_and_login_share_one_real_flow(
    client, monkeypatch, settings, db
):
    from app.api.dependencies import get_configuration
    from app.services.email_verification import SmtpEmailVerificationMailer
    from contextlib import nullcontext

    configured = settings.model_copy(
        update={
            "email_verification_enabled": True,
            "email_verification_required": True,
            "smtp_host": "localhost",
            "smtp_from_email": "noreply@example.com",
            "smtp_starttls": False,
        }
    )
    sent = []
    monkeypatch.setattr(
        "app.db.session.get_session_factory", lambda configuration: lambda: nullcontext(db)
    )
    monkeypatch.setattr(
        SmtpEmailVerificationMailer, "send", lambda self, email, token: sent.append((email, token))
    )
    client.app.dependency_overrides[get_configuration] = lambda: configured
    try:
        data = {
            "email": "new.verified@example.com",
            "full_name": "Verification fixture",
            "password": "Fixture-password-123!",
        }
        registered = client.post("/api/v1/auth/register", json=data)
        assert registered.status_code == 201 and len(sent) == 1
        assert sent[0][1] not in registered.text
        login = {"email": data["email"], "password": data["password"]}
        assert client.post("/api/v1/auth/login", json=login).status_code == 403
        assert (
            client.post("/api/v1/auth/verification/confirm", json={"token": sent[0][1]}).status_code
            == 204
        )
        assert client.post("/api/v1/auth/login", json=login).status_code == 200
    finally:
        client.app.dependency_overrides.pop(get_configuration, None)
