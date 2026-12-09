"""Authenticated native Word previews preserve originals and isolate cached pages."""

import json
from io import BytesIO
import os
from pathlib import Path
import random
import struct
import threading
import time
from uuid import UUID
from zipfile import ZIP_STORED, ZipFile
import zlib

import pytest

from app.core.exceptions import ServiceUnavailableError
from app.models.document import Document
from tests.business.test_direct_word_upload import WORD_MIME, make_word_bytes


def png_bytes(width: int, height: int, *, noise: bool = False) -> bytes:
    """Create a tiny, real RGB PNG without a renderer or external font dependency."""
    def chunk(kind: bytes, payload: bytes) -> bytes:
        return struct.pack(">I", len(payload)) + kind + payload + struct.pack(">I", zlib.crc32(kind + payload))

    if noise:
        pixels = random.Random(123).randbytes(width * height * 3)
        rows = b"".join(b"\x00" + pixels[row * width * 3:(row + 1) * width * 3] for row in range(height))
    else:
        rows = (b"\x00" + b"\x12\x34\x56" * width) * height
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b"")
    )


class FixtureRenderer:
    """Replace only the slow office process; cache, PNG checks and HTTP ACL stay real."""

    def __init__(self) -> None:
        self.calls = 0
        self.failure: Exception | None = None
        self.mode = "valid"

    def render(self, source_path: Path, output_dir: Path):
        from app.schemas.word_preview import WordPreviewPage

        self.calls += 1
        if self.failure is not None:
            raise self.failure
        output_dir.mkdir(parents=True, exist_ok=True)
        (output_dir / "page-0001.png").write_bytes(png_bytes(2, 3))
        (output_dir / "page-0002.png").write_bytes(png_bytes(3, 2))
        if self.mode == "pdf":
            (output_dir / "forbidden.pdf").write_bytes(b"%PDF-unwanted")
        if self.mode == "bad_png":
            (output_dir / "page-0001.png").write_bytes(b"not-an-image")
        pages = [
            WordPreviewPage(page_number=1, width=2, height=3, pixel_width=2, pixel_height=3),
            WordPreviewPage(page_number=2, width=3, height=2, pixel_width=3, pixel_height=2),
        ]
        if self.mode == "bad_dimensions":
            pages[0] = pages[0].model_copy(update={"pixel_width": 100})
        if self.mode == "bad_order":
            pages.reverse()
        if self.mode in {"budget", "oversize"}:
            size = 500 if self.mode == "budget" else 700
            (output_dir / "page-0001.png").write_bytes(png_bytes(size, size, noise=True))
            pages[0] = WordPreviewPage(
                page_number=1, width=size, height=size, pixel_width=size, pixel_height=size,
            )
        return pages


@pytest.fixture
def settings(settings, tmp_path):
    return settings.model_copy(update={
        # Do not start a worker or connect to a runtime database in isolated tests.
        "document_processing_enabled": False,
        "word_preview_directory": tmp_path / "word-previews",
    })


@pytest.fixture
def preview(client, settings):
    from app.api.v1.documents import get_word_preview_service
    from app.services.word_preview import WordPreviewService
    from app.api.rag_dependencies import get_embedding_provider, get_vector_store

    renderer = FixtureRenderer()
    service = WordPreviewService(settings, renderer=renderer)
    client.app.dependency_overrides[get_word_preview_service] = lambda: service

    def unexpected_rag():
        pytest.fail("Opening an original Word preview must not initialize RAG providers")

    client.app.dependency_overrides[get_embedding_provider] = unexpected_rag
    client.app.dependency_overrides[get_vector_store] = unexpected_rag
    return service, renderer


