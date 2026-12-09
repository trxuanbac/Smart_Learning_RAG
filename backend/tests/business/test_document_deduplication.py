"""Repeated original uploads reuse only the same owner's matching sharing scope."""

import hashlib
from io import BytesIO
from pathlib import Path
from uuid import UUID
from zipfile import ZIP_DEFLATED, ZipFile

import pytest
from sqlalchemy import func, select

from app.models import Document
from app.services.usage_service import UsageService


@pytest.fixture
def queued_client(client):
    client.app.state.settings = client.app.state.settings.model_copy(
        update={"document_processing_enabled": True}
    )
    return client


def send(client, headers, content, *, name="original.pdf", role="student",
         visibility="PRIVATE", subject_id=None, mime="application/pdf"):
    data = {"visibility": visibility}
    if subject_id is not None:
        data["subject_id"] = subject_id
    return client.post(
        "/api/v1/documents", headers=headers[role], data=data,
        files={"file": (name, content, mime)},
    )


def test_identical_same_name_upload_reuses_original_without_queueing_again(
    queued_client, headers, pdf_bytes, db, settings,
):
    first = send(queued_client, headers, pdf_bytes)
    assert first.status_code == 201
    assert first.json()["reused"] is False
    repeated = send(queued_client, headers, pdf_bytes)
    assert repeated.status_code == 200
    assert repeated.json()["reused"] is True
    assert repeated.json()["id"] == first.json()["id"]
    assert repeated.json()["file_name"] == "original.pdf"
    assert repeated.json()["processing_attempts"] == 0
    assert db.scalar(select(func.count(Document.id))) == 1
    assert len(list(settings.upload_directory.glob("*.pdf"))) == 1
    row = db.get(Document, UUID(first.json()["id"]))
    assert row.content_sha256 == hashlib.sha256(pdf_bytes).hexdigest()
    metadata = queued_client.get(
        f"/api/v1/documents/{row.id}", headers=headers["student"]
    ).json()
    assert "reused" not in metadata and "content_sha256" not in metadata


@pytest.mark.parametrize("suffix", [".pdf", ".docx"])
def test_identical_bytes_with_a_different_name_preserve_both_uploaded_originals(
    queued_client, headers, pdf_bytes, db, settings, suffix,
):
    from tests.business.test_direct_word_upload import WORD_MIME, make_word_bytes

    content = make_word_bytes() if suffix == ".docx" else pdf_bytes
    mime = WORD_MIME if suffix == ".docx" else "application/pdf"
    first = send(queued_client, headers, content, name=f"Bản gốc{suffix}", mime=mime)
    renamed = send(queued_client, headers, content, name=f"Giáo trình mới{suffix}", mime=mime)

    assert first.status_code == 201, first.text
    assert renamed.status_code == 201, renamed.text
    assert renamed.json()["reused"] is False
    assert first.json()["id"] != renamed.json()["id"]
    assert first.json()["file_name"] == f"Bản gốc{suffix}"
    assert renamed.json()["file_name"] == f"Giáo trình mới{suffix}"
    assert db.scalar(select(func.count(Document.id))) == 2
    assert len(list(settings.upload_directory.glob(f"*{suffix}"))) == 2
    for response in (first, renamed):
        row = db.get(Document, UUID(response.json()["id"]))
        assert Path(row.file_path).read_bytes() == content
        downloaded = queued_client.get(
            f"/api/v1/documents/{row.id}/file", headers=headers["student"],
        )
        assert downloaded.status_code == 200 and downloaded.content == content
    repeated = send(queued_client, headers, content, name=f"Giáo trình mới{suffix}", mime=mime)
    assert repeated.status_code == 200
    assert repeated.json()["id"] == renamed.json()["id"]
    assert repeated.json()["file_name"] == f"Giáo trình mới{suffix}"


