"""Own profile photos: checked by their bytes, private to the account, removable."""

from app.services.avatar import AVATAR_MAX_BYTES, sniff_image

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
JPEG = b"\xff\xd8\xff\xe0" + b"\x00" * 64
WEBP = b"RIFF\x24\x00\x00\x00WEBPVP8 " + b"\x00" * 64


def upload(client, headers, data, name="a.png", content_type="image/png"):
    return client.put(
        "/api/v1/auth/me/avatar",
        headers=headers,
        files={"file": (name, data, content_type)},
    )


def test_sniff_accepts_real_images_only():
    assert sniff_image(PNG) == "image/png"
    assert sniff_image(JPEG) == "image/jpeg"
    assert sniff_image(WEBP) == "image/webp"
    assert sniff_image(b"XXXX\x00\x00\x00\x00WEBP") is None
    assert sniff_image(b"<svg xmlns='http://www.w3.org/2000/svg'/>") is None
    assert sniff_image(b"") is None


def test_upload_read_and_remove_own_avatar(client, headers):
    student = headers["student"]
    me = client.get("/api/v1/auth/me", headers=student).json()
    assert me["avatar_updated_at"] is None
    assert client.get("/api/v1/auth/me/avatar", headers=student).status_code == 404

    saved = upload(client, student, PNG)
    assert saved.status_code == 200
    assert saved.json()["avatar_updated_at"] is not None
    assert "avatar_image" not in saved.json()

    photo = client.get("/api/v1/auth/me/avatar", headers=student)
    assert photo.status_code == 200
    assert photo.content == PNG
    assert photo.headers["content-type"] == "image/png"
    assert photo.headers["x-content-type-options"] == "nosniff"
    assert "no-store" in photo.headers["cache-control"]

    # Another account never sees it.
    assert client.get("/api/v1/auth/me/avatar", headers=headers["lecturer"]).status_code == 404

    removed = client.delete("/api/v1/auth/me/avatar", headers=student)
    assert removed.status_code == 200
    assert removed.json()["avatar_updated_at"] is None
    assert client.get("/api/v1/auth/me/avatar", headers=student).status_code == 404


def test_type_comes_from_bytes_not_the_claimed_type(client, headers):
    student = headers["student"]
    saved = upload(client, student, JPEG, name="photo.png", content_type="image/png")
    assert saved.status_code == 200
    photo = client.get("/api/v1/auth/me/avatar", headers=student)
    assert photo.headers["content-type"] == "image/jpeg"

    disguised = upload(
        client, student, b"<html><script>alert(1)</script></html>", content_type="image/png"
    )
    assert disguised.status_code >= 400
    assert "JPEG, PNG" in disguised.json()["detail"]


def test_oversized_and_empty_uploads_are_refused(client, headers):
    student = headers["student"]
    too_big = PNG + b"\x00" * AVATAR_MAX_BYTES
    assert upload(client, student, too_big).status_code >= 400
    assert upload(client, student, b"").status_code >= 400
    assert client.get("/api/v1/auth/me/avatar", headers=student).status_code == 404


def test_avatar_requires_sign_in(client):
    assert client.get("/api/v1/auth/me/avatar").status_code == 401
    assert client.put(
        "/api/v1/auth/me/avatar", files={"file": ("a.png", PNG, "image/png")}
    ).status_code == 401
    assert client.delete("/api/v1/auth/me/avatar").status_code == 401
