"""Real RSA verification and isolated HTTP/DB authentication, never Google sign-in."""

import json
from datetime import datetime, timedelta, timezone

import jwt
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.api.dependencies import get_db
from app.core.config import Settings
from app.main import create_app
from app.models.user import User

ORIGIN = "http://localhost:5173"
CLIENT_ID = "123456-test.apps.googleusercontent.com"
COOKIE = "slr_google_challenge"


@pytest.fixture
def google_client(db, settings):
    configured = settings.model_copy(update={"google_client_id": CLIENT_ID})
    app = create_app(configured)

    def override_db():
        try:
            yield db
        finally:
            db.rollback()

    app.dependency_overrides[get_db] = override_db
    with TestClient(app, headers={"Origin": ORIGIN}) as client:
        yield client


@pytest.fixture
def signing(monkeypatch):
    from cryptography.hazmat.primitives.asymmetric import rsa
    from app.core.google_auth import get_google_jwk_client

    get_google_jwk_client.cache_clear()

    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    jwk = json.loads(jwt.algorithms.RSAAlgorithm.to_jwk(key.public_key()))
    jwk.update(kid="test-google-key", alg="RS256", use="sig")
    monkeypatch.setattr(jwt.PyJWKClient, "fetch_data", lambda self: {"keys": [jwk]})

    def sign(expected_nonce, **overrides):
        now = datetime.now(timezone.utc)
        claims = {
            "sub": "google-stable-subject-123",
            "aud": CLIENT_ID,
            "iss": "https://accounts.google.com",
            "iat": now,
            "exp": now + timedelta(minutes=5),
            "email": "new.google@example.com",
            "email_verified": True,
            "name": "Nguyễn Google",
            "nonce": expected_nonce,
        }
        claims.update(overrides)
        return jwt.encode(claims, key, algorithm="RS256", headers={"kid": "test-google-key"})

    return sign


def begin(client):
    response = client.get("/api/v1/auth/google/config")
    assert response.status_code == 200
    return response.json()["nonce"]


def authenticate(client, signing, **overrides):
    nonce = begin(client)
    return client.post(
        "/api/v1/auth/google/login",
        json={"credential": signing(nonce, **overrides), "nonce": nonce},
    )


def test_unconfigured_google_is_explicitly_disabled(client):
    response = client.get("/api/v1/auth/google/config")
    assert response.status_code == 200
    assert response.json() == {"enabled": False, "client_id": None, "nonce": None}
    assert "no-store" in response.headers["cache-control"]
    assert (
        client.post("/api/v1/auth/google/login", json={"credential": "x", "nonce": "x"}).status_code
        == 503
    )


def test_config_sets_private_challenge_and_only_exposes_public_id(google_client):
    response = google_client.get("/api/v1/auth/google/config")
    assert response.status_code == 200
    assert response.json()["enabled"] is True
    assert response.json()["client_id"] == CLIENT_ID
    assert len(response.json()["nonce"]) >= 32
    cookie = response.headers["set-cookie"]
    assert "HttpOnly" in cookie and "SameSite=lax" in cookie and "Max-Age=600" in cookie
    assert "no-store" in response.headers["cache-control"]


def test_google_creates_student_and_returns_internal_jwt(google_client, signing, db):
    response = authenticate(google_client, signing)
    assert response.status_code == 200, response.text
    token = response.json()["access_token"]
    me = google_client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json()["role"] == "STUDENT"
    assert me.json()["full_name"] == "Nguyễn Google"
    assert "google_subject" not in me.json() and "password_hash" not in me.json()
    user = db.scalar(select(User).where(User.email == "new.google@example.com"))
    assert user.google_subject == "google-stable-subject-123" and user.password_hash is None
    assert COOKIE not in google_client.cookies
    assert (
        google_client.post(
            "/api/v1/auth/login", json={"email": user.email, "password": "arbitrary-password"}
        ).status_code
        == 401
    )


@pytest.mark.parametrize(
    "claim,value",
    [
        ("aud", "other-app.apps.googleusercontent.com"),
        ("iss", "https://attacker.example"),
        ("exp", 1),
        ("nonce", "other-nonce"),
        ("email_verified", False),
        ("email_verified", "true"),
        ("sub", ""),
        ("email", "not-an-email"),
        ("iat", 9999999999),
        ("aud", [CLIENT_ID, "other-app.apps.googleusercontent.com"]),
    ],
)
def test_wrong_claims_rejected(google_client, signing, db, claim, value):
    response = authenticate(google_client, signing, **{claim: value})
    assert response.status_code == 401, response.text
    assert list(db.scalars(select(User))) == []