def test_different_upload_name_consumes_a_new_document_slot(
    queued_client, headers, pdf_bytes, db,
):
    assert send(queued_client, headers, pdf_bytes).status_code == 201
    queued_client.app.state.settings = queued_client.app.state.settings.model_copy(
        update={"usage_limits_enabled": True, "usage_max_documents": 1}
    )

    renamed = send(queued_client, headers, pdf_bytes, name="renamed.pdf")

    assert renamed.status_code == 429, renamed.text
    assert db.scalar(select(func.count(Document.id))) == 1
    assert send(queued_client, headers, pdf_bytes).status_code == 200


def test_normalized_basename_retries_keep_the_exact_original_display_name(
    queued_client, headers, pdf_bytes, db,
):
    first = send(queued_client, headers, pdf_bytes, name="C:\\fakepath\\Bản gốc.pdf")
    assert first.status_code == 201, first.text
    assert first.json()["file_name"] == "Bản gốc.pdf"
    repeated = send(queued_client, headers, pdf_bytes, name="/different/folder/Bản gốc.pdf")
    assert repeated.status_code == 200
    assert repeated.json()["id"] == first.json()["id"]
    assert repeated.json()["file_name"] == "Bản gốc.pdf"
    assert db.scalar(select(func.count(Document.id))) == 1


def test_duplicate_upload_succeeds_at_quota_but_distinct_bytes_are_rejected(
    queued_client, headers, pdf_bytes, db,
):
    first = send(queued_client, headers, pdf_bytes)
    queued_client.app.state.settings = queued_client.app.state.settings.model_copy(
        update={"usage_limits_enabled": True, "usage_max_documents": 1,
                "usage_max_storage_mb": 1}
    )
    repeated = send(queued_client, headers, pdf_bytes)
    assert repeated.status_code == 200
    assert repeated.json()["id"] == first.json()["id"]
    distinct = send(queued_client, headers, pdf_bytes + b"\nchanged")
    assert distinct.status_code == 429
    assert db.scalar(select(func.count(Document.id))) == 1


def test_existing_upload_is_reused_even_when_storage_limit_is_fully_used(
    queued_client, headers, pdf_bytes, db,
):
    large = pdf_bytes + b"\n" + b"x" * (1024 * 1024)
    first = send(queued_client, headers, large)
    assert first.status_code == 201
    queued_client.app.state.settings = queued_client.app.state.settings.model_copy(
        update={"usage_limits_enabled": True, "usage_max_storage_mb": 1}
    )
    assert send(queued_client, headers, large).status_code == 200
    assert db.scalar(select(func.count(Document.id))) == 1


def test_same_bytes_from_another_uploader_create_an_independent_private_document(
    queued_client, headers, pdf_bytes, db,
):
    first = send(queued_client, headers, pdf_bytes)
    other = send(queued_client, headers, pdf_bytes, role="other")
    assert other.status_code == 201 and other.json()["reused"] is False
    assert other.json()["id"] != first.json()["id"]
    assert db.scalar(select(func.count(Document.id))) == 2


def test_native_word_duplicate_preserves_the_original_bytes_and_extension(
    queued_client, headers, db, settings,
):
    buffer = BytesIO()
    with ZipFile(buffer, "w", ZIP_DEFLATED) as archive:
        archive.writestr("[Content_Types].xml", '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')
        archive.writestr("word/document.xml", '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Tài liệu tiếng Việt. English learning materials.</w:t></w:r></w:p></w:body></w:document>')
    content = buffer.getvalue()
    mime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    first = send(queued_client, headers, content, name="Original.docx", mime=mime)
    assert first.status_code == 201
    repeat = send(queued_client, headers, content, name="Original.docx", mime=mime)
    assert repeat.status_code == 200 and repeat.json()["id"] == first.json()["id"]
    row = db.get(Document, UUID(first.json()["id"]))
    assert row.file_name == "Original.docx"
    assert Path(row.file_path).suffix == ".docx"
    assert Path(row.file_path).read_bytes() == content
    assert list(settings.upload_directory.glob("*.pdf")) == []


