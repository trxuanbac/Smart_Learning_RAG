"""Private SQL aggregates, truthful missing measurements and strict role boundary."""

from datetime import datetime, timezone
from uuid import UUID

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.core.enums import ConversationScope, MessageRole
from app.models.conversation import Conversation
from app.models.message import Message


def window():
    return datetime(2026, 11, 1, tzinfo=timezone.utc), datetime(2026, 11, 5, tzinfo=timezone.utc)


def test_empty_quality_keeps_unmeasured_values_null(db, accounts, tmp_path):
    from app.services.admin_quality_service import AdminQualityService

    result = AdminQualityService(db, tmp_path).snapshot(*window(), accounts["admin"])
    assert result["answers"]["total"] == 0
    assert result["answers"]["helpful_rate"] is None
    assert result["latency"]["average_ms"] is None
    assert result["tokens"]["input_tokens"] is None
    assert result["tokens"]["estimated_cost_usd"] is None
    assert result["quality"]["faithfulness"] is None
    assert result["quality"]["sample_count"] == 0
    assert result["monitoring"]["request_count"] == 0
    assert len(result["daily"]) == 4


def test_provider_failures_from_rolled_back_generations_have_real_denominators(
    db, accounts, tmp_path
):
    from app.services.admin_quality_service import AdminQualityService
    from app.services.generation_journal import GenerationJournal

    GenerationJournal(tmp_path).append(
        {
            "requests": [
                {
                    "provider": "gemini",
                    "model": "fixture-model",
                    "started_at": "2026-11-02T01:00:00+00:00",
                    "latency_ms": 20,
                    "status": "FAILURE",
                    "error_type": "TIMEOUT",
                    "input_tokens": None,
                    "output_tokens": None,
                }
            ]
        }
    )
    result = AdminQualityService(db, tmp_path).snapshot(*window(), accounts["admin"])
    assert result["answers"]["total"] == 0
    assert result["monitoring"]["request_count"] == 1
    assert result["monitoring"]["failure_count"] == 1
    assert result["monitoring"]["error_rate"] == 1
    assert result["monitoring"]["errors"] == {"TIMEOUT": 1}
    assert result["monitoring"]["latency"]["sample_count"] == 1
    assert result["tokens"]["input_tokens"] is None
    assert result["daily"][1]["provider_failures"] == 1


def test_provider_started_window_includes_answer_saved_after_end(db, accounts, subject, tmp_path):
    from app.services.admin_quality_service import AdminQualityService

    conversation = Conversation(
        user_id=accounts["student"].id,
        title="Private",
        scope=ConversationScope.SUBJECT,
        subject_id=UUID(subject["id"]),
    )
    db.add(conversation)
    db.flush()
    db.add(
        Message(
            conversation_id=conversation.id,
            role=MessageRole.ASSISTANT,
            content="PRIVATE",
            created_at=datetime(2026, 11, 5, 0, 1, tzinfo=timezone.utc),
            generation_metadata={
                "version": 1,
                "requests": [
                    {
                        "provider": "gemini",
                        "model": "fixture-model",
                        "started_at": "2026-11-04T23:59:00+00:00",
                        "latency_ms": 120000,
                        "status": "SUCCESS",
                        "error_type": None,
                        "input_tokens": 7,
                        "output_tokens": 3,
                    }
                ],
            },
        )
    )
    db.commit()
    result = AdminQualityService(db, tmp_path).snapshot(*window(), accounts["admin"])
    assert result["answers"]["total"] == 0
    assert result["monitoring"]["request_count"] == 1
    assert result["tokens"]["input_tokens"] == 7
    assert result["daily"][-1]["provider_requests"] == 1


def test_inactive_admin_cannot_read_quality(db, accounts, tmp_path):
    from app.core.exceptions import ForbiddenError
    from app.services.admin_quality_service import AdminQualityService

    accounts["admin"].is_active = False
    with pytest.raises(ForbiddenError):
        AdminQualityService(db, tmp_path).snapshot(*window(), accounts["admin"])


def test_provider_started_window_excludes_call_before_start_and_offset_end(
    db, accounts, subject, tmp_path
):
    from app.services.admin_quality_service import AdminQualityService

    conversation = Conversation(
        user_id=accounts["student"].id,
        title="Private",
        scope=ConversationScope.SUBJECT,
        subject_id=UUID(subject["id"]),
    )
    db.add(conversation)
    db.flush()
    calls = ["2026-11-01T06:59:00+07:00", "2026-11-01T07:00:00+07:00", "2026-11-05T07:00:00+07:00"]
    for timestamp in calls:
        db.add(
            Message(
                conversation_id=conversation.id,
                role=MessageRole.ASSISTANT,
                content="PRIVATE",
                created_at=datetime(2026, 11, 5, 1, tzinfo=timezone.utc),
                generation_metadata={
                    "version": 1,
                    "requests": [
                        {
                            "provider": "gemini",
                            "model": "fixture-model",
                            "started_at": timestamp,
                            "latency_ms": 100,
                            "status": "SUCCESS",
                            "error_type": None,
                            "input_tokens": 1,
                            "output_tokens": 1,
                        }
                    ],
                },
            )
        )
    db.commit()
    result = AdminQualityService(db, tmp_path).snapshot(*window(), accounts["admin"])
    assert result["monitoring"]["request_count"] == 1
    assert result["daily"][0]["provider_requests"] == 1


