"""Shared exceptions independent of the HTTP transport."""


class ApplicationError(Exception):
    """Base exception for application-owned failures."""


class ConfigurationError(ApplicationError):
    """Raised when environment configuration prevents application startup."""


class DocumentLoadError(ApplicationError):
    """Raised when a document path cannot be accepted or loaded."""


class PDFReadError(DocumentLoadError):
    """Raised when PDF content cannot be opened or its pages cannot be read."""


class EmbeddingError(ApplicationError):
    """Raised when an embedding model cannot load or produce valid vectors."""


class VectorStoreError(ApplicationError):
    """Raised when vector storage or retrieval fails behind the store abstraction."""


class DocumentIndexingError(ApplicationError):
    """Raised when a document has no indexable text or pipeline outputs disagree."""


class EvaluationDatasetError(ApplicationError):
    """Raised when an evaluation CSV cannot be read or violates the dataset schema."""


class RetrievalEvaluationError(ApplicationError):
    """Raised when retrieval evaluation or report export fails."""


class LLMError(ApplicationError):
    """Raised when the language provider fails or returns no usable answer."""


class MissingSourceCitationsError(LLMError):
    """A generated answer omitted all required source links and may be regenerated."""


class DomainError(ApplicationError):
    """A safe public error message with an intentional HTTP status."""
    status_code = 400


class UnauthorizedError(DomainError):
    status_code = 401


class ForbiddenError(DomainError):
    status_code = 403


class NotFoundError(DomainError):
    status_code = 404


class ConflictError(DomainError):
    status_code = 409


class ServiceUnavailableError(DomainError):
    """A configured external service is temporarily unavailable or disabled."""

    status_code = 503


class UsageLimitError(DomainError):
    """A safe operation allowance rejection before expensive work begins."""

    status_code = 429

    def __init__(self, message: str, retry_after: int = 60) -> None:
        super().__init__(message)
        self.retry_after = max(1, min(retry_after, 86400))
