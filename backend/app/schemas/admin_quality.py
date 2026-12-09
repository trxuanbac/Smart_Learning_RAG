"""Time-window validation for a content-free administrative aggregate."""

from datetime import datetime, timedelta, timezone
from pydantic import BaseModel, ConfigDict, Field, model_validator


class QualityWindow(BaseModel):
    model_config = ConfigDict(extra="forbid")
    start: datetime = Field(default_factory=lambda: datetime.now(timezone.utc) - timedelta(days=30))
    end: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

    @model_validator(mode="after")
    def bounded_aware_window(self) -> "QualityWindow":
        if self.start.tzinfo is None or self.end.tzinfo is None:
            raise ValueError("Thời gian phải có múi giờ.")
        if not timedelta(0) < self.end - self.start <= timedelta(days=366):
            raise ValueError("Chọn khoảng thời gian tăng dần, tối đa 366 ngày.")
        self.start = self.start.astimezone(timezone.utc)
        self.end = self.end.astimezone(timezone.utc)
        return self