def upload(
    client, headers, owner: str = "student", name: str = "Bản gốc.docx", *, content: bytes | None = None,
):
    # Queue uploads only after app startup, keeping the real background worker off.
    client.app.state.settings = client.app.state.settings.model_copy(update={
        "document_processing_enabled": True,
    })
    response = client.post(
        "/api/v1/documents", headers=headers[owner], data={"visibility": "PRIVATE"},
        files={"file": (name, make_word_bytes() if content is None else content, WORD_MIME)},
    )
    assert response.status_code == 201, response.text
    return response.json()


def manifest(client, headers, document):
    response = client.get(
        f"/api/v1/documents/{document['id']}/preview", headers=headers["student"],
    )
    assert response.status_code == 200, response.text
    return response


def page_url(document, preview_id: str, page_number: int = 1) -> str:
    return f"/api/v1/documents/{document['id']}/preview/pages/{page_number}?preview_id={preview_id}"


def test_native_word_preview_requires_authentication(client) -> None:
    """A native preview must never expose the stored original without authentication."""
    response = client.get("/api/v1/documents/00000000-0000-0000-0000-000000000001/preview")
    assert response.status_code == 401


def test_native_pages_preserve_original_and_work_before_rag_is_ready(
    client, headers, db, settings, preview,
) -> None:
    document = upload(client, headers)
    stored = db.get(Document, UUID(document["id"]))
    original = Path(stored.file_path)
    before = original.read_bytes(), original.stat().st_mtime_ns

    response = manifest(client, headers, document)
    data = response.json()
    assert data["document_id"] == document["id"]
    assert data["document_name"] == "Bản gốc.docx"
    assert data["renderer"] == "LIBREOFFICE"
    assert data["original_layout_verified"] is False
    assert data["page_count"] == 2
    assert len(data["preview_id"]) == 64
    assert data["pages"] == [
        {"page_number": 1, "width": 2, "height": 3, "pixel_width": 2, "pixel_height": 3},
        {"page_number": 2, "width": 3, "height": 2, "pixel_width": 3, "pixel_height": 2},
    ]
    assert response.headers["cache-control"] == "no-store"
    image = client.get(page_url(document, data["preview_id"]), headers=headers["student"])
    assert image.status_code == 200, image.text
    assert image.content == png_bytes(2, 3)
    assert image.headers["content-type"] == "image/png"
    assert image.headers["x-content-type-options"] == "nosniff"
    assert image.headers["cache-control"] == "no-store"
    assert (original.read_bytes(), original.stat().st_mtime_ns) == before
    db.refresh(stored)
    assert stored.processing_status.value == "UPLOADED"
    assert stored.word_source_segments is None
    assert not list(settings.word_preview_directory.rglob("*.pdf"))
    assert not list(settings.upload_directory.rglob("*.pdf"))


def test_cached_private_pages_recheck_owner_admin_and_other_user_acl(
    client, headers, preview,
) -> None:
    document = upload(client, headers)
    data = manifest(client, headers, document).json()
    endpoint = f"/api/v1/documents/{document['id']}/preview"
    page = page_url(document, data["preview_id"])
    for url in (endpoint, page):
        assert client.get(url).status_code == 401
        assert client.get(url, headers=headers["other"]).status_code == 403
        assert client.get(url, headers=headers["admin"]).status_code == 200


def test_cache_uses_verified_original_without_rendering_it_repeatedly(
    client, headers, db, preview,
) -> None:
    document = upload(client, headers)
    first = manifest(client, headers, document).json()
    second = manifest(client, headers, document).json()
    assert first == second
    assert preview[1].calls == 1
    original = Path(db.get(Document, UUID(document["id"])).file_path)
    changed = bytearray(original.read_bytes())
    changed[10] ^= 1
    original.write_bytes(changed)
    for endpoint in (
        f"/api/v1/documents/{document['id']}/preview",
        page_url(document, first["preview_id"]),
    ):
        response = client.get(endpoint, headers=headers["student"])
        assert response.status_code == 409, response.text
        assert str(original) not in response.text
    assert preview[1].calls == 1


