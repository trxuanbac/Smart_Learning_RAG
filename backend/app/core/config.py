"""Typed environment configuration for the backend foundation."""

from functools import lru_cache
from pathlib import Path
from typing import Annotated, Literal

from pydantic import (
    Field,
    SecretStr,
    StringConstraints,
    ValidationError,
    field_validator,
    model_validator,
)
from pydantic_settings import BaseSettings, SettingsConfigDict

from app.core.exceptions import ConfigurationError

BACKEND_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    """Load backend/.env and environment values while enforcing the API contract."""

    model_config = SettingsConfigDict(
        env_file=BACKEND_DIR / ".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
        frozen=True,
    )

    app_name: str = Field(default="smart-learning-rag", min_length=1)
    app_env: Literal["development", "test", "production"] = "development"
    api_v1_prefix: Literal["/api/v1"] = "/api/v1"
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"] = "INFO"
    embedding_model_name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)] = (
        "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"
    )
    embedding_batch_size: int = Field(default=32, gt=0)
    embedding_cache_dir: Path = BACKEND_DIR / "data" / "embedding_models"
    chroma_persist_directory: Path = BACKEND_DIR / "data" / "chroma"
    llm_provider: Literal["openai", "gemini"] = "openai"
    openai_api_key: SecretStr = SecretStr("")
    gemini_api_key: SecretStr = SecretStr("")
    gemini_thinking_level: Literal["low", "medium", "high"] | None = None
    llm_model_name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)] = (
        "gpt-4.1-mini"
    )
    llm_timeout_seconds: float = Field(default=45.0, gt=0)
    llm_max_retries: int = Field(default=2, ge=0, le=5)
    llm_max_output_tokens: int = Field(default=1024, ge=1, le=8192)
    # Separate opt-in judging never changes the answer-generation configuration.
    quality_judge_enabled: bool = False
    quality_judge_max_invalid_retries: int = Field(default=1, ge=0, le=1)
    quality_judge_timeout_seconds: float = Field(default=45.0, gt=0, le=120)
    quality_judge_max_output_tokens: int = Field(default=4096, ge=512, le=8192)
    rag_chunk_size: int = Field(default=500, gt=0, le=10000)
    rag_chunk_overlap: int = Field(default=100, ge=0)
    rag_top_k: int = Field(default=5, ge=1, le=20)
    rag_score_threshold: float = Field(default=0.3, ge=-1, le=1, allow_inf_nan=False)
    rag_max_context_characters: int = Field(default=20000, gt=0, le=100000)
    rag_max_question_characters: int = Field(default=10000, gt=0, le=10000)
    rag_candidate_multiplier: int = Field(default=3, ge=1, le=5)
    rag_summary_max_chunks: int = Field(default=1000, ge=1, le=5000)
    rag_summary_max_characters: int = Field(default=40000, ge=1000, le=100000)
    rag_summary_max_sources: int = Field(default=30, ge=1, le=30)
    rag_summary_max_total_characters: int = Field(default=200000, ge=1000, le=1000000)
    rag_summary_batch_characters: int = Field(default=12000, ge=500, le=40000)
    rag_summary_max_batches: int = Field(default=20, ge=1, le=100)
    rag_summary_max_output_characters: int = Field(default=12000, ge=1000, le=40000)
    rag_followup_enabled: bool = True
    rag_history_max_questions: int = Field(default=3, ge=1, le=10)
    rag_history_max_characters: int = Field(default=2000, ge=100, le=10000)
    rag_hybrid_enabled: bool = False
    rag_lexical_max_chunks: int = Field(default=5000, ge=1, le=100000)
    rag_reranker_enabled: bool = False
    rag_reranker_model_name: str = Field(default="", max_length=512)
    rag_heading_context_enabled: bool = False
    rag_streaming_enabled: bool = True
    rag_require_citations: bool = False
    # Opt-in recovery; 0 preserves historical generation/research behavior.
    rag_citation_repair_attempts: int = Field(default=0, ge=0, le=1)
    ocr_enabled: bool = False
    ocr_languages: str = Field(
        default="vie+eng",
        min_length=1,
        max_length=100,
        pattern=r"^[A-Za-z0-9_]+(?:\+[A-Za-z0-9_]+)*$",
    )
    ocr_tessdata_directory: Path = BACKEND_DIR / "data" / "ocr"
    ocr_dpi: int = Field(default=200, ge=72, le=400)
    ocr_max_pages: int = Field(default=200, ge=1, le=1000)
    database_url: str = Field(
        default="postgresql+psycopg://smart_learning_rag@localhost:5432/smart_learning_rag",
        repr=False,
    )
    jwt_secret_key: SecretStr = SecretStr("")
    jwt_algorithm: Literal["HS256"] = "HS256"
    jwt_access_token_expire_minutes: int = Field(default=60, gt=0, le=10080)
    google_client_id: str = Field(default="", max_length=255)
    smtp_host: str = Field(default="", max_length=255)
    smtp_port: int = Field(default=587, ge=1, le=65535)
    smtp_username: str = Field(default="", max_length=255)
    smtp_password: SecretStr = SecretStr("")
    smtp_from_email: str = Field(default="", max_length=255)
    smtp_starttls: bool = True
    smtp_ssl: bool = False
    smtp_timeout_seconds: float = Field(default=10.0, gt=0, le=30)
    frontend_base_url: str = "http://localhost:5173"
    password_reset_token_minutes: int = Field(default=30, ge=5, le=120)
    password_reset_cooldown_seconds: int = Field(default=60, ge=30, le=3600)
    email_verification_enabled: bool = False
    email_verification_required: bool = False
    email_verification_token_minutes: int = Field(default=30, ge=5, le=120)
    email_verification_cooldown_seconds: int = Field(default=60, ge=30, le=3600)
    auth_login_throttle_enabled: bool | None = None
    auth_login_max_attempts: int = Field(default=10, ge=3, le=100)
    auth_login_ip_max_attempts: int = Field(default=50, ge=5, le=1000)
    auth_login_window_seconds: int = Field(default=300, ge=30, le=3600)
    auth_login_throttle_directory: Path = BACKEND_DIR / "data" / "auth_limits"
    usage_limits_enabled: bool | None = None
    usage_daily_chat_limit: int = Field(default=100, ge=0, le=100000)
    usage_daily_summary_limit: int = Field(default=10, ge=0, le=10000)
    usage_max_documents: int = Field(default=50, ge=0, le=10000)
    usage_max_storage_mb: int = Field(default=200, ge=0, le=100000)
    upload_directory: Path = BACKEND_DIR / "data" / "uploads"
    research_storage_path: Path = BACKEND_DIR / "data" / "research" / "runtime"
    max_upload_size_mb: int = Field(default=20, gt=0, le=200)
    word_conversion_enabled: bool = True
    # Direct original Word uploads; legacy conversion option remains for compatibility.
    word_documents_enabled: bool = True
    libreoffice_binary: str = Field(default="", max_length=2048)
    word_conversion_timeout_seconds: int = Field(default=60, ge=5, le=120)
    # Native office page images; originals and Word RAG source segments remain unchanged.
    word_preview_enabled: bool = True
    word_preview_directory: Path = BACKEND_DIR / "data" / "word_previews"
    word_preview_max_input_mb: int = Field(default=25, ge=1, le=200)
    word_preview_max_pages: int = Field(default=200, ge=1, le=1000)
    word_preview_max_output_mb: int = Field(default=100, ge=1, le=500)
    word_preview_cache_ttl_seconds: int = Field(default=86400, ge=60, le=604800)
    word_preview_cache_max_mb: int = Field(default=500, ge=1, le=10000)
    word_preview_dpi: int = Field(default=144, ge=72, le=200)
    word_preview_renderer_revision: str = Field(
        default="1",
        min_length=1,
        max_length=100,
        pattern=r"^[A-Za-z0-9_.-]+$",
    )
    # Unset preserves synchronous test/direct-client behavior and enables the
    # durable queue for development and production applications.
    document_processing_enabled: bool | None = None
    document_processing_poll_seconds: float = Field(default=1.0, gt=0, le=60)
    document_processing_shutdown_seconds: float = Field(default=30.0, ge=0, le=60)
    cors_origins: list[str] = ["http://localhost:5173", "http://127.0.0.1:5173"]
    dev_seed_password: SecretStr = SecretStr("")

    @property
    def effective_auth_login_throttle(self) -> bool:
        return (
            self.auth_login_throttle_enabled
            if self.auth_login_throttle_enabled is not None
            else self.app_env != "test"
        )

    @property
    def effective_usage_limits(self) -> bool:
        """Enable runtime protection by default; isolated tests opt in explicitly."""
        return (
            self.usage_limits_enabled
            if self.usage_limits_enabled is not None
            else self.app_env != "test"
        )

    @field_validator("smtp_host", "smtp_username", "smtp_from_email")
    @classmethod
    def validate_mail_header_values(cls, value: str) -> str:
        """Reject control characters before values reach an SMTP envelope/header."""
        if any(ord(character) < 32 or ord(character) == 127 for character in value):
            raise ValueError("SMTP settings must not contain control characters")
        return value.strip()

    @field_validator("smtp_from_email")
    @classmethod
    def validate_sender_email(cls, value: str) -> str:
        if value:
            from pydantic import EmailStr, TypeAdapter

            return str(TypeAdapter(EmailStr).validate_python(value))
        return value

    @field_validator("frontend_base_url")
    @classmethod
    def validate_frontend_origin(cls, value: str) -> str:
        """Use a configured origin, never a request Host header, for reset links."""
        from urllib.parse import urlsplit

        value = value.rstrip("/")
        parsed = urlsplit(value)
        if (
            parsed.scheme not in {"http", "https"}
            or not parsed.hostname
            or parsed.username
            or parsed.password
            or parsed.path
            or parsed.query
            or parsed.fragment
            or any(ord(character) < 33 for character in value)
        ):
            raise ValueError(
                "FRONTEND_BASE_URL must be an HTTP(S) origin without credentials/path/query"
            )
        return value

    @model_validator(mode="after")
    def validate_smtp_modes(self) -> "Settings":
        if self.email_verification_required and not (
            self.email_verification_enabled and self.smtp_host and self.smtp_from_email
        ):
            raise ValueError("Required email verification needs enabled SMTP delivery")
        if self.smtp_starttls and self.smtp_ssl:
            raise ValueError("Choose SMTP_STARTTLS or SMTP_SSL, not both")
        return self

    @field_validator("google_client_id")
    @classmethod
    def validate_google_client_id(cls, value: str) -> str:
        """Accept a Web OAuth client ID, never an API key or client secret."""
        import re

        value = value.strip()
        if value and not re.fullmatch(r"[A-Za-z0-9_-]+\.apps\.googleusercontent\.com", value):
            raise ValueError("GOOGLE_CLIENT_ID must be a Google OAuth Web client ID")
        return value

    @model_validator(mode="after")
    def validate_google_origins(self) -> "Settings":
        if self.google_client_id and (not self.cors_origins or "*" in self.cors_origins):
            raise ValueError("Google sign-in requires explicit CORS_ORIGINS")
        return self

    @property
    def background_document_processing(self) -> bool:
        if self.document_processing_enabled is not None:
            return self.document_processing_enabled
        return self.app_env != "test"

    @model_validator(mode="after")
    def validate_chunk_overlap(self) -> "Settings":
        """Reject configurations that cannot advance the chunking window."""
        if self.rag_chunk_overlap >= self.rag_chunk_size:
            raise ValueError("RAG_CHUNK_OVERLAP must be less than RAG_CHUNK_SIZE")
        return self

    def validate_production(self) -> None:
        """Fail startup for unsafe production settings without exposing values."""
        if self.app_env != "production":
            return
        from sqlalchemy.engine import make_url

        url = make_url(self.database_url)
        if (
            url.get_backend_name() != "postgresql"
            or not url.password
            or url.password == "change-me"
        ):
            raise ConfigurationError("Production requires PostgreSQL credentials in DATABASE_URL")
        if len(self.jwt_secret_key.get_secret_value()) < 32:
            raise ConfigurationError("Production requires JWT_SECRET_KEY of at least 32 characters")
        if not self.cors_origins or any(
            origin == "*" or not origin.startswith("https://") for origin in self.cors_origins
        ):
            raise ConfigurationError("Production requires explicit HTTPS CORS_ORIGINS")
        if self.dev_seed_password.get_secret_value():
            raise ConfigurationError("DEV_SEED_PASSWORD must be empty in production")
        mail_requested = any((
            self.email_verification_enabled, self.smtp_host, self.smtp_from_email,
            self.smtp_username, self.smtp_password.get_secret_value(),
        ))
        if mail_requested and (
            not self.smtp_host.strip() or not self.smtp_from_email.strip()
            or bool(self.smtp_username) != bool(self.smtp_password.get_secret_value())
        ):
            raise ConfigurationError("Production email needs SMTP host, sender and paired credentials")
        if self.smtp_host and (
            not (self.smtp_starttls or self.smtp_ssl)
            or not self.frontend_base_url.startswith("https://")
            or self.frontend_base_url not in self.cors_origins
        ):
            raise ConfigurationError(
                "Production recovery requires SMTP TLS and a trusted HTTPS frontend origin"
            )

    @field_validator("upload_directory")
    @classmethod
    def resolve_upload_directory(cls, value: Path) -> Path:
        return value if value.is_absolute() else BACKEND_DIR / value

    @field_validator("word_preview_directory")
    @classmethod
    def resolve_word_preview_directory(cls, value: Path) -> Path:
        """Keep private native previews outside originals and independent of cwd."""
        return value if value.is_absolute() else BACKEND_DIR / value

    @field_validator("ocr_tessdata_directory")
    @classmethod
    def resolve_ocr_directory(cls, value: Path) -> Path:
        """Anchor OCR resources independently from the process working directory."""
        return value if value.is_absolute() else BACKEND_DIR / value

    @field_validator("gemini_thinking_level", mode="before")
    @classmethod
    def empty_thinking_level_is_unset(cls, value: object) -> object:
        """Allow an empty optional Compose environment value to use model defaults."""
        return None if isinstance(value, str) and not value.strip() else value

    @field_validator("research_storage_path")
    @classmethod
    def resolve_research_storage_path(cls, value: Path) -> Path:
        """Anchor private persisted datasets/jobs to the backend directory."""
        return value if value.is_absolute() else BACKEND_DIR / value

    @field_validator("embedding_cache_dir")
    @classmethod
    def resolve_embedding_cache_dir(cls, value: Path) -> Path:
        """Anchor relative model cache paths to backend, independently of cwd."""
        return value if value.is_absolute() else BACKEND_DIR / value

    @field_validator("chroma_persist_directory")
    @classmethod
    def resolve_chroma_persist_directory(cls, value: Path) -> Path:
        """Keep relative Chroma storage paths anchored to backend."""
        return value if value.is_absolute() else BACKEND_DIR / value


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Load settings once, reporting invalid field names without exposing values."""
    try:
        return Settings()
    except ValidationError as exc:
        fields = ", ".join(
            ".".join(str(part) for part in error["loc"])
            for error in exc.errors(include_input=False, include_url=False)
        )
        raise ConfigurationError(f"Invalid environment configuration: {fields}") from None
