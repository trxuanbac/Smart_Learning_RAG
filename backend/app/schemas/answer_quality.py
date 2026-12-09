"""Explicit review commands; actor identity always comes from authentication."""

from typing import Literal, Self

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.evaluation.answer_quality_schemas import QualityAssessment


class QualityReviewUpdate(BaseModel):
    """Save a separate review without editing generated answers or old scores."""

    model_config = ConfigDict(extra="forbid")
    expected_revision: int = Field(ge=0, strict=True)
    assessment: QualityAssessment
    decision: Literal["DRAFT", "APPROVED", "NEEDS_REVISION"] = "DRAFT"
    verified_against_sources: bool = Field(default=False, strict=True)
    notes: str = Field(default="", max_length=5000)

    @model_validator(mode="after")
    def deliberate_approval(self) -> Self:
        if self.decision == "APPROVED":
            if not self.verified_against_sources:
                raise ValueError("Hãy đối chiếu nguồn trước khi duyệt bản chấm.")
            if not self.assessment.claims and not any(
                value is not None for value in self.assessment.criteria.model_dump().values()
            ):
                raise ValueError("Bản chấm được duyệt cần ít nhất một nhận định hoặc tiêu chí.")
        if self.decision == "NEEDS_REVISION" and not self.notes.strip():
            raise ValueError("Hãy ghi rõ nội dung bản chấm cần sửa.")
        return self


class QualityJudgeCommand(BaseModel):
    """External evaluation requires an explicit opt-in for this particular call."""

    model_config = ConfigDict(extra="forbid")
    expected_revision: int = Field(ge=0, strict=True)
    allow_external_processing: bool = Field(strict=True)

    @model_validator(mode="after")
    def explicit_processing_permission(self) -> Self:
        if not self.allow_external_processing:
            raise ValueError("Cần đồng ý gửi đầu vào đánh giá tới provider trước khi chạy.")
        return self
