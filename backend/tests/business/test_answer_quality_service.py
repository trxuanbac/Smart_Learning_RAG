"""Isolated frozen-run quality review, integrity and actor tests; no provider calls."""

from datetime import datetime
import json
from uuid import uuid4

import pytest
from pydantic import ValidationError

from app.core.enums import UserRole
from app.core.exceptions import (
    ConflictError,
    DomainError,
    ForbiddenError,
    LLMError,
    ServiceUnavailableError,
)
from app.evaluation.research_io import sha256_file, write_csv
from app.models.user import User
from app.schemas.answer_quality import QualityJudgeCommand, QualityReviewUpdate
from app.services.answer_quality_service import AnswerQualityService
from app.services.research_datasets import csv_bytes
from app.services.research_service import ResearchService


@pytest.fixture
def frozen_quality(settings, accounts, tmp_path):
    owners = []

    def build(kind="GENERATION", *, enabled=False, judge_factory=None):
        configuration = settings.model_copy(
            update={
                "research_storage_path": tmp_path / str(uuid4()),
                "quality_judge_enabled": enabled,
            }
        )
        research = ResearchService(configuration)
        owners.append(research)
        identifier, document_id = str(uuid4()), str(uuid4())
        directory = research.repository.run_path(identifier)
        directory.mkdir(parents=True)
        questions, rows = [], []
        for number in (1, 2):
            question = {
                "question_id": f"Q{number}",
                "question": f"Câu hỏi kiểm thử {number}?",
                "reference_answer": "Đáp án tham chiếu do người chấm đối chiếu.",
                "expected_document_id": document_id if kind == "GENERATION" else None,
                "expected_document_name": "Nguồn.pdf" if kind == "GENERATION" else None,
                "expected_page_number": 1 if kind == "GENERATION" else None,
                "question_type": "FACTUAL" if kind == "GENERATION" else "OUT_OF_SCOPE",
                "notes": "Synthetic isolated quality test",
            }
            questions.append(question)
            source = {
                "chunk_id": f"chunk-{number}",
                "document_id": document_id,
                "document_name": "Nguồn.pdf",
                "page_number": 1,
                "chunk_index": number - 1,
                "text": "Dữ liệu phục vụ học tập.",
                "score": 0.8,
                "rank": 1,
            }
            rows.append(
                {
                    "question_id": question["question_id"],
                    "question": question["question"],
                    "reference_answer": question["reference_answer"],
                    "question_type": question["question_type"],
                    "system_answer": f"Dữ liệu phục vụ học tập. [Nguồn](source:chunk-{number})",
                    "sources": json.dumps([source], ensure_ascii=False),
                }
            )
        (directory / "questions.csv").write_bytes(csv_bytes(questions))
        filename = "generation_results.csv" if kind == "GENERATION" else "out_of_scope_results.csv"
        write_csv(directory / "results" / filename, rows, list(rows[0]))
        run = {
            "id": identifier,
            "kind": kind,
            "status": "COMPLETED",
            "documents": [{"document_id": document_id}],
            "dataset_sha256": sha256_file(directory / "questions.csv"),
            "artifact_sha256": {filename: sha256_file(directory / "results" / filename)},
        }
        research.repository.save_run(run)
        originals = {
            path: path.read_bytes()
            for path in (
                directory / "run.json",
                directory / "questions.csv",
                directory / "results" / filename,
            )
        }
        return (
            AnswerQualityService(research, judge_factory=judge_factory),
            identifier,
            directory,
            originals,
        )

    yield build
    for research in owners:
        research.close()


def command(revision=0, *, decision="APPROVED", criteria=None, **updates):
    return QualityReviewUpdate(
        **{
            "expected_revision": revision,
            "assessment": {"criteria": criteria or {"correctness": 2, "faithfulness": 1}},
            "decision": decision,
            "verified_against_sources": decision == "APPROVED",
            "notes": "Đã đọc bằng chứng.",
            **updates,
        }
    )