def test_cache_separates_documents_even_when_original_bytes_match(client, headers, preview) -> None:
    first = upload(client, headers)
    second = upload(client, headers, name="Bản sao.docx")
    a = manifest(client, headers, first).json()
    b = manifest(client, headers, second).json()
    assert a["preview_id"] != b["preview_id"]
    response = client.get(page_url(second, a["preview_id"]), headers=headers["student"])
    assert response.status_code == 409
    assert client.get(page_url(first, a["preview_id"]), headers=headers["student"]).status_code == 200
    assert client.get(page_url(second, b["preview_id"]), headers=headers["student"]).status_code == 200


@pytest.mark.parametrize("tamper", ["page", "symlink", "manifest"])
def test_corrupt_cached_artifacts_are_never_served(
    client, headers, settings, preview, tmp_path, tamper,
) -> None:
    document = upload(client, headers)
    data = manifest(client, headers, document).json()
    page = next(settings.word_preview_directory.rglob("page-0001.png"))
    if tamper == "page":
        page.write_bytes(png_bytes(2, 3) + b"changed")
    elif tamper == "symlink":
        outside = tmp_path / "outside.png"
        outside.write_bytes(png_bytes(2, 3))
        page.unlink()
        page.symlink_to(outside)
    else:
        record_path = next(settings.word_preview_directory.rglob("manifest.json"))
        record = json.loads(record_path.read_text())
        record["preview"]["page_count"] = 999
        record_path.write_text(json.dumps(record))
    response = client.get(page_url(document, data["preview_id"]), headers=headers["student"])
    assert response.status_code == 409, response.text
    assert str(settings.word_preview_directory) not in response.text


def test_reopening_after_cache_corruption_rebuilds_from_verified_original(
    client, headers, settings, preview,
) -> None:
    document = upload(client, headers)
    data = manifest(client, headers, document).json()
    page = next(settings.word_preview_directory.rglob("page-0001.png"))
    page.write_bytes(b"broken cached page")
    assert client.get(page_url(document, data["preview_id"]), headers=headers["student"]).status_code == 409
    refreshed = manifest(client, headers, document)
    assert refreshed.json()["preview_id"] == data["preview_id"]
    assert client.get(page_url(document, data["preview_id"]), headers=headers["student"]).content == png_bytes(2, 3)
    assert preview[1].calls == 2


@pytest.mark.parametrize("mode", ["pdf", "bad_png", "bad_dimensions", "bad_order"])
def test_rejects_unusable_renderer_outputs_and_cleans_partial_files(
    client, headers, settings, preview, mode,
) -> None:
    document = upload(client, headers)
    preview[1].mode = mode
    response = client.get(f"/api/v1/documents/{document['id']}/preview", headers=headers["student"])
    assert response.status_code == 400, response.text
    assert not list(settings.word_preview_directory.rglob("*.png"))
    assert not list(settings.word_preview_directory.rglob("*.pdf"))


def test_unavailable_engine_returns_503_and_leaves_no_partial_preview(
    client, headers, settings, preview,
) -> None:
    document = upload(client, headers)
    preview[1].failure = ServiceUnavailableError("Native Word rendering is unavailable")
    response = client.get(f"/api/v1/documents/{document['id']}/preview", headers=headers["student"])
    assert response.status_code == 503, response.text
    assert not list(settings.word_preview_directory.rglob("*.png"))
    assert not list(settings.word_preview_directory.rglob("manifest.json"))


@pytest.mark.parametrize("page_number,preview_id", [(0, "a" * 64), (1, "../outside"), (1, "a" * 65)])
def test_invalid_page_queries_cannot_become_filesystem_paths(
    client, headers, preview, page_number, preview_id,
) -> None:
    document = upload(client, headers)
    response = client.get(page_url(document, preview_id, page_number), headers=headers["student"])
    assert response.status_code == 422
    assert preview[1].calls == 0


