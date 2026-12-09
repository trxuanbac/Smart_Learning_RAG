"""Own-account operation allowances; no credentials, billing or foreign users."""

from datetime import date, datetime
from pydantic import BaseModel, ConfigDict, Field


class UsageRecord(BaseModel):
    """Private durable counters validated before every atomic reservation."""

    model_config = ConfigDict(extra="forbid")
    schema_version: int = Field(ge=1, le=1, strict=True)
    user_id: str
    window_date: date
    chat_requests: int = Field(ge=0, le=2147483647, strict=True)
    summary_requests: int = Field(ge=0, le=2147483647, strict=True)


class UsageAllowance(BaseModel):
    used: int = Field(ge=0)
    limit: int | None = Field(default=None, ge=1)
    remaining: int | None = Field(default=None, ge=0)


class UsageResponse(BaseModel):
    enabled: bool
    window_date: date
    resets_at: datetime
    chats: UsageAllowance
    summaries: UsageAllowance
    documents: UsageAllowance
    storage_bytes: UsageAllowance
    counting_policy: str = "ACCEPTED_ATTEMPTS_INCLUDING_FAILURES"