def test_get_never_creates_state_or_fills_missing_scores(frozen_quality, accounts):
    service, identifier, directory, originals = frozen_quality()
    result = service.get(identifier, accounts["admin"])
    assert result["revision"] == 0 and len(result["questions"]) == 2
    assert all(row["reviews"] == [] for row in result["questions"])
    assert result["summary"]["human"]["correctness"]["value"] is None
    assert result["summary"]["human"]["correctness"]["denominator"] == 0
    assert not (directory / "quality").exists()
    assert all(path.read_bytes() == data for path, data in originals.items())


def test_human_review_has_server_actor_history_and_no_answer_mutation(frozen_quality, accounts):
    service, identifier, directory, originals = frozen_quality()
    first = service.review(identifier, "Q1", accounts["admin"], command())
    review = first["questions"][0]["reviews"][0]
    assert review["reviewer_id"] == str(accounts["admin"].id)
    assert review["reviewer_name"] == "admin"
    assert datetime.fromisoformat(review["reviewed_at"]).tzinfo is not None
    assert first["summary"]["human"]["correctness"]["value"] == 1
    second = service.review(
        identifier, "Q1", accounts["admin"], command(1, criteria={"correctness": 0})
    )
    assert second["questions"][0]["reviews"][0]["assessment"]["criteria"]["correctness"] == 0
    assert (
        len(second["events"]) == 2
        and second["events"][0]["assessment"]["criteria"]["correctness"] == 2
    )
    assert all(path.read_bytes() == data for path, data in originals.items())
    state = next((directory / "quality").glob("*.json"))
    assert state.stat().st_mode & 0o777 == 0o600


def test_draft_review_is_not_counted_as_published_quality(frozen_quality, accounts):
    service, identifier, _, _ = frozen_quality()
    state = service.review(identifier, "Q1", accounts["admin"], command(decision="DRAFT"))
    assert state["summary"]["human"]["correctness"]["value"] is None
    assert state["approved_review_count"] == 0


def test_review_rejects_stale_revision_without_overwriting(frozen_quality, accounts):
    service, identifier, _, _ = frozen_quality()
    service.review(identifier, "Q1", accounts["admin"], command())
    with pytest.raises(ConflictError):
        service.review(identifier, "Q2", accounts["admin"], command())
    assert service.get(identifier, accounts["admin"])["revision"] == 1


def test_non_admin_or_inactive_user_cannot_read_or_write_quality(frozen_quality, accounts):
    service, identifier, _, _ = frozen_quality()
    for user in [
        accounts["student"],
        User(id=uuid4(), full_name="Inactive", role=UserRole.ADMIN, is_active=False),
    ]:
        with pytest.raises(ForbiddenError):
            service.get(identifier, user)
        with pytest.raises(ForbiddenError):
            service.review(identifier, "Q1", user, command())


def test_review_command_rejects_actor_spoof_and_implicit_approval():
    with pytest.raises(ValidationError):
        command(reviewer_id=str(uuid4()))
    with pytest.raises(ValidationError):
        command(verified_against_sources=False)
    with pytest.raises(ValidationError):
        command(criteria={"correctness": True})


def test_review_rejects_foreign_quote_and_never_creates_scores(frozen_quality, accounts):
    service, identifier, directory, _ = frozen_quality()
    request = command(
        assessment={
            "claims": [
                {
                    "claim_id": "c",
                    "claim": "Luận điểm",
                    "answer_quote": "Không có trong câu trả lời",
                    "support_status": "NOT_SUPPORTED",
                }
            ]
        }
    )
    with pytest.raises(DomainError):
        service.review(identifier, "Q1", accounts["admin"], request)
    assert not (directory / "quality").exists()


def test_tampered_frozen_csv_is_rejected_even_if_display_cache_looks_valid(
    frozen_quality, accounts
):
    service, identifier, directory, _ = frozen_quality()
    path = directory / "results" / "generation_results.csv"
    path.write_bytes(path.read_bytes() + b"\nchanged")
    with pytest.raises(ConflictError):
        service.get(identifier, accounts["admin"])
    assert not (directory / "quality").exists()


