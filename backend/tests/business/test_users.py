"""Admin account management cannot be accessed by ordinary users."""


def test_admin_lists_and_updates_roles(client, headers, accounts) -> None:
    assert client.get("/api/v1/users", headers=headers["student"]).status_code == 403
    assert client.get("/api/v1/users", headers=headers["lecturer"]).status_code == 403
    response = client.get("/api/v1/users", headers=headers["admin"])
    assert response.status_code == 200
    assert len(response.json()) == 4
    target = accounts["student"].id
    response = client.patch(
        f"/api/v1/users/{target}/role",
        headers=headers["admin"],
        json={"role": "LECTURER"},
    )
    assert response.status_code == 200
    assert response.json()["role"] == "LECTURER"
    assert (
        client.get("/api/v1/auth/me", headers=headers["student"]).json()["role"]
        == "LECTURER"
    )
    assert (
        client.get(f"/api/v1/users/{target}", headers=headers["admin"]).status_code
        == 200
    )


def test_non_admin_cannot_promote_self(client, headers, accounts) -> None:
    assert (
        client.patch(
            f"/api/v1/users/{accounts['student'].id}/role",
            headers=headers["student"],
            json={"role": "ADMIN"},
        ).status_code
        == 403
    )


def test_last_admin_cannot_be_disabled_or_demoted(client, headers, accounts) -> None:
    url = f"/api/v1/users/{accounts['admin'].id}"
    assert (
        client.patch(
            url + "/role", headers=headers["admin"], json={"role": "STUDENT"}
        ).status_code
        == 409
    )
    assert (
        client.patch(
            url + "/status", headers=headers["admin"], json={"is_active": False}
        ).status_code
        == 409
    )


def test_admin_disables_account_and_token_immediately_stops_working(
    client, headers, accounts
) -> None:
    response = client.patch(
        f"/api/v1/users/{accounts['student'].id}/status",
        headers=headers["admin"],
        json={"is_active": False},
    )
    assert response.status_code == 200
    assert client.get("/api/v1/auth/me", headers=headers["student"]).status_code == 401
