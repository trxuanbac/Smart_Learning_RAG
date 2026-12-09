"""Conversation lookup by owner."""

from uuid import UUID
from sqlalchemy import func, select
from app.core.enums import ConversationScope
from app.models.conversation import Conversation
from app.repositories.base import BaseRepository


class ConversationRepository(BaseRepository[Conversation]):
    model = Conversation

    def list_for_user(
        self,
        user_id: UUID,
        *,
        offset: int = 0,
        limit: int = 100,
        q: str | None = None,
        scope: ConversationScope | None = None,
    ) -> list[Conversation]:
        return list(
            self.session.scalars(
                self._for_user(user_id, q=q, scope=scope)
                .order_by(Conversation.updated_at.desc(), Conversation.id)
                .offset(offset)
                .limit(limit)
            )
        )

    @staticmethod
    def _for_user(user_id: UUID, *, q: str | None = None, scope: ConversationScope | None = None):
        query = select(Conversation).where(Conversation.user_id == user_id)
        if q:
            query = query.where(Conversation.title.icontains(q, autoescape=True, escape="\\"))
        if scope is not None:
            query = query.where(Conversation.scope == scope)
        return query

    def count_for_user(
        self, user_id: UUID, *, q: str | None = None, scope: ConversationScope | None = None
    ) -> int:
        return (
            self.session.scalar(
                select(func.count()).select_from(
                    self._for_user(user_id, q=q, scope=scope).subquery()
                )
            )
            or 0
        )

    def get_for_update(self, conversation_id: UUID) -> Conversation | None:
        return self.session.scalar(
            select(Conversation).where(Conversation.id == conversation_id).with_for_update()
        )