def test_forged_signature_and_wrong_algorithm_rejected(google_client, signing):
    nonce = begin(google_client)
    valid = signing(nonce)
    payload = jwt.decode(valid, options={"verify_signature": False})
    forged = jwt.encode(
        payload,
        "not-a-google-signing-key-for-local-tests",
        algorithm="HS256",
        headers={"kid": "test-google-key"},
    )
    for credential in (forged, "malformed", valid[:-20] + "A" * 20):
        response = google_client.post(
            "/api/v1/auth/google/login", json={"credential": credential, "nonce": nonce}
        )
        assert response.status_code == 401
        assert credential not in response.text


@pytest.mark.parametrize(
    "attack", ["no-cookie", "wrong-cookie", "wrong-origin", "no-origin", "wrong-nonce"]
)
def test_browser_challenge_required_before_verification(
    google_client, signing, monkeypatch, attack
):
    nonce = begin(google_client)
    credential = signing(nonce)

    def forbidden_network(self):
        pytest.fail("Invalid CSRF request must not fetch Google keys")

    monkeypatch.setattr(jwt.PyJWKClient, "fetch_data", forbidden_network)
    if attack == "no-cookie":
        google_client.cookies.clear()
    elif attack == "wrong-cookie":
        google_client.cookies.clear()
        google_client.cookies.set(COOKIE, "forged-challenge")
    elif attack == "wrong-origin":
        google_client.headers["Origin"] = "https://attacker.example"
    elif attack == "no-origin":
        del google_client.headers["Origin"]
    else:
        nonce = "wrong-nonce"
    response = google_client.post(
        "/api/v1/auth/google/login", json={"credential": credential, "nonce": nonce}
    )
    assert response.status_code in (401, 403)


def test_google_subject_is_stable_identity_and_preserves_existing_role(
    google_client, signing, db, accounts
):
    user = accounts["lecturer"]
    user.google_subject = "google-stable-subject-123"
    db.commit()
    response = authenticate(
        google_client, signing, email="changed@example.com", name="Changed Name"
    )
    assert response.status_code == 200
    me = google_client.get(
        "/api/v1/auth/me", headers={"Authorization": f"Bearer {response.json()['access_token']}"}
    ).json()
    assert me["id"] == str(user.id) and me["role"] == "LECTURER"
    assert me["email"] == user.email and me["full_name"] == user.full_name
    assert len(list(db.scalars(select(User)))) == 4


def test_matching_email_requires_password_then_links_without_changing_role(
    google_client, signing, db, accounts
):
    user = accounts["admin"]
    original_hash = user.password_hash
    nonce = begin(google_client)
    data = {"credential": signing(nonce, email="ADMIN@example.com"), "nonce": nonce}
    response = google_client.post("/api/v1/auth/google/login", json=data)
    assert response.status_code == 409
    assert response.json()["detail"] == "Google account needs password confirmation"
    assert user.google_subject is None
    assert (
        google_client.post(
            "/api/v1/auth/google/login", json={**data, "password": "wrong"}
        ).status_code
        == 401
    )
    assert user.google_subject is None
    response = google_client.post(
        "/api/v1/auth/google/login", json={**data, "password": "Test-password-123!"}
    )
    assert response.status_code == 200
    db.refresh(user)
    assert user.google_subject == "google-stable-subject-123"
    assert user.role.value == "ADMIN" and user.password_hash == original_hash
    assert (
        google_client.post(
            "/api/v1/auth/login", json={"email": user.email, "password": "Test-password-123!"}
        ).status_code
        == 200
    )
    assert authenticate(google_client, signing, email=user.email).status_code == 200


@pytest.mark.parametrize("linked", [True, False])
def test_inactive_account_cannot_sign_in_or_link(google_client, signing, accounts, db, linked):
    user = accounts["student"]
    user.is_active = False
    user.google_subject = "google-stable-subject-123" if linked else None
    db.commit()
    response = authenticate(google_client, signing, email=user.email)
    assert response.status_code == 401
    assert user.google_subject == ("google-stable-subject-123" if linked else None)


