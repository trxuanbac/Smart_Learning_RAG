"""Official schemas for manually curated evaluation questions."""

from datetime import datetime
from typing import Annotated, Literal, Self

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    field_validator,
    model_validator,
)


class EvaluationQuestion(BaseModel):
    """One CSV question and its human-authored reference and source labels.

    OUT_OF_SCOPE questions may omit source fields. In-scope questions require a
    document ID, document name and a one-based source page number.
    """

    model_config = ConfigDict(extra="forbid")

    question_id: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]
    question: str
    reference_answer: str
    expected_document_id: str | None = None
    expected_document_name: str | None = None
    expected_page_number: int | None = Field(default=None, ge=1)
    question_type: Literal["FACTUAL", "DEFINITION", "COMPARISON", "SYNTHESIS", "OUT_OF_SCOPE"]
    notes: str = ""

    @field_validator("question", "reference_answer")
    @classmethod
    def validate_required_text(cls, value: str) -> str:
        """Require nonblank content without altering Vietnamese or answer text."""
        if not value.strip():
            raise ValueError("Text must contain non-whitespace characters")
        return value

    @field_validator(
        "expected_document_id", "expected_document_name", "expected_page_number", mode="before"
    )
    @classmethod
    def normalize_source_fields(cls, value: object) -> object:
        """Interpret blank CSV source cells as null and trim source identifiers."""
        if isinstance(value, str):
            return value.strip() or None
        return value

    @model_validator(mode="after")
    def validate_in_scope_source(self) -> Self:
        """Require source labels for all question types except OUT_OF_SCOPE."""
        if self.question_type != "OUT_OF_SCOPE" and (
            self.expected_document_id is None
            or self.expected_document_name is None
            or self.expected_page_number is None
        ):
            raise ValueError(
                "In-scope questions require expected_document_id, "
                "expected_document_name and expected_page_number"
            )
        return self


class RetrievalEvaluationResult(BaseModel):
    """One actual retrieval call and its source-based metrics; null means unscored."""

    model_config = ConfigDict(allow_inf_nan=False)

    question_id: str
    question: str
    expected_document_id: str | None
    expected_page_number: int | None
    top_1_document_id: str | None
    top_1_page_number: int | None
    hit_at_1: int | None = Field(ge=0, le=1)
    hit_at_3: int | None = Field(ge=0, le=1)
    hit_at_5: int | None = Field(ge=0, le=1)
    reciprocal_rank: float | None = Field(ge=0, le=1)
    latency_ms: float = Field(ge=0)
    question_type: str
    is_scored: bool
    retrieved_count: int = Field(ge=0)
    first_relevant_rank: int | None = Field(ge=1)
    retrieved_sources: list[dict[str, str | int | float]]


class RetrievalEvaluationSummary(BaseModel):
    """Aggregates with explicit denominators and latency/OUT_OF_SCOPE policies."""

    model_config = ConfigDict(allow_inf_nan=False)

    generated_at_utc: datetime
    top_k: int = Field(ge=5)
    total_questions: int = Field(gt=0)
    scored_questions: int = Field(ge=0)
    out_of_scope_questions: int = Field(ge=0)
    hit_at_1: float | None = Field(ge=0, le=1)
    hit_at_3: float | None = Field(ge=0, le=1)
    hit_at_5: float | None = Field(ge=0, le=1)
    mrr: float | None = Field(ge=0, le=1)
    average_retrieval_latency_ms: float = Field(ge=0)
    p50_retrieval_latency_ms: float | None = Field(default=None, ge=0)
    p95_retrieval_latency_ms: float | None = Field(default=None, ge=0)
    latency_question_count: int = Field(gt=0)
    source_matching: str = "exact document_id + page_number; filenames are not compared"
    out_of_scope_policy: str = "excluded from Hit/MRR; included in latency; row Hit/RR are null"
    latency_scope: str = "perf_counter around Retriever.retrieve, including any lazy initialization; no explicit warmup"
