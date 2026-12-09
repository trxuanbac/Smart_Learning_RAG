"""Human label reviews must be explicit and bound to the exact dataset and PDFs."""

import hashlib
import json
from uuid import uuid4

import pytest

from app.core.enums import DocumentProcessingStatus, DocumentVisibility
from app.core.exceptions import ConflictError, DomainError
from app.models import Document
from app.repositories.research_repository import ResearchRepository
from app.schemas.research_reviews import ResearchReviewUpdate
from app.services.research_datasets import ResearchDatasetService, csv_bytes
from app.services.research_reviews import ResearchReviewService


@pytest.fixture
def review_setup(db, settings, accounts, pdf_bytes, tmp_path):
    path = settings.upload_directory / "review.pdf"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(pdf_bytes)
    document = Document(
        id=uuid4(),
        uploader_id=accounts["student"].id,
        file_name="Nguồn học tập.pdf",
        stored_file_name="review.pdf",
        file_path=str(path),
        mime_type="application/pdf",
        file_size=len(pdf_bytes),
        visibility=DocumentVisibility.PRIVATE,
        processing_status=DocumentProcessingStatus.READY,
    )
    db.add(document)
    db.commit()
    repository = ResearchRepository(tmp_path / "private-research")
    datasets = ResearchDatasetService(settings, repository)
    dataset = datasets.create(db, "Chưa được người dùng duyệt", [str(document.id)])
    rows = [
        {
            "question_id": f"Q{i}",
            "question": f"Câu hỏi {i}?",
            "reference_answer": "Đáp án cần người dùng đối chiếu.",
            "expected_document_id": str(document.id),
            "expected_document_name": document.file_name,
            "expected_page_number": 1,
            "question_type": "FACTUAL",
            "notes": "ASSISTANT_DERIVED_NOT_APPROVED",
        }
        for i in (1, 2)
    ]
    dataset = datasets.update(db, dataset["id"], rows, dataset["revision"])
    return ResearchReviewService(datasets), datasets, dataset, document, path


def command(review, question_id="Q1", **updates):
    return ResearchReviewUpdate(
        **{
            "expected_dataset_revision": review["dataset_revision"],
            "dataset_sha256": review["dataset_sha256"],
            "source_fingerprint": review["source_fingerprint"],
            "expected_review_revision": review["revision"],
            "question_id": question_id,
            "decision": "ACCEPTED",
            "verified_against_sources": True,
            "notes": "Đã đối chiếu.",
            **updates,
        }
    )


def test_get_is_read_only_and_assistant_notes_never_approve(review_setup, db):
    service, datasets, dataset, document, _ = review_setup
    before = datasets.repository.get_dataset(dataset["id"])
    review = service.get(db, dataset["id"])
    assert review["status"] == "UNREVIEWED"
    assert review["accepted_questions"] == 0
    assert all(
        row["decision"] is None and row["reviewer_id"] is None for row in review["questions"]
    )
    assert review["dataset_sha256"] == hashlib.sha256(csv_bytes(dataset["questions"])).hexdigest()
    assert review["sources"][0]["document_id"] == str(document.id)
    assert datasets.repository.get_dataset(dataset["id"]) == before
    assert not list(datasets.repository.dataset_path(dataset["id"]).glob("reviews/*"))


def test_all_questions_require_explicit_review_and_preserve_csv(review_setup, db, accounts):
    service, datasets, dataset, _, _ = review_setup
    original = csv_bytes(dataset["questions"])
    first = service.update(
        db, dataset["id"], accounts["admin"], command(service.get(db, dataset["id"]))
    )
    assert first["status"] == "IN_REVIEW"
    assert first["questions"][0]["reviewer_id"] == str(accounts["admin"].id)
    assert first["questions"][0]["reviewer_name"] == "admin"
    assert first["questions"][0]["reviewed_at"].endswith("+00:00")
    second = service.update(db, dataset["id"], accounts["admin"], command(first, "Q2"))
    assert second["status"] == "APPROVED"
    assert second["accepted_questions"] == 2
    assert csv_bytes(datasets.repository.get_dataset(dataset["id"])["questions"]) == original
    files = list(datasets.repository.dataset_path(dataset["id"]).glob("reviews/*.json"))
    assert len(files) == 1
    private = json.loads(files[0].read_text())
    assert len(private["events"]) == 2
    assert files[0].stat().st_mode & 0o777 == 0o600


@pytest.mark.parametrize(
    "field,value",
    [
        ("dataset_sha256", "0" * 64),
        ("source_fingerprint", "1" * 64),
        ("expected_dataset_revision", 99),
    ],
)
def test_stale_dataset_source_and_hash_are_conflicts(review_setup, db, accounts, field, value):
    service, _, dataset, _, _ = review_setup
    review = service.get(db, dataset["id"])
    with pytest.raises(ConflictError):
        service.update(db, dataset["id"], accounts["admin"], command(review, **{field: value}))


def test_concurrent_review_revision_is_rejected(review_setup, db, accounts):
    service, _, dataset, _, _ = review_setup
    review = service.get(db, dataset["id"])
    service.update(db, dataset["id"], accounts["admin"], command(review))
    with pytest.raises(ConflictError):
        service.update(db, dataset["id"], accounts["admin"], command(review, "Q2"))


