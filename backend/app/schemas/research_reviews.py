"""Explicit review commands; reviewer identity is supplied only by the server."""

from typing import Literal, Self

from pydantic import BaseModel, ConfigDict, Field, model_validator


class ResearchReviewUpdate(BaseModel):
    """Record one human decision against an unchanged dataset and source revision."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    expected_dataset_revision: int = Field(ge=0, strict=True)
    dataset_sha256: str = Field(pattern=r"^[a-f0-9]{64}$")
    source_fingerprint: str = Field(pattern=r"^[a-f0-9]{64}$")
    expected_review_revision: int = Field(ge=0, strict=True)
    question_id: str = Field(min_length=1)
    decision: Literal["ACCEPTED", "NEEDS_REVISION"]
    verified_against_sources: bool = Field(strict=True)
    notes: str = Field(default="", max_length=5000)

    @model_validator(mode="after")
    def require_explicit_evidence(self) -> Self:
        """Accepting labels requires source verification, not a default checkbox."""
        if self.decision == "ACCEPTED" and not self.verified_against_sources:
            raise ValueError("Hãy đối chiếu câu hỏi, đáp án và nguồn trước khi xác nhận.")
        if self.decision == "NEEDS_REVISION" and not self.notes:
            raise ValueError("Hãy ghi rõ nội dung cần sửa.")
        return self
