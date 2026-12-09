"""ADMIN quality-assessment boundary; all evaluation logic stays in services."""

import json
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, Response

from app.api.dependencies import require_admin
from app.api.v1.research import get_research_service
from app.models.user import User
from app.schemas.answer_quality import QualityJudgeCommand, QualityReviewUpdate
from app.services.answer_quality_service import AnswerQualityService
from app.services.research_service import ResearchService

router = APIRouter(
    prefix="/research/runs", tags=["Answer Quality"], dependencies=[Depends(require_admin)]
)


def get_quality_service(
    research: ResearchService = Depends(get_research_service),
) -> AnswerQualityService:
    return AnswerQualityService(research)


@router.get("/{identifier}/quality")
def quality(
    identifier: UUID,
    response: Response,
    user: User = Depends(require_admin),
    service: AnswerQualityService = Depends(get_quality_service),
) -> dict[str, Any]:
    response.headers["Cache-Control"] = "no-store"
    return service.get(str(identifier), user)


@router.put("/{identifier}/quality/reviews/{question_id:path}")
def review(
    identifier: UUID,
    question_id: str,
    command: QualityReviewUpdate,
    response: Response,
    user: User = Depends(require_admin),
    service: AnswerQualityService = Depends(get_quality_service),
) -> dict[str, Any]:
    response.headers["Cache-Control"] = "no-store"
    return service.review(str(identifier), question_id, user, command)


@router.post("/{identifier}/quality/judge/{question_id:path}")
def judge(
    identifier: UUID,
    question_id: str,
    command: QualityJudgeCommand,
    response: Response,
    user: User = Depends(require_admin),
    service: AnswerQualityService = Depends(get_quality_service),
) -> dict[str, Any]:
    response.headers["Cache-Control"] = "no-store"
    return service.judge(str(identifier), question_id, user, command)


@router.get("/{identifier}/quality/export.csv")
def export_csv(
    identifier: UUID,
    user: User = Depends(require_admin),
    service: AnswerQualityService = Depends(get_quality_service),
) -> Response:
    return Response(
        service.export_csv(str(identifier), user),
        media_type="text/csv; charset=utf-8",
        headers={
            "Cache-Control": "no-store",
            "Content-Disposition": 'attachment; filename="answer_quality.csv"',
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.get("/{identifier}/quality/export.json")
def export_json(
    identifier: UUID,
    user: User = Depends(require_admin),
    service: AnswerQualityService = Depends(get_quality_service),
) -> Response:
    return Response(
        json.dumps(service.get(str(identifier), user), ensure_ascii=False, allow_nan=False),
        media_type="application/json",
        headers={
            "Cache-Control": "no-store",
            "Content-Disposition": 'attachment; filename="answer_quality.json"',
            "X-Content-Type-Options": "nosniff",
        },
    )
