"""Private, backed-up operation allowances without additional business tables."""

from collections.abc import Callable, Iterator
from contextlib import contextmanager
from datetime import datetime, time, timedelta, timezone
import os
from pathlib import Path
import tempfile
from uuid import UUID

from filelock import FileLock, Timeout
from pydantic import ValidationError
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.exceptions import ServiceUnavailableError, UsageLimitError
from app.models.document import Document
from app.schemas.usage import UsageAllowance, UsageRecord, UsageResponse

CHAT_LIMIT_MESSAGE = "Bạn đã hết lượt hỏi trong ngày. Hãy thử lại sau khi hạn mức được đặt lại."
SUMMARY_LIMIT_MESSAGE = (
    "Bạn đã hết lượt tóm tắt trong ngày. Hãy thử lại sau khi hạn mức được đặt lại."
)
BUSY_MESSAGE = "Tài khoản đang xử lý một câu hỏi. Hãy chờ hoàn tất hoặc dừng yêu cầu hiện tại."
UPLOAD_BUSY_MESSAGE = "Tài khoản đang tải một tài liệu. Hãy chờ thao tác hiện tại hoàn tất."
DOCUMENT_LIMIT_MESSAGE = "Bạn đã đạt giới hạn số tài liệu. Hãy xóa tài liệu không còn cần thiết."
STORAGE_LIMIT_MESSAGE = "Dung lượng tài liệu của tài khoản đã đạt giới hạn. Hãy xóa bớt tài liệu."
UNAVAILABLE_MESSAGE = "Chưa kiểm tra được hạn mức sử dụng. Vui lòng thử lại sau."


