"""Strict, additive quality-review schemas; existing RAG and CSV models stay intact."""

from datetime import datetime
from math import isfinite
from typing import Annotated, Literal, Self

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    field_validator,
    model_validator,
)

from app.rag.schemas import RetrievedChunk

Text = Annotated[str, StringConstraints(min_length=1, max_length=100000)]
Identifier = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=255)]
RubricScore = Annotated[int, Field(strict=True, ge=0, le=2)]
AnswerBehavior = Literal["ANSWERED", "PARTIAL_ANSWER", "REFUSAL"]
SupportStatus = Literal[
    "SUPPORTED", "PARTIALLY_SUPPORTED", "CONTRADICTED", "NOT_SUPPORTED", "NOT_VERIFIABLE"
]


class _StrictQualityModel(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, allow_inf_nan=False, frozen=True)


class AnswerQualityInput(_StrictQualityModel):
    """Exact frozen question/answer and trusted chunks supplied to a separate judge."""

    question_id: Identifier
    question: Text
    reference_answer: Text
    system_answer: Text
    sources: list[RetrievedChunk] = Field(default_factory=list, max_length=100)
    expected_behavior: AnswerBehavior | None = None

    @field_validator("question", "reference_answer", "system_answer")
    @classmethod
    def nonblank_text(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Quality inputs must contain non-whitespace text")
        return value

    @model_validator(mode="after")
    def trusted_source_identities(self) -> Self:
        identities = [source.chunk_id for source in self.sources]
        if any(not identifier.strip() for identifier in identities) or len(set(identities)) != len(
            identities
        ):
            raise ValueError("Trusted source chunk IDs must be nonblank and unique")
        if any(
            not source.document_id.strip() or not isfinite(source.score) for source in self.sources
        ):
            raise ValueError("Trusted sources require document IDs and finite scores")
        return self


class QualityCriteria(_StrictQualityModel):
    """Reviewed 0–2 rubric cells; null is unscored, never a failing score."""

    correctness: RubricScore | None = None
    faithfulness: RubricScore | None = None
    relevance: RubricScore | None = None
    completeness: RubricScore | None = None
    refusal: RubricScore | None = None


class EvidenceQuote(_StrictQualityModel):
    chunk_id: Identifier
    quote: Text

    @field_validator("quote")
    @classmethod
    def meaningful_quote(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("An evidence quote cannot be blank")
        return value


class CitationAssessment(_StrictQualityModel):
    """An explicit semantic review of one actual claim citation."""

    chunk_id: Identifier
    supports_claim: bool | None = None
    reason: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=3000)]
    quote: Text | None = None

    @model_validator(mode="after")
    def supported_requires_quote(self) -> Self:
        if self.supports_claim is True and (self.quote is None or not self.quote.strip()):
            raise ValueError("A supported citation requires an exact evidence quote")
        return self


class ClaimAssessment(_StrictQualityModel):
    """A review anchored in exact answer text, never an invented answer claim."""

    claim_id: Identifier
    claim: Text
    answer_quote: Text
    answer_start: int | None = Field(default=None, ge=0, strict=True)
    answer_end: int | None = Field(default=None, gt=0, strict=True)
    support_status: SupportStatus
    evidence_ids: list[Identifier] = Field(default_factory=list, max_length=100)
    evidence_quotes: list[EvidenceQuote] = Field(default_factory=list, max_length=100)
    requires_citation: bool = True
    citation_reviewed: bool = False
    citations: list[CitationAssessment] = Field(default_factory=list, max_length=100)
    reason: str = Field(default="", max_length=3000)

    @model_validator(mode="after")
    def structurally_consistent(self) -> Self:
        if not self.claim.strip() or not self.answer_quote.strip():
            raise ValueError("Claim and exact answer quote must be nonblank")
        if (self.answer_start is None) != (self.answer_end is None):
            raise ValueError("Both answer offsets must be supplied together")
        if self.answer_start is not None and self.answer_end <= self.answer_start:
            raise ValueError("Answer offsets must describe a nonempty forward span")
        if len(set(self.evidence_ids)) != len(self.evidence_ids):
            raise ValueError("Evidence IDs cannot repeat")
        ids = [citation.chunk_id for citation in self.citations]
        if len(set(ids)) != len(ids):
            raise ValueError("A claim citation can be reviewed only once")
        if self.citation_reviewed and any(
            citation.supports_claim is None for citation in self.citations
        ):
            raise ValueError("A completed citation review cannot contain unscored citations")
        return self


class QualityAssessment(_StrictQualityModel):
    """Independent dimension and claim judgments, without an overall score."""

    criteria: QualityCriteria = Field(default_factory=QualityCriteria)
    behavior: AnswerBehavior | None = None
    claims_complete: bool = False
    claims: list[ClaimAssessment] = Field(default_factory=list, max_length=200)
    notes: str = Field(default="", max_length=5000)

    @model_validator(mode="after")
    def unique_claims(self) -> Self:
        ids = [claim.claim_id for claim in self.claims]
        if len(set(ids)) != len(ids):
            raise ValueError("Claim IDs must be unique")
        return self


class QualityMetric(_StrictQualityModel):
    """Normalized observed result with its actual measurement denominator."""

    value: float | None = Field(ge=0, le=1)
    numerator: float | None = Field(ge=0)
    denominator: int = Field(ge=0)
    sample_count: int = Field(ge=0)


class ReviewerAgreement(_StrictQualityModel):
    value: float | None
    paired_count: int = Field(ge=0)
    observed_agreement: float | None
    expected_agreement: float | None


class JudgeProvenance(_StrictQualityModel):
    provider: Identifier
    model: Identifier
    prompt_version: Identifier
    prompt_sha256: str = Field(pattern=r"^[a-f0-9]{64}$")
    input_sha256: str = Field(pattern=r"^[a-f0-9]{64}$")
    generated_at: datetime
    latency_ms: float = Field(ge=0)
    attempts: int = Field(ge=1, le=2)
    timeout_policy: Literal["provider_timeout"] = "provider_timeout"


class QualityJudgeResult(_StrictQualityModel):
    """AI-assisted suggestions do not constitute independent human approval."""

    assessment: QualityAssessment
    metrics: dict[str, QualityMetric]
    provenance: JudgeProvenance
    origin: Literal["AI_ASSISTED_UNVERIFIED"] = "AI_ASSISTED_UNVERIFIED"
    human_approved: Literal[False] = False