def test_email_already_linked_to_different_subject_is_not_reassigned(
    google_client, signing, accounts, db
):
    user = accounts["student"]
    user.google_subject = "other-google-subject"
    db.commit()
    response = authenticate(google_client, signing, email=user.email)
    assert response.status_code == 409
    db.refresh(user)
    assert user.google_subject == "other-google-subject"


def test_google_key_network_failure_is_sanitized(google_client, signing, monkeypatch):
    def unavailable(self):
        raise jwt.PyJWKClientConnectionError("private-internal-network-details")

    monkeypatch.setattr(jwt.PyJWKClient, "fetch_data", unavailable)
    response = authenticate(google_client, signing)
    assert response.status_code == 503
    assert "private-internal-network-details" not in response.text


def test_google_request_rejects_role_and_does_not_echo_secrets(google_client):
    response = google_client.post(
        "/api/v1/auth/google/login",
        json={
            "credential": "private-credential",
            "nonce": "nonce",
            "password": "private-password",
            "role": "ADMIN",
        },
    )
    assert response.status_code == 422
    assert "private-credential" not in response.text and "private-password" not in response.text


def test_google_client_id_rejects_api_keys_and_wildcard_origins():
    from pydantic import ValidationError

    with pytest.raises(ValidationError):
        Settings(_env_file=None, google_client_id="not-an-oauth-web-client")
    with pytest.raises(ValidationError):
        Settings(_env_file=None, google_client_id=CLIENT_ID, cors_origins=["*"])


def test_expired_challenge_and_internal_token_cannot_bootstrap_google(
    google_client, signing, settings
):
    nonce = begin(google_client)
    now = datetime.now(timezone.utc)
    payload = {
        "nonce": nonce,
        "iat": now - timedelta(hours=1),
        "exp": now - timedelta(minutes=1),
        "iss": settings.app_name,
        "aud": f"{settings.app_name}:google-login",
    }
    expired = jwt.encode(payload, settings.jwt_secret_key.get_secret_value(), algorithm="HS256")
    google_client.cookies.clear()
    google_client.cookies.set(COOKIE, expired)
    assert (
        google_client.post(
            "/api/v1/auth/google/login", json={"credential": signing(nonce), "nonce": nonce}
        ).status_code
        == 401
    )
    payload.update(
        exp=now + timedelta(minutes=1),
        sub="00000000-0000-0000-0000-000000000001",
        aud=settings.app_name,
    )
    internal = jwt.encode(payload, settings.jwt_secret_key.get_secret_value(), algorithm="HS256")
    google_client.cookies.clear()
    google_client.cookies.set(COOKIE, internal)
    assert (
        google_client.post(
            "/api/v1/auth/google/login", json={"credential": signing(nonce), "nonce": nonce}
        ).status_code
        == 401
    )


def test_challenge_cannot_be_used_as_application_token(google_client):
    begin(google_client)
    response = google_client.get(
        "/api/v1/auth/me", headers={"Authorization": f"Bearer {google_client.cookies.get(COOKIE)}"}
    )
    assert response.status_code == 401


def test_google_legacy_issuer_and_missing_name_are_supported(google_client, signing):
    assert (
        authenticate(google_client, signing, iss="accounts.google.com", name=None).status_code
        == 200
    )


def test_unknown_google_key_is_rejected(google_client, signing, monkeypatch):
    monkeypatch.setattr(
        jwt.PyJWKClient,
        "fetch_data",
        lambda self: {
            "keys": [
                {
                    "kty": "RSA",
                    "kid": "other-key",
                    "n": "AQAB",
                    "e": "AQAB",
                    "use": "sig",
                    "alg": "RS256",
                }
            ]
        },
    )
    assert authenticate(google_client, signing).status_code == 401


def test_google_configuration_is_not_exposed_to_untrusted_origin(google_client):
    response = google_client.get(
        "/api/v1/auth/google/config", headers={"Origin": "https://attacker.example"}
    )
    assert response.status_code == 403
    assert CLIENT_ID not in response.text


def test_credentialed_cors_is_limited_to_configured_origins(google_client):
    response = google_client.options(
        "/api/v1/auth/google/login",
        headers={
            "Origin": ORIGIN,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type",
        },
    )
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == ORIGIN
    assert response.headers["access-control-allow-credentials"] == "true"
    assert (
        google_client.options(
            "/api/v1/auth/google/login",
            headers={"Origin": "https://attacker.example", "Access-Control-Request-Method": "POST"},
        ).status_code
        == 400
    )