def test_quality_ignores_mutable_display_json_and_uses_frozen_source_csv(frozen_quality, accounts):
    service, identifier, directory, _ = frozen_quality()
    (directory / "result.json").write_text(
        json.dumps({"generation": [{"system_answer": "Forged display cache"}]})
    )
    result = service.get(identifier, accounts["admin"])
    assert result["questions"][0]["system_answer"].startswith("Dữ liệu phục vụ")
    assert "Forged" not in json.dumps(result)


def test_changed_question_snapshot_is_not_silently_rebased(frozen_quality, accounts):
    service, identifier, directory, _ = frozen_quality()
    state = service.review(identifier, "Q1", accounts["admin"], command())
    (directory / "questions.csv").write_bytes((directory / "questions.csv").read_bytes() + b"\n")
    with pytest.raises(ConflictError):
        service.get(identifier, accounts["admin"])
    assert state["revision"] == 1


def test_quality_symlink_cannot_escape_private_research_storage(frozen_quality, accounts, tmp_path):
    service, identifier, directory, _ = frozen_quality()
    outside = tmp_path / "outside"
    outside.mkdir()
    (directory / "quality").symlink_to(outside, target_is_directory=True)
    with pytest.raises(DomainError):
        service.get(identifier, accounts["admin"])
    assert not list(outside.iterdir())


def test_each_reviewer_owns_separate_scores_and_agreement_requires_overlap(
    frozen_quality, accounts
):
    service, identifier, _, _ = frozen_quality()
    other = User(id=uuid4(), full_name="Reviewer2", role=UserRole.ADMIN, is_active=True)
    one = service.review(identifier, "Q1", accounts["admin"], command(criteria={"correctness": 0}))
    two = service.review(
        identifier, "Q1", other, command(one["revision"], criteria={"correctness": 0})
    )
    agreement = next(item for item in two["agreement"] if item["criterion"] == "correctness")
    assert agreement["value"] is None and agreement["paired_count"] == 1
    three = service.review(
        identifier, "Q2", accounts["admin"], command(two["revision"], criteria={"correctness": 2})
    )
    four = service.review(
        identifier, "Q2", other, command(three["revision"], criteria={"correctness": 2})
    )
    assert len(four["questions"][0]["reviews"]) == 2
    assert (
        next(item for item in four["agreement"] if item["criterion"] == "correctness")["value"] == 1
    )


def test_disabled_judge_does_not_call_provider_or_create_state(frozen_quality, accounts):
    calls = []
    service, identifier, directory, _ = frozen_quality(
        judge_factory=lambda settings: calls.append(settings)
    )
    with pytest.raises(ServiceUnavailableError):
        service.judge(
            identifier,
            "Q1",
            accounts["admin"],
            QualityJudgeCommand(expected_revision=0, allow_external_processing=True),
        )
    assert calls == [] and not (directory / "quality").exists()


def test_judge_failure_is_recorded_without_secret_or_zero_scores(frozen_quality, accounts):
    class FailedJudge:
        def evaluate(self, inputs):
            raise RuntimeError("private-secret-sentinel")

    service, identifier, _, _ = frozen_quality(
        enabled=True, judge_factory=lambda settings: FailedJudge()
    )
    with pytest.raises(LLMError):
        service.judge(
            identifier,
            "Q1",
            accounts["admin"],
            QualityJudgeCommand(expected_revision=0, allow_external_processing=True),
        )
    state = service.get(identifier, accounts["admin"])
    assert state["questions"][0]["ai_assessments"][0]["status"] == "FAILED"
    assert state["summary"]["ai"]["correctness"]["value"] is None
    assert "private-secret-sentinel" not in json.dumps(state)


