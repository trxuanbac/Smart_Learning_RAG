"""Authenticated operational observability; no arbitrary process or file access."""

from typing import Any
from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy.orm import Session
from app.api.dependencies import get_current_user, get_db, get_configuration, require_admin
from app.core.config import Settings
from app.models.user import User
from app.schemas.usage import UsageResponse
from app.services.usage_service import UsageService

router = APIRouter(tags=["Operations"])


@router.get("/auth/usage", response_model=UsageResponse)
def own_usage(
    response: Response,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_db),
    settings: Settings = Depends(get_configuration),
) -> UsageResponse:
    response.headers["Cache-Control"] = "no-store"
    return UsageService(settings).snapshot(session, user.id)


@router.get("/operations/metrics", dependencies=[Depends(require_admin)])
def request_metrics(request: Request, response: Response) -> dict[str, Any]:
    response.headers["Cache-Control"] = "no-store"
    return request.app.state.request_metrics.snapshot()