def test_page_outside_manifest_is_not_found_and_stale_preview_is_conflict(
    client, headers, preview,
) -> None:
    document = upload(client, headers)
    data = manifest(client, headers, document).json()
    response = client.get(page_url(document, data["preview_id"], 3), headers=headers["student"])
    assert response.status_code == 404
    response = client.get(page_url(document, "a" * 64), headers=headers["student"])
    assert response.status_code == 409


def test_expired_cache_is_rebuilt_and_source_is_unchanged(
    client, headers, settings, preview,
) -> None:
    document = upload(client, headers)
    manifest(client, headers, document)
    record_path = next(settings.word_preview_directory.rglob("manifest.json"))
    record = json.loads(record_path.read_text())
    record["created_at"] = 0
    record_path.write_text(json.dumps(record))
    assert manifest(client, headers, document).json()["page_count"] == 2
    assert preview[1].calls == 2


def test_renderer_revision_invalidates_old_page_identifiers(
    client, headers, settings, preview,
) -> None:
    from app.api.v1.documents import get_word_preview_service
    from app.services.word_preview import WordPreviewService

    document = upload(client, headers)
    old = manifest(client, headers, document).json()
    revised = settings.model_copy(update={"word_preview_renderer_revision": "new-layout"})
    client.app.dependency_overrides[get_word_preview_service] = lambda: WordPreviewService(
        revised, renderer=preview[1],
    )
    assert client.get(page_url(document, old["preview_id"]), headers=headers["student"]).status_code == 409
    current = manifest(client, headers, document).json()
    assert current["preview_id"] != old["preview_id"]


def test_cache_files_are_private_and_manifest_does_not_expose_storage_paths(
    client, headers, settings, preview,
) -> None:
    document = upload(client, headers)
    response = manifest(client, headers, document)
    assert str(settings.word_preview_directory) not in response.text
    assert "source_sha256" not in response.text
    for path in settings.word_preview_directory.rglob("*"):
        assert path.stat().st_mode & 0o077 == 0
    assert settings.word_preview_directory.stat().st_mode & 0o077 == 0


def test_deleted_document_cannot_reuse_its_cached_page(client, headers, db, preview) -> None:
    document = upload(client, headers)
    data = manifest(client, headers, document).json()
    record = db.get(Document, UUID(document["id"]))
    db.delete(record)
    db.commit()
    assert client.get(page_url(document, data["preview_id"]), headers=headers["student"]).status_code == 404


def replace_preview_settings(client, settings, renderer, **updates):
    from app.api.v1.documents import get_word_preview_service
    from app.services.word_preview import WordPreviewService

    configured = settings.model_copy(update=updates)
    client.app.dependency_overrides[get_word_preview_service] = lambda: WordPreviewService(
        configured, renderer=renderer,
    )
    return configured


def test_crashed_renderer_staging_pages_are_expired_without_removing_live_stages(
    client, headers, settings, preview,
) -> None:
    root = settings.word_preview_directory
    root.mkdir()
    stale = root / ".stage-crashed"
    stale.mkdir()
    (stale / "page-0001.png").write_bytes(png_bytes(2, 3))
    old_time = time.time() - 1000
    os.utime(stale, (old_time, old_time))
    live = root / ".stage-live"
    live.mkdir()
    (live / "page-0001.png").write_bytes(png_bytes(2, 3))
    document = upload(client, headers)
    manifest(client, headers, document)
    assert not stale.exists()
    assert (live / "page-0001.png").read_bytes() == png_bytes(2, 3)


def test_cache_budget_evicts_old_pages_and_never_exceeds_configured_bytes(
    client, headers, settings, preview,
) -> None:
    replace_preview_settings(client, settings, preview[1], word_preview_cache_max_mb=1)
    preview[1].mode = "budget"
    first = upload(client, headers)
    a = manifest(client, headers, first).json()
    second = upload(client, headers, name="Thứ hai.docx")
    b = manifest(client, headers, second).json()
    assert client.get(page_url(first, a["preview_id"]), headers=headers["student"]).status_code == 409
    assert client.get(page_url(second, b["preview_id"]), headers=headers["student"]).status_code == 200
    assert sum(path.stat().st_size for path in settings.word_preview_directory.rglob("*") if path.is_file()) <= 1024 * 1024


