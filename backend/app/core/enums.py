"""Fixed PROJECT CONTRACT enum values shared by API and persistence."""

from enum import StrEnum


class UserRole(StrEnum):
    ADMIN = "ADMIN"
    LECTURER = "LECTURER"
    STUDENT = "STUDENT"


class DocumentVisibility(StrEnum):
    PRIVATE = "PRIVATE"
    SUBJECT = "SUBJECT"
    PUBLIC = "PUBLIC"


class DocumentProcessingStatus(StrEnum):
    UPLOADED = "UPLOADED"
    PROCESSING = "PROCESSING"
    READY = "READY"
    FAILED = "FAILED"


class ConversationScope(StrEnum):
    DOCUMENT = "DOCUMENT"
    SUBJECT = "SUBJECT"
    PRIVATE_DOCUMENT = "PRIVATE_DOCUMENT"


class MessageRole(StrEnum):
    USER = "USER"
    ASSISTANT = "ASSISTANT"