def test_same_owner_bytes_in_distinct_visibility_or_subject_remain_distinct(
    queued_client, headers, pdf_bytes, subject, db,
):
    second_subject = queued_client.post(
        "/api/v1/subjects", headers=headers["admin"],
        json={"major_id": subject["major_id"], "code": "NET", "name": "Networks"},
    ).json()
    variants = [
        {}, {"visibility": "PUBLIC"},
        {"visibility": "SUBJECT", "subject_id": subject["id"]},
        {"visibility": "SUBJECT", "subject_id": second_subject["id"]},
    ]
    identifiers = set()
    for variant in variants:
        first = send(queued_client, headers, pdf_bytes, role="admin", **variant)
        assert first.status_code == 201
        identifiers.add(first.json()["id"])
        repeat = send(queued_client, headers, pdf_bytes, role="admin", **variant)
        assert repeat.status_code == 200 and repeat.json()["id"] == first.json()["id"]
    assert len(identifiers) == 4
    assert db.scalar(select(func.count(Document.id))) == 4


def test_legacy_original_is_lazily_hashed_without_reindexing_or_rewriting_file(
    queued_client, headers, pdf_bytes, db,
):
    first = send(queued_client, headers, pdf_bytes)
    row = db.get(Document, UUID(first.json()["id"]))
    row.content_sha256 = None
    row.processing_status = "READY"
    row.processing_stage = "READY"
    row.processing_attempts = 3
    db.commit()
    original = Path(row.file_path)
    before = original.read_bytes(), original.stat().st_mtime_ns
    repeated = send(queued_client, headers, pdf_bytes)
    assert repeated.status_code == 200 and repeated.json()["id"] == str(row.id)
    assert repeated.json()["processing_status"] == "READY"
    assert repeated.json()["processing_attempts"] == 3
    assert row.content_sha256 == hashlib.sha256(pdf_bytes).hexdigest()
    assert (original.read_bytes(), original.stat().st_mtime_ns) == before


@pytest.mark.parametrize("change", ["missing", "tampered", "outside_storage"])
def test_stale_file_cannot_be_reused(queued_client, headers, pdf_bytes, db, tmp_path, change):
    first = send(queued_client, headers, pdf_bytes)
    row = db.get(Document, UUID(first.json()["id"]))
    path = Path(row.file_path)
    if change == "missing":
        path.unlink()
    elif change == "tampered":
        path.write_bytes(pdf_bytes[:-1] + bytes([pdf_bytes[-1] ^ 1]))
    else:
        outside = tmp_path / "external.pdf"
        outside.write_bytes(pdf_bytes)
        row.file_path = str(outside)
        db.commit()
    repeated = send(queued_client, headers, pdf_bytes)
    assert repeated.status_code == 201 and repeated.json()["reused"] is False
    assert repeated.json()["id"] != first.json()["id"]


def test_failed_duplicate_is_reused_with_its_failure_and_no_implicit_retry(
    queued_client, headers, pdf_bytes, db,
):
    first = send(queued_client, headers, pdf_bytes)
    row = db.get(Document, UUID(first.json()["id"]))
    row.processing_status = "FAILED"
    row.processing_stage = "FAILED"
    row.processing_error = "A safe failure explanation"
    row.processing_attempts = 2
    db.commit()
    repeated = send(queued_client, headers, pdf_bytes)
    assert repeated.status_code == 200 and repeated.json()["reused"] is True
    assert repeated.json()["processing_status"] == "FAILED"
    assert repeated.json()["processing_attempts"] == 2
    assert repeated.json()["processing_error"] == "A safe failure explanation"


def test_wrong_format_or_mime_is_validated_before_digest_reuse(
    queued_client, headers, pdf_bytes,
):
    assert send(queued_client, headers, pdf_bytes).status_code == 201
    assert send(queued_client, headers, pdf_bytes, name="invalid.docx",
                mime="application/vnd.openxmlformats-officedocument.wordprocessingml.document").status_code == 400
    assert send(queued_client, headers, pdf_bytes, mime="text/plain").status_code == 400


