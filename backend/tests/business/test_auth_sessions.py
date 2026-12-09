"""Server logout must invalidate copied tokens without logging out another device."""

from app.core.security import create_access_token


def test_logout_revokes_only_current_access_token(client, accounts, settings):
    user = accounts["student"]
    first = create_access_token(user.id, settings, user.token_version)
    second = create_access_token(user.id, settings, user.token_version)
    assert first != second
    one = {"Authorization": f"Bearer {first}"}
    two = {"Authorization": f"Bearer {second}"}
    assert client.post("/api/v1/auth/logout", headers=one).status_code == 204
    assert client.get("/api/v1/auth/me", headers=one).status_code == 401
    assert client.get("/api/v1/auth/me", headers=two).status_code == 200


def test_logout_all_revokes_all_preexisting_tokens(client, accounts, settings):
    user = accounts["student"]
    headers = [
        {"Authorization": f"Bearer {create_access_token(user.id, settings, user.token_version)}"}
        for _ in range(2)
    ]
    assert client.post("/api/v1/auth/logout-all", headers=headers[0]).status_code == 204
    assert all(client.get("/api/v1/auth/me", headers=value).status_code == 401 for value in headers)
    new = client.post(
        "/api/v1/auth/login", json={"email": user.email, "password": "Test-password-123!"}
    )
    assert new.status_code == 200
    assert (
        client.get(
            "/api/v1/auth/me", headers={"Authorization": f"Bearer {new.json()['access_token']}"}
        ).status_code
        == 200
    )


def test_logout_requires_verified_bearer_and_never_exposes_revocation_state(client, headers):
    for path in ("/api/v1/auth/logout", "/api/v1/auth/logout-all"):
        assert client.post(path).status_code == 401
        assert client.post(path, headers={"Authorization": "Bearer forged"}).status_code == 401
    response = client.get("/api/v1/auth/me", headers=headers["student"])
    assert "revoked_access_tokens" not in response.text


def test_revocations_keep_only_hashes_and_prune_expired_entries(client, accounts, settings, db):
    import hashlib
    from datetime import datetime, timezone

    user = accounts["student"]
    user.revoked_access_tokens = [
        {"token_sha256": "0" * 64, "expires_at": int(datetime.now(timezone.utc).timestamp()) - 1}
    ]
    db.commit()
    token = create_access_token(user.id, settings, user.token_version)
    assert (
        client.post("/api/v1/auth/logout", headers={"Authorization": "Bearer " + token}).status_code
        == 204
    )
    db.refresh(user)
    assert len(user.revoked_access_tokens) == 1
    assert (
        user.revoked_access_tokens[0]["token_sha256"] == hashlib.sha256(token.encode()).hexdigest()
    )
    assert token not in str(user.revoked_access_tokens)


def test_capacity_never_evicts_live_revocations_and_reactivates_copied_tokens(
    client, accounts, settings, db
):
    import hashlib
    from datetime import datetime, timedelta, timezone
    from app.services.auth_sessions import MAX_REVOKED_TOKENS

    user = accounts["student"]
    expiry = int((datetime.now(timezone.utc) + timedelta(hours=1)).timestamp())
    user.revoked_access_tokens = [
        {"token_sha256": hashlib.sha256(str(index).encode()).hexdigest(), "expires_at": expiry}
        for index in range(MAX_REVOKED_TOKENS)
    ]
    db.commit()
    one = create_access_token(user.id, settings, user.token_version)
    two = create_access_token(user.id, settings, user.token_version)
    assert (
        client.post("/api/v1/auth/logout", headers={"Authorization": "Bearer " + one}).status_code
        == 204
    )
    assert (
        client.get("/api/v1/auth/me", headers={"Authorization": "Bearer " + two}).status_code == 401
    )
    db.refresh(user)
    assert user.revoked_access_tokens is None and user.token_version == 1


def test_malformed_private_revocation_state_fails_closed(client, accounts, headers, db):
    user = accounts["student"]
    user.revoked_access_tokens = [{"unexpected": "state"}]
    db.commit()
    response = client.get("/api/v1/auth/me", headers=headers["student"])
    assert response.status_code == 401 and "unexpected" not in response.text
