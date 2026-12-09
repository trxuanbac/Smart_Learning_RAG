"""Ordered message persistence within conversations."""

from uuid import UUID
from sqlalchemy import func, select
from app.core.enums import MessageRole
from app.models.message import Message
from app.repositories.base import BaseRepository


class MessageRepository(BaseRepository[Message]):
    model = Message

    def recent_user_questions(
        self, conversation_id: UUID, *, limit: int, max_characters: int
    ) -> list[str]:
        """Load bounded USER text, newest first; caller must authorize the scope."""
        if limit <= 0 or max_characters <= 0:
            return []
        rows = self.session.scalars(
            select(func.substr(Message.content, 1, max_characters))
            .where(
                Message.conversation_id == conversation_id,
                Message.role == MessageRole.USER,
            )
            .order_by(Message.created_at.desc(), Message.id.desc())
            .limit(limit)
        )
        questions: list[str] = []
        remaining = max_characters
        for content in rows:
            text = content[:remaining]
            if text:
                questions.append(text)
                remaining -= len(text)
            if remaining <= 0:
                break
        return questions

    def list_for_conversation(self, conversation_id: UUID) -> list[Message]:
        return list(
            self.session.scalars(
                select(Message)
                .where(Message.conversation_id == conversation_id)
                .order_by(Message.created_at, Message.id)
            )
        )
