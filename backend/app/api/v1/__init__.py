"""Compose version-one routes; main mounts this router at /api/v1."""

from fastapi import APIRouter
from app.api.v1 import (
    admin_quality,
    answer_quality,
    auth,
    conversations,
    documents,
    majors,
    operations,
    research,
    research_reviews,
    retrieval_comparisons,
    subjects,
    users,
)

router = APIRouter()
for api_router in (
    auth.router,
    users.router,
    majors.router,
    subjects.router,
    documents.router,
    conversations.router,
    research.router,
    research_reviews.router,
    operations.router,
    retrieval_comparisons.router,
    answer_quality.router,
    admin_quality.router,
):
    router.include_router(api_router)