def test_corrupt_journal_makes_coverage_explicitly_incomplete(db, accounts, tmp_path):
    from app.services.admin_quality_service import AdminQualityService
    from app.services.generation_journal import GenerationJournal

    journal = GenerationJournal(tmp_path)
    journal.path.parent.mkdir()
    journal.path.write_text("INVALID")
    result = AdminQualityService(db, tmp_path).snapshot(*window(), accounts["admin"])
    assert result["monitoring"]["coverage_status"] == "JOURNAL_UNAVAILABLE"
    assert result["monitoring"]["retention"]["available"] is False


def test_truncated_generation_reports_missing_calls_without_inventing_tokens(
    db, accounts, tmp_path
):
    from app.services.admin_quality_service import AdminQualityService
    from app.services.generation_journal import GenerationJournal

    GenerationJournal(tmp_path).append(
        {
            "dropped_requests": 5,
            "requests": [
                {
                    "provider": "gemini",
                    "model": "fixture-model",
                    "started_at": "2026-11-02T01:00:00+00:00",
                    "latency_ms": 20,
                    "status": "SUCCESS",
                    "error_type": None,
                    "input_tokens": 2,
                    "output_tokens": 1,
                }
            ],
        }
    )
    result = AdminQualityService(db, tmp_path).snapshot(*window(), accounts["admin"])
    assert result["monitoring"]["request_count"] == 1
    assert result["monitoring"]["dropped_requests"] == 5
    assert result["monitoring"]["truncated_generations"] == 1
    assert result["monitoring"]["coverage_status"] == "TRUNCATED_REQUESTS"
    assert result["tokens"]["input_tokens"] == 2


def test_quality_aggregates_real_samples_without_private_content(db, accounts, subject, tmp_path):
    from app.services.admin_quality_service import AdminQualityService

    conversation = Conversation(
        user_id=accounts["student"].id,
        title="SECRET TITLE",
        scope=ConversationScope.SUBJECT,
        subject_id=UUID(subject["id"]),
    )
    db.add(conversation)
    db.flush()
    for index, latency in enumerate((100, 300)):
        db.add(
            Message(
                conversation_id=conversation.id,
                role=MessageRole.ASSISTANT,
                content="SECRET ANSWER",
                feedback_rating="HELPFUL" if index == 0 else "UNHELPFUL",
                feedback_reason=None if index == 0 else "INCORRECT",
                created_at=datetime(2026, 11, 2, tzinfo=timezone.utc),
                generation_metadata={
                    "version": 1,
                    "latency_ms": latency,
                    "citation_status": "CITED",
                    "requests": [
                        {
                            "provider": "gemini",
                            "model": "fixture-model",
                            "started_at": "2026-11-02T01:00:00+00:00",
                            "latency_ms": latency,
                            "status": "SUCCESS",
                            "error_type": None,
                            "input_tokens": 10,
                            "output_tokens": 5,
                        }
                    ],
                },
            )
        )
    db.add(
        Message(
            conversation_id=conversation.id,
            role=MessageRole.ASSISTANT,
            content="PRIVATE LEGACY",
            created_at=datetime(2026, 11, 3, tzinfo=timezone.utc),
        )
    )
    db.add(
        Message(
            conversation_id=conversation.id,
            role=MessageRole.ASSISTANT,
            content="OUTSIDE WINDOW",
            created_at=window()[1],
        )
    )
    db.commit()
    result = AdminQualityService(db, tmp_path).snapshot(*window(), accounts["admin"])
    assert result["answers"]["total"] == 3
    assert result["answers"]["rated"] == 2
    assert result["answers"]["helpful_rate"] == 0.5
    assert result["answers"]["cited_answers"] == 2
    assert result["answers"]["citation_sample_count"] == 2
    assert result["latency"] == {"sample_count": 2, "average_ms": 200.0, "p95_ms": 300.0}
    assert result["tokens"]["input_tokens"] == 20
    assert result["tokens"]["input_sample_count"] == 2
    assert result["monitoring"]["request_count"] == 2
    assert result["daily"][1]["answers"] == 2
    serialized = str(result)
    for secret in ("SECRET", "PRIVATE", "OUTSIDE", str(conversation.id), accounts["student"].email):
        assert secret not in serialized


@pytest.mark.parametrize("role", ["student", "lecturer", "other"])
def test_service_rejects_non_admin(db, accounts, tmp_path, role):
    from app.core.exceptions import ForbiddenError
    from app.services.admin_quality_service import AdminQualityService

    with pytest.raises(ForbiddenError):
        AdminQualityService(db, tmp_path).snapshot(*window(), accounts[role])


def test_route_requires_admin_and_validates_bounded_timezone_window(
    db, accounts, settings, tmp_path
):
    from app.api.dependencies import get_current_user, get_db, get_configuration
    from app.api.v1.admin_quality import router
    from app.core.error_handlers import register_error_handlers

    app = FastAPI()
    register_error_handlers(app)
    app.include_router(router, prefix="/api/v1")
    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[get_configuration] = lambda: settings.model_copy(
        update={"research_storage_path": tmp_path}
    )
    client = TestClient(app)
    assert client.get("/api/v1/admin/quality").status_code == 401
    app.dependency_overrides[get_current_user] = lambda: accounts["student"]
    assert client.get("/api/v1/admin/quality").status_code == 403
    app.dependency_overrides[get_current_user] = lambda: accounts["admin"]
    assert client.get("/api/v1/admin/quality?start=2026-11-03&end=2026-11-01").status_code == 422
    response = client.get(
        "/api/v1/admin/quality",
        params={"start": window()[0].isoformat(), "end": window()[1].isoformat()},
    )
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    assert (
        client.get(
            "/api/v1/admin/quality?start=2020-01-01T00:00:00Z&end=2026-11-05T00:00:00Z"
        ).status_code
        == 422
    )