class UsageService:
    """Count accepted attempts conservatively; these counters are not API billing."""

    def __init__(self, settings: Settings, *, now: Callable[[], datetime] | None = None) -> None:
        self.settings = settings
        self.now = now or (lambda: datetime.now(timezone.utc))
        self.directory = settings.upload_directory / ".usage"

    @contextmanager
    def _lock(self, user_id: UUID, purpose: str, *, wait: float = 3) -> Iterator[None]:
        try:
            # UUID-only names prevent arbitrary path construction. Refuse linked
            # state/locks rather than overwriting an unrelated private file.
            identifier = str(UUID(str(user_id)))
            if self.directory.is_symlink():
                raise OSError("Unsafe operational directory")
            self.directory.mkdir(mode=0o700, parents=True, exist_ok=True)
            lock = self.directory / f"{identifier}.{purpose}.lock"
            if lock.is_symlink():
                raise OSError("Unsafe operational lock")
            acquired = FileLock(lock, timeout=wait, mode=0o600, thread_local=False)
            acquired.acquire()
        except Timeout:
            message = UPLOAD_BUSY_MESSAGE if purpose == "upload" else BUSY_MESSAGE
            raise UsageLimitError(message, retry_after=2) from None
        except (OSError, ValueError) as error:
            raise ServiceUnavailableError(UNAVAILABLE_MESSAGE) from error
        try:
            yield
        finally:
            acquired.release()

    def _read_state(self, user_id: UUID) -> UsageRecord:
        path = self.directory / f"{user_id}.json"
        today = self.now().astimezone(timezone.utc).date()
        if path.is_symlink():
            raise OSError("Unsafe quota state")
        if not path.exists():
            return UsageRecord(
                schema_version=1,
                user_id=str(user_id),
                window_date=today,
                chat_requests=0,
                summary_requests=0,
            )
        if path.stat().st_size > 8192:
            raise ValueError("Quota state too large")
        record = UsageRecord.model_validate_json(path.read_bytes())
        if record.user_id != str(user_id) or record.summary_requests > record.chat_requests:
            raise ValueError("Quota identity or counters invalid")
        # A backwards clock must not issue another allowance for the same day.
        if record.window_date < today:
            return UsageRecord(
                schema_version=1,
                user_id=str(user_id),
                window_date=today,
                chat_requests=0,
                summary_requests=0,
            )
        return record

    def _read(self, user_id: UUID) -> UsageRecord:
        try:
            return self._read_state(user_id)
        except (OSError, ValueError, ValidationError) as error:
            raise ServiceUnavailableError(UNAVAILABLE_MESSAGE) from error

    def _write(self, user_id: UUID, record: UsageRecord) -> None:
        temporary: Path | None = None
        try:
            with tempfile.NamedTemporaryFile(
                mode="w", dir=self.directory, prefix=".usage-", delete=False
            ) as stream:
                temporary = Path(stream.name)
                stream.write(record.model_dump_json())
                stream.flush()
                os.fsync(stream.fileno())
            os.replace(temporary, self.directory / f"{user_id}.json")
        except OSError as error:
            raise ServiceUnavailableError(UNAVAILABLE_MESSAGE) from error
        finally:
            if temporary is not None:
                temporary.unlink(missing_ok=True)

    @contextmanager
    def chat_slot(self, user_id: UUID) -> Iterator[None]:
        if not self.settings.effective_usage_limits:
            yield
            return
        with self._lock(user_id, "chat", wait=0):
            yield

    @contextmanager
    def upload_slot(self, user_id: UUID) -> Iterator[None]:
        # Content reuse also requires serialization when account quotas are off.
        with self._lock(user_id, "upload", wait=0):
            yield

    def reserve_chat(self, user_id: UUID, *, summary: bool) -> None:
        """Reserve only after authorization, before any retrieval/provider work."""
        if not self.settings.effective_usage_limits:
            return
        with self._lock(user_id, "counters"):
            record = self._read(user_id)
            resets_at = datetime.combine(
                record.window_date + timedelta(days=1), time.min, timezone.utc
            )
            retry = int((resets_at - self.now().astimezone(timezone.utc)).total_seconds())
            if (
                self.settings.usage_daily_chat_limit
                and record.chat_requests >= self.settings.usage_daily_chat_limit
            ):
                raise UsageLimitError(CHAT_LIMIT_MESSAGE, retry)
            if (
                summary
                and self.settings.usage_daily_summary_limit
                and record.summary_requests >= self.settings.usage_daily_summary_limit
            ):
                raise UsageLimitError(SUMMARY_LIMIT_MESSAGE, retry)
            record.chat_requests += 1
            record.summary_requests += int(summary)
            self._write(user_id, record)

    @staticmethod
    def _owned(session: Session, user_id: UUID) -> tuple[int, int]:
        row = session.execute(
            select(func.count(Document.id), func.coalesce(func.sum(Document.file_size), 0)).where(
                Document.uploader_id == user_id
            )
        ).one()
        return int(row[0]), int(row[1])

    def upload_room(self, session: Session, user_id: UUID) -> int | None:
        """Call under upload_slot; count all owned records, including failed PDFs."""
        if not self.settings.effective_usage_limits:
            return None
        count, used_bytes = self._owned(session, user_id)
        if self.settings.usage_max_documents and count >= self.settings.usage_max_documents:
            raise UsageLimitError(DOCUMENT_LIMIT_MESSAGE)
        maximum = self.settings.usage_max_storage_mb * 1024 * 1024
        if maximum and used_bytes >= maximum:
            raise UsageLimitError(STORAGE_LIMIT_MESSAGE)
        return maximum - used_bytes if maximum else None

    @staticmethod
    def _allowance(used: int, limit: int) -> UsageAllowance:
        return UsageAllowance(
            used=used, limit=limit or None, remaining=max(0, limit - used) if limit else None
        )

    def snapshot(self, session: Session, user_id: UUID) -> UsageResponse:
        """Expose only the authenticated account; no administrator lookup bypass."""
        enabled = self.settings.effective_usage_limits
        if enabled:
            with self._lock(user_id, "counters"):
                record = self._read(user_id)
        else:
            record = UsageRecord(
                schema_version=1,
                user_id=str(user_id),
                window_date=self.now().astimezone(timezone.utc).date(),
                chat_requests=0,
                summary_requests=0,
            )
        documents, storage = self._owned(session, user_id)
        return UsageResponse(
            enabled=enabled,
            window_date=record.window_date,
            resets_at=datetime.combine(
                record.window_date + timedelta(days=1), time.min, timezone.utc
            ),
            chats=self._allowance(
                record.chat_requests, self.settings.usage_daily_chat_limit if enabled else 0
            ),
            summaries=self._allowance(
                record.summary_requests, self.settings.usage_daily_summary_limit if enabled else 0
            ),
            documents=self._allowance(
                documents, self.settings.usage_max_documents if enabled else 0
            ),
            storage_bytes=self._allowance(
                storage, self.settings.usage_max_storage_mb * 1024 * 1024 if enabled else 0
            ),
        )
