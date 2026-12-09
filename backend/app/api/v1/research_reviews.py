"""ADMIN-only human review endpoints; all state rules live in the service."""

from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session

from app.api.dependencies import get_db, require_admin
from app.api.v1.research import get_research_service
from app.models.user import User
from app.schemas.research_reviews import ResearchReviewUpdate
from app.services.research_reviews import ResearchReviewService
from app.services.research_service import ResearchService

router = APIRouter(prefix="/research", tags=["Research"], dependencies=[Depends(require_admin)])


def get_review_service(
    service: ResearchService = Depends(get_research_service),
) -> ResearchReviewService:
    """Reuse the existing coordinator and its dataset lock, not a second executor."""
    return ResearchReviewService(service.datasets)


@router.get("/datasets/{dataset_id}/review")
def review(
    dataset_id: UUID,
    response: Response,
    session: Session = Depends(get_db),
    service: ResearchReviewService = Depends(get_review_service),
) -> dict[str, Any]:
    response.headers["Cache-Control"] = "no-store"
    return service.get(session, str(dataset_id))


@router.put("/datasets/{dataset_id}/review")
def update_review(
    dataset_id: UUID,
    command: ResearchReviewUpdate,
    response: Response,
    session: Session = Depends(get_db),
    actor: User = Depends(require_admin),
    service: ResearchReviewService = Depends(get_review_service),
) -> dict[str, Any]:
    response.headers["Cache-Control"] = "no-store"
    return service.update(session, str(dataset_id), actor, command)
