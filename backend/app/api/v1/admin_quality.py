"""ADMIN-only aggregate statistics; never exports private conversations."""

from typing import Annotated, Any
from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session
from app.api.dependencies import get_configuration, get_db, require_admin
from app.core.config import Settings
from app.models.user import User
from app.schemas.admin_quality import QualityWindow
from app.services.admin_quality_service import AdminQualityService

router = APIRouter(
    prefix="/admin/quality", tags=["Admin Quality"], dependencies=[Depends(require_admin)]
)


@router.get("")
def quality_dashboard(
    response: Response,
    window: Annotated[QualityWindow, Query()],
    user: User = Depends(require_admin),
    session: Session = Depends(get_db),
    settings: Settings = Depends(get_configuration),
) -> dict[str, Any]:
    response.headers["Cache-Control"] = "no-store"
    return AdminQualityService(session, settings.research_storage_path).snapshot(
        window.start, window.end, user
    )
