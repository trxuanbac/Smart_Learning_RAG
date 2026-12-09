"""Subject CRUD enforces major existence and composite code uniqueness."""

import uuid


def test_subject_crud_and_filters(client, headers) -> None:
    auth = headers["admin"]
    major = client.post(
        "/api/v1/majors", headers=auth, json={"code": "IT", "name": "CNTT"}
    ).json()
    other = client.post(
        "/api/v1/majors", headers=auth, json={"code": "EE", "name": "Điện"}
    ).json()
    payload = {"major_id": major["id"], "code": "AI", "name": "Trí tuệ nhân tạo"}
    assert (
        client.post(
            "/api/v1/subjects", headers=headers["lecturer"], json=payload
        ).status_code
        == 403
    )
    response = client.post("/api/v1/subjects", headers=auth, json=payload)
    assert response.status_code == 201, response.text
    identifier = response.json()["id"]
    assert (
        client.post("/api/v1/subjects", headers=auth, json=payload).status_code == 409
    )
    assert (
        client.post(
            "/api/v1/subjects", headers=auth, json={**payload, "major_id": other["id"]}
        ).status_code
        == 201
    )
    assert (
        len(
            client.get(
                "/api/v1/subjects",
                headers=headers["student"],
                params={"major_id": major["id"]},
            ).json()
        )
        == 1
    )
    assert (
        client.get(
            f"/api/v1/subjects/{identifier}", headers=headers["student"]
        ).status_code
        == 200
    )
    assert (
        client.put(
            f"/api/v1/subjects/{identifier}",
            headers=auth,
            json={**payload, "name": "AI nâng cao"},
        ).status_code
        == 200
    )
    assert (
        client.post(
            "/api/v1/subjects",
            headers=auth,
            json={**payload, "major_id": str(uuid.uuid4())},
        ).status_code
        == 404
    )
    assert (
        client.delete(f"/api/v1/majors/{major['id']}", headers=auth).status_code == 409
    )
    assert (
        client.delete(f"/api/v1/subjects/{identifier}", headers=auth).status_code == 204
    )
