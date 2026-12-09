"""Auth API exercises hashing, JWT verification and database account state."""

from app.core.security import verify_password
from app.repositories.user_repository import UserRepository


def test_public_registration_is_student_and_hashes_password(client, db) -> None:
    response = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Nguyễn Văn A",
            "email": "New@EXAMPLE.com",
            "password": "Secure-password-123!",
        },
    )
    assert response.status_code == 201, response.text
    assert response.json()["role"] == "STUDENT"
    assert "password_hash" not in response.json()
    user = UserRepository(db).get_by_email("new@example.com")
    assert user.password_hash != "Secure-password-123!"
    assert verify_password("Secure-password-123!", user.password_hash)
    assert (
        client.post(
            "/api/v1/auth/register",
            json={
                "full_name": "A",
                "email": "new@example.com",
                "password": "Secure-password-123!",
            },
        ).status_code
        == 409
    )


def test_registration_rejects_self_selected_role(client) -> None:
    response = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "A",
            "email": "x@example.com",
            "password": "Secure-password-123!",
            "role": "ADMIN",
        },
    )
    assert response.status_code == 422


def test_login_me_and_invalid_password(client, headers) -> None:
    response = client.post(
        "/api/v1/auth/login",
        json={"email": "student@example.com", "password": "Test-password-123!"},
    )
    assert response.status_code == 200
    token = response.json()["access_token"]
    assert response.json()["token_type"] == "bearer"
    me = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json()["email"] == "student@example.com"
    for email in ("student@example.com", "missing@example.com"):
        assert (
            client.post(
                "/api/v1/auth/login", json={"email": email, "password": "wrong"}
            ).status_code
            == 401
        )


def test_missing_invalid_and_inactive_tokens(client, db, accounts, headers) -> None:
    assert client.get("/api/v1/auth/me").status_code == 401
    assert (
        client.get(
            "/api/v1/auth/me", headers={"Authorization": "Bearer invalid"}
        ).status_code
        == 401
    )
    accounts["student"].is_active = False
    db.commit()
    assert client.get("/api/v1/auth/me", headers=headers["student"]).status_code == 401
    assert (
        client.post(
            "/api/v1/auth/login",
            json={"email": "student@example.com", "password": "Test-password-123!"},
        ).status_code
        == 401
    )


def test_bad_password_validation_does_not_echo_password(client) -> None:
    response = client.post(
        "/api/v1/auth/register",
        json={"full_name": "A", "email": "x@example.com", "password": "xS9!a"},
    )
    assert response.status_code == 422
    assert "xS9!a" not in response.text


def test_expired_and_forged_tokens_are_rejected(client, accounts, settings) -> None:
    from datetime import datetime, timedelta, timezone
    import jwt

    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(accounts["student"].id),
        "iat": now - timedelta(hours=2),
        "exp": now - timedelta(hours=1),
        "iss": settings.app_name,
        "aud": settings.app_name,
    }
    expired = jwt.encode(
        payload, settings.jwt_secret_key.get_secret_value(), algorithm="HS256"
    )
    assert (
        client.get(
            "/api/v1/auth/me", headers={"Authorization": f"Bearer {expired}"}
        ).status_code
        == 401
    )
    payload["exp"] = now + timedelta(hours=1)
    forged = jwt.encode(
        payload, "different-test-key-not-for-production-123456789", algorithm="HS256"
    )
    assert (
        client.get(
            "/api/v1/auth/me", headers={"Authorization": f"Bearer {forged}"}
        ).status_code
        == 401
    )