def test_upload_lock_guards_duplicate_check_when_usage_limits_are_disabled(
    queued_client, headers, pdf_bytes, accounts,
):
    settings = queued_client.app.state.settings.model_copy(update={"usage_limits_enabled": False})
    queued_client.app.state.settings = settings
    with UsageService(settings).upload_slot(accounts["student"].id):
        blocked = send(queued_client, headers, pdf_bytes)
    assert blocked.status_code == 429
    assert send(queued_client, headers, pdf_bytes).status_code == 201


def test_reused_flag_resets_on_each_service_upload_including_invalid_requests(
    db, settings, accounts, pdf_bytes,
):
    from app.core.exceptions import DomainError
    from app.repositories.document_chunk_repository import DocumentChunkRepository
    from app.repositories.document_repository import DocumentRepository
    from app.repositories.subject_repository import SubjectRepository
    from app.services.document_service import DocumentService

    service = DocumentService(
        DocumentRepository(db), DocumentChunkRepository(db), SubjectRepository(db),
        settings.model_copy(update={"document_processing_enabled": True}), None, None,
    )
    args = ("original.pdf", "application/pdf", "PRIVATE", None, accounts["student"])
    first = service.upload(BytesIO(pdf_bytes), *args)
    assert service.last_upload_reused is False
    assert service.upload(BytesIO(pdf_bytes), *args).id == first.id
    assert service.last_upload_reused is True
    assert service.upload(BytesIO(pdf_bytes + b"\nnew"), *args).id != first.id
    assert service.last_upload_reused is False
    assert service.upload(BytesIO(pdf_bytes), *args).id == first.id
    assert service.last_upload_reused is True
    with pytest.raises(DomainError):
        service.upload(BytesIO(b"invalid"), *args)
    assert service.last_upload_reused is False


def test_concurrent_original_upload_cannot_create_two_records_and_can_be_retried_safely(
    tmp_path, settings, pdf_bytes,
):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Event

    from sqlalchemy import create_engine
    from sqlalchemy.orm import Session

    from app.core.exceptions import UsageLimitError
    from app.db.base import Base
    from app.models import User
    from app.repositories.document_chunk_repository import DocumentChunkRepository
    from app.repositories.document_repository import DocumentRepository
    from app.repositories.subject_repository import SubjectRepository
    from app.services.document_service import DocumentService

    engine = create_engine(f"sqlite:///{tmp_path / 'duplicate-concurrency.sqlite'}")
    Base.metadata.create_all(engine)
    settings = settings.model_copy(update={"document_processing_enabled": True,
                                           "usage_limits_enabled": False})
    with Session(engine, expire_on_commit=False) as session:
        user = User(full_name="Concurrent upload fixture", email="concurrent@example.com",
                    role="STUDENT", password_hash="unused")
        session.add(user)
        session.commit()
        user_id = user.id

    entered, release = Event(), Event()
    notifications = []

    class SlowStream(BytesIO):
        def read(self, size=-1):
            entered.set()
            assert release.wait(5), "Upload test did not release the fixture stream"
            return super().read(size)

    def upload_once(stream):
        with Session(engine, expire_on_commit=False) as session:
            service = DocumentService(
                DocumentRepository(session), DocumentChunkRepository(session),
                SubjectRepository(session), settings, None, None,
                notify_processing=lambda: notifications.append("accepted"),
            )
            user = session.get(User, user_id)
            document = service.upload(stream, "Original.pdf", "application/pdf", "PRIVATE", None, user)
            return document.id, service.last_upload_reused

    try:
        with ThreadPoolExecutor(max_workers=1) as pool:
            pending = pool.submit(upload_once, SlowStream(pdf_bytes))
            try:
                assert entered.wait(5)
                with pytest.raises(UsageLimitError):
                    upload_once(BytesIO(pdf_bytes))
            finally:
                release.set()
            first_id, reused = pending.result(timeout=5)
        assert reused is False
        assert upload_once(BytesIO(pdf_bytes)) == (first_id, True)
        with Session(engine) as session:
            assert session.scalar(select(func.count(Document.id))) == 1
        assert notifications == ["accepted"]
    finally:
        engine.dispose()