def test_csv_export_has_null_cells_and_prevents_spreadsheet_formula_execution(
    frozen_quality, accounts
):
    service, identifier, _, _ = frozen_quality()
    service.review(identifier, "Q1", accounts["admin"], command(notes='=IMPORTXML("unsafe")'))
    exported = service.export_csv(identifier, accounts["admin"]).decode("utf-8-sig")
    assert "correctness,faithfulness,relevance,completeness,refusal" in exported
    assert "'=IMPORTXML" in exported
    assert ",2,1,,,," in exported


def test_out_of_scope_quality_uses_real_frozen_reference_and_explicit_behavior(
    frozen_quality, accounts
):
    service, identifier, _, _ = frozen_quality("OUT_OF_SCOPE")
    state = service.get(identifier, accounts["admin"])
    assert state["questions"][0]["expected_behavior"] == "REFUSAL"
    assessed = service.review(
        identifier,
        "Q1",
        accounts["admin"],
        command(assessment={"behavior": "REFUSAL", "criteria": {"refusal": 2}}),
    )
    assert assessed["summary"]["human"]["correct_refusal_rate"]["value"] == 1


def test_corrupt_review_state_fails_closed_without_resetting_history(frozen_quality, accounts):
    service, identifier, directory, _ = frozen_quality()
    service.review(identifier, "Q1", accounts["admin"], command())
    path = next((directory / "quality").glob("*.json"))
    state = json.loads(path.read_text())
    state["reviews"] = []
    raw = json.dumps(state).encode()
    path.write_bytes(raw)
    with pytest.raises(ConflictError):
        service.get(identifier, accounts["admin"])
    assert path.read_bytes() == raw


def test_machine_suggestion_retains_provenance_and_never_approves_human_scores(
    frozen_quality, accounts
):
    from app.evaluation.quality_judge import LLMQualityJudge
    from app.rag.llms.base import LLMProvider

    class IsolatedProvider(LLMProvider):
        def generate(self, system_prompt: str, user_prompt: str) -> str:
            return json.dumps(
                {
                    "criteria": {"refusal": 1},
                    "behavior": "REFUSAL",
                    "notes": "Transport-only test fixture",
                }
            )

    service, identifier, _, _ = frozen_quality(
        enabled=True,
        judge_factory=lambda settings: LLMQualityJudge(
            IsolatedProvider(), provider_name="test-only", model_name="fixture"
        ),
    )
    result = service.judge(
        identifier,
        "Q1",
        accounts["admin"],
        QualityJudgeCommand(expected_revision=0, allow_external_processing=True),
    )
    attempt = result["questions"][0]["ai_assessments"][0]
    assert attempt["status"] == "COMPLETED"
    assert attempt["result"]["origin"] == "AI_ASSISTED_UNVERIFIED"
    assert attempt["result"]["human_approved"] is False
    assert attempt["result"]["provenance"]["model"] == "fixture"
    assert len(attempt["result"]["provenance"]["input_sha256"]) == 64
    assert result["revision"] == 2 and result["approved_review_count"] == 0
    assert result["summary"]["human"]["refusal"]["value"] is None
    assert (
        service.get(identifier, accounts["admin"])["questions"][0]["ai_assessments"][0] == attempt
    )


