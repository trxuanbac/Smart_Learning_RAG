"""Import every model so Alembic sees the complete business metadata."""

from app.models.user import User
from app.models.major import Major
from app.models.subject import Subject
from app.models.document import Document
from app.models.document_chunk import DocumentChunk
from app.models.conversation import Conversation
from app.models.message import Message
from app.models.message_source import MessageSource
from app.models.study_set import StudyAttempt, StudySet
from app.models.saved_citation import SavedCitation
from app.models.pinned_question import PinnedQuestion
from app.models.audit_event import AuditEvent
from app.models.class_group import ClassGroup, ClassGroupMember

__all__ = [
    "User",
    "Major",
    "Subject",
    "Document",
    "DocumentChunk",
    "Conversation",
    "Message",
    "MessageSource",
    "StudySet",
    "StudyAttempt",
    "SavedCitation",
    "PinnedQuestion",
    "AuditEvent",
    "ClassGroup",
    "ClassGroupMember",
]