@pytest.mark.parametrize("limit", ["pages", "bytes"])
def test_renderer_page_and_output_limits_discard_all_partial_pages(
    client, headers, settings, preview, limit,
) -> None:
    if limit == "pages":
        replace_preview_settings(client, settings, preview[1], word_preview_max_pages=1)
    else:
        replace_preview_settings(client, settings, preview[1], word_preview_max_output_mb=1)
        preview[1].mode = "oversize"
    document = upload(client, headers)
    response = client.get(f"/api/v1/documents/{document['id']}/preview", headers=headers["student"])
    assert response.status_code == 400, response.text
    assert not list(settings.word_preview_directory.rglob("*.png"))
    assert not list(settings.word_preview_directory.rglob("manifest.json"))


def test_disabled_native_preview_does_not_start_an_office_process(client, headers, settings, preview) -> None:
    replace_preview_settings(client, settings, preview[1], word_preview_enabled=False)
    document = upload(client, headers)
    response = client.get(f"/api/v1/documents/{document['id']}/preview", headers=headers["student"])
    assert response.status_code == 503
    assert preview[1].calls == 0


def test_original_larger_than_native_preview_limit_remains_downloadable_without_starting_office(
    client, headers, settings, preview,
) -> None:
    replace_preview_settings(client, settings, preview[1], word_preview_max_input_mb=1)
    content = BytesIO(make_word_bytes())
    with ZipFile(content, "a", ZIP_STORED) as archive:
        archive.writestr("word/media/large.bin", b"a" * (2 * 1024 * 1024))
    original = content.getvalue()
    document = upload(client, headers, content=original)
    response = client.get(f"/api/v1/documents/{document['id']}/preview", headers=headers["student"])
    assert response.status_code == 400
    assert preview[1].calls == 0
    download = client.get(f"/api/v1/documents/{document['id']}/file", headers=headers["student"])
    assert download.status_code == 200
    assert download.content == original


def test_native_render_slot_rejects_concurrent_work_without_partial_output(
    client, headers, settings, preview,
) -> None:
    from filelock import FileLock

    root = settings.word_preview_directory
    root.mkdir()
    document = upload(client, headers)
    with FileLock(root / ".render.lock", timeout=0):
        response = client.get(f"/api/v1/documents/{document['id']}/preview", headers=headers["student"])
    assert response.status_code == 503, response.text
    assert preview[1].calls == 0
    assert not list(root.rglob("*.png"))


def test_page_reads_wait_for_short_cache_updates_instead_of_returning_spurious_503(
    client, headers, settings, preview,
) -> None:
    from filelock import FileLock

    document = upload(client, headers)
    data = manifest(client, headers, document).json()
    lock = FileLock(settings.word_preview_directory / ".cache.lock", thread_local=False)
    lock.acquire()
    release = threading.Timer(0.15, lock.release)
    release.start()
    try:
        response = client.get(page_url(document, data["preview_id"]), headers=headers["student"])
    finally:
        release.join()
        lock.release()
    assert response.status_code == 200, response.text
    assert response.content == png_bytes(2, 3)


def test_preview_cache_root_cannot_follow_a_symlink_outside_storage(
    client, headers, settings, preview, tmp_path,
) -> None:
    outside = tmp_path / "unrelated"
    outside.mkdir()
    settings.word_preview_directory.symlink_to(outside, target_is_directory=True)
    document = upload(client, headers)
    response = client.get(f"/api/v1/documents/{document['id']}/preview", headers=headers["student"])
    assert response.status_code == 503
    assert list(outside.iterdir()) == []
    assert preview[1].calls == 0