def test_dataset_edit_starts_separate_unreviewed_revision(review_setup, db, accounts):
    service, datasets, dataset, _, _ = review_setup
    review = service.update(
        db, dataset["id"], accounts["admin"], command(service.get(db, dataset["id"]))
    )
    rows = dataset["questions"]
    rows[0]["reference_answer"] = "Đáp án đã sửa."
    datasets.update(db, dataset["id"], rows, dataset["revision"])
    current = service.get(db, dataset["id"])
    assert current["status"] == "UNREVIEWED"
    assert current["dataset_sha256"] != review["dataset_sha256"]
    assert current["revision"] == 0
    assert len(list(datasets.repository.dataset_path(dataset["id"]).glob("reviews/*.json"))) == 1


def test_review_uses_domain_normalized_question_ids_without_editing_csv(review_setup, db, accounts):
    service, datasets, dataset, _, _ = review_setup
    rows = dataset["questions"]
    rows[0]["question_id"] = "  Q1  "
    saved = datasets.update(db, dataset["id"], rows, dataset["revision"])
    assert saved["validation"]["valid"] is True
    original = csv_bytes(saved["questions"])
    current = service.get(db, dataset["id"])
    result = service.update(db, dataset["id"], accounts["admin"], command(current, "Q1"))
    assert result["questions"][0]["question_id"] == "Q1"
    assert csv_bytes(datasets.repository.get_dataset(dataset["id"])["questions"]) == original


def test_pdf_byte_change_invalidates_review_even_with_same_csv(review_setup, db, accounts):
    service, _, dataset, _, path = review_setup
    review = service.update(
        db, dataset["id"], accounts["admin"], command(service.get(db, dataset["id"]))
    )
    path.write_bytes(path.read_bytes() + b"\n% Changed source bytes\n")
    current = service.get(db, dataset["id"])
    assert current["dataset_sha256"] == review["dataset_sha256"]
    assert current["source_fingerprint"] != review["source_fingerprint"]
    assert current["status"] == "UNREVIEWED"
    with pytest.raises(ConflictError):
        service.update(db, dataset["id"], accounts["admin"], command(review))


def test_missing_source_blocks_approval_without_rewriting_review(review_setup, db, accounts):
    service, _, dataset, _, path = review_setup
    review = service.get(db, dataset["id"])
    path.unlink()
    current = service.get(db, dataset["id"])
    assert current["status"] == "BLOCKED"
    assert current["validation_errors"]
    with pytest.raises((ConflictError, DomainError)):
        service.update(db, dataset["id"], accounts["admin"], command(review))


def test_unknown_question_and_non_admin_cannot_write(review_setup, db, accounts):
    service, _, dataset, _, _ = review_setup
    review = service.get(db, dataset["id"])
    with pytest.raises(DomainError):
        service.update(db, dataset["id"], accounts["admin"], command(review, "UNKNOWN"))
    with pytest.raises(DomainError):
        service.update(db, dataset["id"], accounts["student"], command(review))


def test_out_of_scope_acceptance_requires_written_rationale(review_setup, db, accounts):
    service, datasets, dataset, _, _ = review_setup
    rows = dataset["questions"]
    rows[0].update(
        question_type="OUT_OF_SCOPE",
        expected_document_id=None,
        expected_document_name=None,
        expected_page_number=None,
    )
    datasets.update(db, dataset["id"], rows, dataset["revision"])
    current = service.get(db, dataset["id"])
    with pytest.raises(DomainError, match="ngoài phạm vi"):
        service.update(db, dataset["id"], accounts["admin"], command(current, notes=""))
    result = service.update(
        db,
        dataset["id"],
        accounts["admin"],
        command(current, notes="Đã đọc các nguồn, không có thông tin trả lời."),
    )
    assert result["accepted_questions"] == 1


@pytest.mark.parametrize("method", ["GET", "PUT"])
@pytest.mark.parametrize("role,status", [(None, 401), ("student", 403), ("lecturer", 403)])
def test_review_http_boundary_requires_admin(client, headers, method, role, status):
    response = client.request(
        method, f"/api/v1/research/datasets/{uuid4()}/review", headers=headers[role] if role else {}
    )
    assert response.status_code == status


def test_review_http_uses_authenticated_actor_and_no_store(client, review_setup, headers, accounts):
    _, _, dataset, _, _ = review_setup
    from app.api.v1.research_reviews import get_review_service

    client.app.dependency_overrides[get_review_service] = lambda: review_setup[0]
    url = f"/api/v1/research/datasets/{dataset['id']}/review"
    response = client.get(url, headers=headers["admin"])
    assert response.status_code == 200, response.text
    assert response.headers["cache-control"] == "no-store"
    response = client.put(url, headers=headers["admin"], json=command(response.json()).model_dump())
    assert response.status_code == 200, response.text
    assert response.json()["questions"][0]["reviewer_id"] == str(accounts["admin"].id)
    assert response.headers["cache-control"] == "no-store"


@pytest.mark.parametrize(
    "updates",
    [
        {"verified_against_sources": False},
        {"reviewer_id": "spoof"},
        {"reviewed_at": "yesterday"},
        {"decision": "NEEDS_REVISION", "notes": " "},
    ],
)
def test_review_command_requires_explicit_attestation_and_server_identity(updates):
    from pydantic import ValidationError

    review = {
        "dataset_revision": 1,
        "dataset_sha256": "a" * 64,
        "source_fingerprint": "b" * 64,
        "revision": 0,
    }
    with pytest.raises(ValidationError):
        command(review, **updates)
