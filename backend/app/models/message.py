"""A user or assistant message in one conversation."""

import uuid
from datetime import datetime
from typing import Any
from sqlalchemy import DateTime, Enum, ForeignKey, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column
from app.core.enums import MessageRole
from app.db.base import Base, IdentityMixin


class Message(IdentityMixin, Base):
    """Persisted user or assistant message."""

    __tablename__ = "messages"
    conversation_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("conversations.id", ondelete="CASCADE"), index=True
    )
    role: Mapped[MessageRole] = mapped_column(Enum(MessageRole, name="message_role"))
    content: Mapped[str] = mapped_column(Text)
    # Observed adapter metadata only; old messages remain explicitly unmeasured.
    generation_metadata: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    # Owner opinions stay on the existing message; they never alter answer evidence.
    feedback_rating: Mapped[str | None] = mapped_column(String(16), nullable=True)
    feedback_reason: Mapped[str | None] = mapped_column(String(32), nullable=True)
    feedback_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    feedback_updated_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
