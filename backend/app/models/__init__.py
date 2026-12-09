"""Import all eight models so Alembic sees the complete business metadata."""

from app.models.user import User
from app.models.major import Major
from app.models.subject import Subject
from app.models.document import Document
from app.models.document_chunk import DocumentChunk
from app.models.conversation import Conversation
from app.models.message import Message
from app.models.message_source import MessageSource

__all__ = [
    "User",
    "Major",
    "Subject",
    "Document",
    "DocumentChunk",
    "Conversation",
    "Message",
    "MessageSource",
]