def test_http_quality_contract_roles_revision_and_private_exports(frozen_quality, client, headers):
    from app.api.v1.answer_quality import get_quality_service

    service, identifier, _, _ = frozen_quality()
    client.app.dependency_overrides[get_quality_service] = lambda: service
    path = f"/api/v1/research/runs/{identifier}/quality"
    try:
        for role in ("student", "lecturer"):
            assert client.get(path, headers=headers[role]).status_code == 403
            assert (
                client.put(
                    path + "/reviews/Q1",
                    headers=headers[role],
                    json=command().model_dump(mode="json"),
                ).status_code
                == 403
            )
        initial = client.get(path, headers=headers["admin"])
        assert initial.status_code == 200 and initial.headers["cache-control"] == "no-store"
        rejected = client.put(
            path + "/reviews/Q1",
            headers=headers["admin"],
            json={**command().model_dump(mode="json"), "reviewer_id": "forged"},
        )
        assert rejected.status_code == 422
        saved = client.put(
            path + "/reviews/Q1", headers=headers["admin"], json=command().model_dump(mode="json")
        )
        assert saved.status_code == 200
        stale = client.put(
            path + "/reviews/Q1", headers=headers["admin"], json=command().model_dump(mode="json")
        )
        assert stale.status_code == 409
        denied = client.post(
            path + "/judge/Q1",
            headers=headers["admin"],
            json={"expected_revision": 1, "allow_external_processing": False},
        )
        assert denied.status_code == 422
        for format in ("csv", "json"):
            export = client.get(path + "/export." + format, headers=headers["admin"])
            assert export.status_code == 200 and export.headers["cache-control"] == "no-store"
            assert "attachment" in export.headers["content-disposition"]
            assert export.headers["x-content-type-options"] == "nosniff"
    finally:
        client.app.dependency_overrides.pop(get_quality_service, None)


def test_judge_reservation_blocks_duplicates_but_preserves_concurrent_human_review(
    frozen_quality, accounts
):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Event
    from app.evaluation.quality_judge import LLMQualityJudge
    from app.rag.llms.base import LLMProvider

    started, release = Event(), Event()

    class WaitingProvider(LLMProvider):
        def generate(self, system_prompt: str, user_prompt: str) -> str:
            started.set()
            assert release.wait(5)
            return json.dumps({"criteria": {"refusal": 1}, "behavior": "REFUSAL"})

    service, identifier, _, _ = frozen_quality(
        enabled=True,
        judge_factory=lambda settings: LLMQualityJudge(
            WaitingProvider(), provider_name="test-only", model_name="fixture"
        ),
    )
    actor = User(id=accounts["admin"].id, full_name="admin", role=UserRole.ADMIN, is_active=True)
    with ThreadPoolExecutor(max_workers=1) as pool:
        pending = pool.submit(
            service.judge,
            identifier,
            "Q1",
            actor,
            QualityJudgeCommand(expected_revision=0, allow_external_processing=True),
        )
        try:
            assert started.wait(5)
            reserved = service.get(identifier, actor)
            assert reserved["revision"] == 1
            assert reserved["questions"][0]["ai_assessments"][0]["status"] == "PROCESSING"
            reviewed = service.review(identifier, "Q2", actor, command(1))
            with pytest.raises(ConflictError):
                service.judge(
                    identifier,
                    "Q2",
                    actor,
                    QualityJudgeCommand(
                        expected_revision=reviewed["revision"], allow_external_processing=True
                    ),
                )
        finally:
            release.set()
        result = pending.result(timeout=5)
    assert result["revision"] == 3 and result["approved_review_count"] == 1
    assert result["questions"][1]["reviews"][0]["reviewer_id"] == str(actor.id)


def test_failed_judge_persists_safe_operational_provenance(frozen_quality, accounts):
    from app.evaluation.quality_judge import QualityJudgeError

    class TimeoutJudge:
        def evaluate(self, inputs):
            raise QualityJudgeError(
                error_type="TIMEOUT",
                provider="test-only",
                model="fixture",
                attempts=1,
                latency_ms=10.5,
            )

    service, identifier, _, _ = frozen_quality(
        enabled=True, judge_factory=lambda settings: TimeoutJudge()
    )
    with pytest.raises(LLMError):
        service.judge(
            identifier,
            "Q1",
            accounts["admin"],
            QualityJudgeCommand(expected_revision=0, allow_external_processing=True),
        )
    attempt = service.get(identifier, accounts["admin"])["questions"][0]["ai_assessments"][0]
    assert attempt["error_type"] == "TIMEOUT"
    assert attempt["attempts"] == 1 and attempt["latency_ms"] == 10.5
    assert attempt["provider"] == "test-only" and "result" not in attempt
