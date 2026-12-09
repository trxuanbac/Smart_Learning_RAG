"""Subject input and output with the contracted major_id field."""

from datetime import datetime
from uuid import UUID
from pydantic import BaseModel, ConfigDict, Field


class SubjectCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    major_id: UUID
    code: str = Field(min_length=1, max_length=50)
    name: str = Field(min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=10000)


class SubjectUpdate(SubjectCreate):
    """Full replacement of editable Subject fields."""


class SubjectResponse(SubjectCreate):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    created_at: datetime
    updated_at: datetime


class SubjectMemberSummary(BaseModel):
    """Public academic contact summary for lecturers assigned to a subject."""

    model_config = ConfigDict(from_attributes=True)
    id: UUID
    full_name: str
    email: str


class SubjectPolicyUpdate(BaseModel):
    """Admin or assigned-lecturer update for subject enrollment governance."""

    model_config = ConfigDict(extra="forbid")
    restricted: bool | None = None
    allow_self_enroll: bool | None = None
    lecturer_ids: list[UUID] | None = Field(default=None, max_length=200)
    student_ids: list[UUID] | None = Field(default=None, max_length=2000)


class SubjectMembershipResponse(BaseModel):
    """Per-subject RBAC state tailored to the authenticated viewer."""

    subject_id: UUID
    restricted: bool = False
    allow_self_enroll: bool = True
    enrolled: bool = False
    is_assigned_lecturer: bool = False
    can_access_content: bool = True
    can_upload_subject_docs: bool = False
    lecturer_count: int = 0
    student_count: int = 0
    lecturers: list[SubjectMemberSummary] = Field(default_factory=list)
    student_ids: list[UUID] = Field(default_factory=list)
