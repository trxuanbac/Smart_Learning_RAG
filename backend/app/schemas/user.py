"""Admin-only account mutation schemas."""

from pydantic import BaseModel, ConfigDict, StrictBool
from app.core.enums import UserRole


class UserRoleUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    role: UserRole


class UserStatusUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    is_active: StrictBool
