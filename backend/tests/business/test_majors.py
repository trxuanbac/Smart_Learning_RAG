"""Major CRUD preserves authorization and referenced subject integrity."""

import uuid


def test_major_crud_and_permissions(client, headers) -> None:
    payload = {"code": "IT", "name": "Công nghệ thông tin", "description": "Ngành học"}
    assert client.get("/api/v1/majors").status_code == 401
    assert (
        client.post(
            "/api/v1/majors", headers=headers["student"], json=payload
        ).status_code
        == 403
    )
    response = client.post("/api/v1/majors", headers=headers["admin"], json=payload)
    assert response.status_code == 201, response.text
    identifier = response.json()["id"]
    assert (
        client.get("/api/v1/majors", headers=headers["student"]).json()[0]["id"]
        == identifier
    )
    assert (
        client.get(
            f"/api/v1/majors/{identifier}", headers=headers["lecturer"]
        ).status_code
        == 200
    )
    assert (
        client.post(
            "/api/v1/majors", headers=headers["admin"], json=payload
        ).status_code
        == 409
    )
    assert (
        client.put(
            f"/api/v1/majors/{identifier}",
            headers=headers["admin"],
            json={"code": "CS", "name": "Khoa học máy tính"},
        ).status_code
        == 200
    )
    assert (
        client.delete(
            f"/api/v1/majors/{identifier}", headers=headers["admin"]
        ).status_code
        == 204
    )
    assert (
        client.get(
            f"/api/v1/majors/{identifier}", headers=headers["student"]
        ).status_code
        == 404
    )
    assert (
        client.get(
            f"/api/v1/majors/{uuid.uuid4()}", headers=headers["admin"]
        ).status_code
        == 404
    )
