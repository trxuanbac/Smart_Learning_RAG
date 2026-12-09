"""ADMIN-only inspection of portable observations; never execute uploaded reports."""

from typing import Any

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile

from app.api.dependencies import require_admin
from app.core.exceptions import DomainError
from app.evaluation.retrieval_comparison import MAX_COMPARISON_BYTES, inspect_comparison_bundle

router = APIRouter(
    prefix="/research/retrieval-comparisons",
    tags=["Research"],
    dependencies=[Depends(require_admin)],
)


@router.post("/inspect")
def inspect_report(file: UploadFile = File(...)) -> dict[str, Any]:
    """Read at most 4 MiB and return recomputed metrics, without storing paths/files."""
    if not (file.filename or "").lower().endswith(".json"):
        raise DomainError(
            "Chọn file retrieval_comparison_bundle.json được xuất từ công cụ so sánh."
        )
    payload = file.file.read(MAX_COMPARISON_BYTES + 1)
    if len(payload) > MAX_COMPARISON_BYTES:
        raise HTTPException(status_code=413, detail="Báo cáo vượt quá giới hạn 4 MiB.")
    try:
        return inspect_comparison_bundle(payload)
    except ValueError:
        raise DomainError(
            "Báo cáo không hợp lệ hoặc số liệu không khớp các quan sát. Hãy xuất lại bundle từ công cụ so sánh."
        ) from None
