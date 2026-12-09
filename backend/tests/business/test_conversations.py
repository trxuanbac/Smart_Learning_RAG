"""Conversation ownership applies equally to administrators and other accounts."""

from tests.business.test_documents import upload


def test_document_conversation_and_owner_only_history(
    client, headers, rag_resources, pdf_bytes
) -> None:
    document = upload(client, headers, pdf_bytes).json()
    response = client.post(
        "/api/v1/conversations",
        headers=headers["student"],
        json={"title": "Ôn tập", "scope": "DOCUMENT", "document_id": document["id"]},
    )
    assert response.status_code == 201, response.text
    identifier = response.json()["id"]
    assert (
        client.get("/api/v1/conversations", headers=headers["student"]).json()[0]["id"]
        == identifier
    )
    assert (
        client.get(
            f"/api/v1/conversations/{identifier}", headers=headers["student"]
        ).json()["messages"]
        == []
    )
    for role in ("other", "admin"):
        assert (
            client.get(
                f"/api/v1/conversations/{identifier}", headers=headers[role]
            ).status_code
            == 403
        )
        assert (
            client.delete(
                f"/api/v1/conversations/{identifier}", headers=headers[role]
            ).status_code
            == 403
        )
        assert client.get("/api/v1/conversations", headers=headers[role]).json() == []
    assert (
        client.delete(
            f"/api/v1/conversations/{identifier}", headers=headers["student"]
        ).status_code
        == 204
    )


def test_scope_validation_and_private_ownership(
    client, headers, rag_resources, pdf_bytes, subject
) -> None:
    document = upload(client, headers, pdf_bytes).json()
    assert (
        client.post(
            "/api/v1/conversations",
            headers=headers["student"],
            json={"scope": "DOCUMENT"},
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/v1/conversations",
            headers=headers["student"],
            json={
                "scope": "SUBJECT",
                "subject_id": subject["id"],
                "document_id": document["id"],
            },
        ).status_code
        == 422
    )
    payload = {"scope": "PRIVATE_DOCUMENT", "document_id": document["id"]}
    assert (
        client.post(
            "/api/v1/conversations", headers=headers["admin"], json=payload
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/v1/conversations", headers=headers["student"], json=payload
        ).status_code
        == 201
    )
    assert (
        client.post(
            "/api/v1/conversations",
            headers=headers["student"],
            json={"scope": "SUBJECT", "subject_id": subject["id"]},
        ).status_code
        == 201
    )
