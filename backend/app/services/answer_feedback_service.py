"""Persist owner opinions without changing answers, sources or academic labels."""

from datetime import datetime, timezone
from uuid import UUID

from app.core.enums import MessageRole
from app.core.exceptions import DomainError, NotFoundError
from app.models.message import Message
from app.models.user import User
from app.schemas.conversation import MessageFeedbackUpdate, MessageResponse
from app.services.conversation_service import ConversationService


class AnswerFeedbackService:
    """Only an authenticated conversation owner can rate its saved assistant answers."""

    def __init__(self, conversations: ConversationService) -> None:
        self.conversations = conversations

    def _message(self, conversation_id: UUID, message_id: UUID, user: User) -> Message:
        conversation = self.conversations.get(conversation_id, user)
        self.conversations.validate_scope(
            conversation.scope, conversation.document_id, conversation.subject_id, user
        )
        message = self.conversations.messages.get(message_id)
        if message is None or message.conversation_id != conversation_id:
            raise NotFoundError("Message not found in this conversation")
        if message.role != MessageRole.ASSISTANT:
            raise DomainError("Only assistant answers can receive feedback")
        return message

    def update(
        self,
        conversation_id: UUID,
        message_id: UUID,
        data: MessageFeedbackUpdate,
        user: User,
    ) -> MessageResponse:
        """Replace the one current opinion and return the unchanged answer with its sources."""
        message = self._message(conversation_id, message_id, user)
        message.feedback_rating = data.rating
        message.feedback_reason = data.reason
        message.feedback_note = data.note
        message.feedback_updated_at = datetime.now(timezone.utc)
        self.conversations.repository.session.commit()
        return self.conversations.message_response(message, user)

    def delete(self, conversation_id: UUID, message_id: UUID, user: User) -> None:
        """Remove the current opinion; repeated removals are safe."""
        message = self._message(conversation_id, message_id, user)
        message.feedback_rating = None
        message.feedback_reason = None
        message.feedback_note = None
        message.feedback_updated_at = None
        self.conversations.repository.session.commit()
