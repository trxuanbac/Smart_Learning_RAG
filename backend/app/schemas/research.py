"""HTTP commands for research; domain questions remain EvaluationQuestion."""

from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

ResearchRunKind = Literal["RETRIEVAL", "GENERATION", "OUT_OF_SCOPE"]
RawQuestion = dict[str, str | int | None]
RubricScore = Annotated[int, Field(strict=True, ge=0, le=2)]


class ResearchDatasetCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=200)
    document_ids: list[UUID] = Field(min_length=1, max_length=20)


class ResearchQuestionsUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    questions: list[RawQuestion] = Field(max_length=1000)
    expected_revision: int = Field(ge=0)


class ResearchRunCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    dataset_id: UUID
    kind: ResearchRunKind
    experiment_ids: list[str] = Field(default_factory=list, max_length=20)
    experiment_id: str | None = Field(default=None, max_length=100)
    source_run_id: UUID | None = None
    score_threshold: float | None = Field(default=None, ge=-1, le=1, allow_inf_nan=False)


class ResearchScoreUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    correctness_score: RubricScore | None = None
    faithfulness_score: RubricScore | None = None
    citation_score: RubricScore | None = None
    notes: str = Field(default="", max_length=5000)
    expected_revision: int = Field(ge=0)
