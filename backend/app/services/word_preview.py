"""Private, bounded native Word page caches, independent from document indexing.

Routes authorize and verify the original before calling this service on every
request. Only local-office PNG pages are retained; Word originals, RAG source
segments and processing states are never modified here.
"""

from __future__ import annotations

from contextlib import contextmanager
import hashlib
from itertools import islice
import json
import logging
import os
from pathlib import Path
import shutil
import struct
import tempfile
import time
from typing import Iterator, Protocol
from uuid import UUID
import zlib

from filelock import FileLock, Timeout
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from app.core.config import Settings
from app.core.exceptions import ConflictError, DomainError, NotFoundError, ServiceUnavailableError
from app.schemas.word_preview import WordPreviewPage, WordPreviewResponse
from app.services.document_converter import validate_word_file

logger = logging.getLogger(__name__)
_MIB = 1024 * 1024
_MAX_MANIFEST_BYTES = 512 * 1024
_MAX_CACHE_ENTRIES = 4096
_PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"
_STALE_MESSAGE = "Bản xem Word đã hết hạn hoặc thay đổi. Hãy mở lại tài liệu."
_INVALID_MESSAGE = "Không tạo được bản xem Word hợp lệ. Bạn vẫn có thể tải tệp gốc."


class _Renderer(Protocol):
    def render(self, source_path: Path, output_dir: Path) -> list[WordPreviewPage]: ...


class _CachedPreview(BaseModel):
    """Private cache evidence, never returned by the public metadata endpoint."""

    model_config = ConfigDict(extra="forbid")
    preview: WordPreviewResponse
    source_sha256: str = Field(pattern=r"^[0-9a-f]{64}$")
    created_at: float = Field(ge=0, allow_inf_nan=False)
    page_sha256: list[str] = Field(min_length=1, max_length=1000)
    total_bytes: int = Field(gt=0)


class WordPreviewService:
    """Render and cache authorized originals without creating a PDF or invoking RAG."""

    def __init__(self, settings: Settings, *, renderer: _Renderer | None = None) -> None:
        self.settings = settings
        self.renderer = renderer

    def manifest(self, document_id: UUID, document_name: str, source_path: Path) -> WordPreviewResponse:
        """Return checked cached metadata, or atomically publish one bounded rendering."""
        digest, preview_id = self._identity(document_id, source_path)
        root = self._prepare_root()
        target = root / document_id.hex / preview_id
        with self._cache_lock(root):
            self._prune(root)
            cached = self._reusable(target, document_id, document_name, digest, preview_id)
            if cached is not None:
                os.utime(target / "manifest.json", None)
                return cached.preview

        # Files are never removed: releasing a lock must not race a new lock inode.
        # A fixed set of stripes bounds lock-file growth across cache revisions.
        lock = root / f".entry-{int(preview_id[:2], 16) % 64:02d}.lock"
        try:
            with self._file_lock(lock):
                with self._cache_lock(root):
                    cached = self._reusable(target, document_id, document_name, digest, preview_id)
                    if cached is not None:
                        return cached.preview
                with self._file_lock(root / ".render.lock"):
                    return self._render(root, target, document_id, document_name, source_path, digest, preview_id)
        except Timeout:
            raise ServiceUnavailableError(
                "Một tài liệu Word khác đang được dựng. Vui lòng thử lại sau."
            ) from None

    def page_bytes(
        self, document_id: UUID, document_name: str, source_path: Path,
        page_number: int, preview_id: str,
    ) -> bytes:
        """Read a checked page while its cache cannot be evicted by another request."""
        digest, current_id = self._identity(document_id, source_path)
        if preview_id != current_id:
            raise ConflictError(_STALE_MESSAGE)
        root = self._prepare_root()
        target = root / document_id.hex / current_id
        with self._cache_lock(root):
            cached = self._load(target, document_id, document_name, digest, current_id)
            if cached is None:
                raise ConflictError(_STALE_MESSAGE)
            if page_number < 1 or page_number > cached.preview.page_count:
                raise NotFoundError("Không tìm thấy trang Word này.")
            page = cached.preview.pages[page_number - 1]
            try:
                data = self._read_png(target / self._filename(page_number), page)
            except (OSError, ValueError):
                raise ConflictError(_STALE_MESSAGE) from None
            if hashlib.sha256(data).hexdigest() != cached.page_sha256[page_number - 1]:
                raise ConflictError(_STALE_MESSAGE)
            os.utime(target / "manifest.json", None)
            return data

    def _identity(self, document_id: UUID, source: Path) -> tuple[str, str]:
        if not self.settings.word_preview_enabled:
            raise ServiceUnavailableError("Bản xem trang Word chưa được bật.")
        if source.suffix.lower() not in {".doc", ".docx"}:
            raise DomainError("Chỉ tài liệu DOC hoặc DOCX có bản xem Word.")
        limit = self.settings.word_preview_max_input_mb * _MIB
        try:
            if source.is_symlink() or not source.is_file() or not 0 < source.stat().st_size <= limit:
                raise DomainError("Tệp Word trống hoặc vượt giới hạn dựng bản xem.")
            digest = self._source_digest(source, limit)
        except OSError:
            raise NotFoundError("Không tìm thấy tệp Word gốc.") from None
        identity = json.dumps({
            "document_id": str(document_id), "source_sha256": digest,
            "format": "native-word-png-v1", "revision": self.settings.word_preview_renderer_revision,
            "dpi": self.settings.word_preview_dpi,
            "office": self.settings.libreoffice_binary,
            "max_pages": self.settings.word_preview_max_pages,
            "max_output_mb": self.settings.word_preview_max_output_mb,
        }, sort_keys=True, separators=(",", ":"))
        return digest, hashlib.sha256(identity.encode()).hexdigest()

    @staticmethod
    def _source_digest(path: Path, limit: int) -> str:
        digest = hashlib.sha256()
        count = 0
        with path.open("rb") as source:
            while block := source.read(64 * 1024):
                count += len(block)
                if count > limit:
                    raise DomainError("Tệp Word vượt giới hạn dựng bản xem.")
                digest.update(block)
        return digest.hexdigest()

    def _prepare_root(self) -> Path:
        root = self.settings.word_preview_directory
        try:
            if root.is_symlink():
                raise OSError("unsafe preview root")
            root.mkdir(parents=True, exist_ok=True, mode=0o700)
            if not root.is_dir():
                raise OSError("unavailable preview root")
            root.chmod(0o700)
        except OSError:
            raise ServiceUnavailableError("Kho bản xem Word hiện không khả dụng.") from None
        return root

    @staticmethod
    def _file_lock(path: Path) -> FileLock:
        if path.is_symlink():
            raise ServiceUnavailableError("Kho bản xem Word hiện không khả dụng.")
        return FileLock(path, timeout=0, mode=0o600)

    @contextmanager
    def _cache_lock(self, root: Path) -> Iterator[None]:
        try:
            # Several visible pages can arrive concurrently. Brief metadata
            # serialization must not turn healthy image requests into 503s.
            with self._file_lock(root / ".cache.lock").acquire(timeout=3):
                yield
        except Timeout:
            raise ServiceUnavailableError("Kho bản xem Word đang bận. Vui lòng thử lại.") from None

    def _render(
        self, root: Path, target: Path, document_id: UUID, document_name: str,
        source: Path, digest: str, preview_id: str,
    ) -> WordPreviewResponse:
        validate_word_file(source)
        try:
            with tempfile.TemporaryDirectory(prefix=".stage-", dir=root) as temporary:
                stage = Path(temporary)
                if self.renderer is None:
                    from app.services.word_preview_renderer import WordPreviewRenderer
                    renderer: _Renderer = WordPreviewRenderer(self.settings)
                else:
                    renderer = self.renderer
                pages = renderer.render(source, stage)
                if not pages or len(pages) > self.settings.word_preview_max_pages:
                    raise DomainError(_INVALID_MESSAGE)
                try:
                    response = WordPreviewResponse(
                        document_id=document_id, document_name=document_name,
                        preview_id=preview_id, page_count=len(pages), pages=pages,
                    )
                except ValidationError:
                    raise DomainError(_INVALID_MESSAGE) from None
                allowed = {self._filename(page.page_number) for page in pages}
                if {entry.name for entry in islice(stage.iterdir(), len(allowed) + 1)} != allowed:
                    raise DomainError(_INVALID_MESSAGE)
                hashes: list[str] = []
                total = 0
                for page in pages:
                    path = stage / self._filename(page.page_number)
                    data = self._read_png(path, page)
                    total += len(data)
                    if total > self.settings.word_preview_max_output_mb * _MIB:
                        raise DomainError("Bản xem Word vượt giới hạn dung lượng.")
                    hashes.append(hashlib.sha256(data).hexdigest())
                    path.chmod(0o600)
                if self._source_digest(source, self.settings.word_preview_max_input_mb * _MIB) != digest:
                    raise ConflictError("Tệp Word gốc đã thay đổi trong khi dựng bản xem.")
                record = _CachedPreview(
                    preview=response, source_sha256=digest, created_at=time.time(),
                    page_sha256=hashes, total_bytes=total,
                )
                metadata = record.model_dump_json().encode()
                with (stage / "manifest.json").open("xb") as destination:
                    destination.write(metadata)
                (stage / "manifest.json").chmod(0o600)
                with self._cache_lock(root):
                    self._prune(root, reserve=total + len(metadata))
                    if target.parent.is_symlink():
                        raise DomainError(_INVALID_MESSAGE)
                    target.parent.mkdir(mode=0o700, exist_ok=True)
                    if target.exists() or target.is_symlink():
                        self._remove(target)
                    stage.replace(target)
                logger.info("Native Word preview cached: pages=%d bytes=%d", len(pages), total)
                return response
        except (OSError, ValueError):
            raise DomainError(_INVALID_MESSAGE) from None

    def _load(
        self, target: Path, document_id: UUID, document_name: str, digest: str, preview_id: str,
    ) -> _CachedPreview | None:
        if not target.exists() and not target.is_symlink():
            return None
        try:
            path = target / "manifest.json"
            if (
                target.is_symlink() or target.parent.is_symlink() or not target.is_dir()
                or path.is_symlink() or not 0 < path.stat().st_size <= _MAX_MANIFEST_BYTES
            ):
                raise ValueError("invalid cache path")
            record = _CachedPreview.model_validate_json(self._read_metadata(path))
            preview = record.preview
            if (
                preview.document_id != document_id or preview.document_name != document_name
                or preview.preview_id != preview_id or record.source_sha256 != digest
                or preview.page_count > self.settings.word_preview_max_pages
                or len(record.page_sha256) != preview.page_count
                or any(len(value) != 64 or any(c not in "0123456789abcdef" for c in value)
                       for value in record.page_sha256)
                or record.total_bytes > self.settings.word_preview_max_output_mb * _MIB
                or record.created_at > time.time() + 60
            ):
                raise ValueError("invalid cache metadata")
            if time.time() - record.created_at >= self.settings.word_preview_cache_ttl_seconds:
                return None
            return record
        except (OSError, ValueError, ValidationError):
            raise ConflictError(_STALE_MESSAGE) from None

    def _reusable(
        self, target: Path, document_id: UUID, document_name: str, digest: str, preview_id: str,
    ) -> _CachedPreview | None:
        """An explicit reopen can recover a damaged cache from the checked original."""
        try:
            cached = self._load(target, document_id, document_name, digest, preview_id)
            if cached is not None:
                self._check_pages(target, cached)
            return cached
        except ConflictError:
            self._remove(target)
            return None

    @staticmethod
    def _read_metadata(path: Path) -> bytes:
        with path.open("rb") as source:
            data = source.read(_MAX_MANIFEST_BYTES + 1)
        if not data or len(data) > _MAX_MANIFEST_BYTES:
            raise ValueError("unsafe manifest size")
        return data

    def _check_pages(self, target: Path, cached: _CachedPreview) -> None:
        total = 0
        try:
            allowed = {self._filename(page.page_number) for page in cached.preview.pages} | {"manifest.json"}
            if {entry.name for entry in islice(target.iterdir(), len(allowed) + 1)} != allowed:
                raise ValueError("unexpected cache entries")
            for index, page in enumerate(cached.preview.pages):
                data = self._read_png(target / self._filename(page.page_number), page)
                total += len(data)
                if hashlib.sha256(data).hexdigest() != cached.page_sha256[index]:
                    raise ValueError("page checksum changed")
            if total != cached.total_bytes:
                raise ValueError("cache size changed")
        except (OSError, ValueError):
            raise ConflictError(_STALE_MESSAGE) from None

    def _read_png(self, path: Path, page: WordPreviewPage) -> bytes:
        if path.is_symlink() or not path.is_file():
            raise ValueError("missing page")
        limit = self.settings.word_preview_max_output_mb * _MIB
        if not 0 < path.stat().st_size <= limit:
            raise ValueError("page exceeds output bound")
        with path.open("rb") as source:
            data = source.read(limit + 1)
        if len(data) > limit or not data.startswith(_PNG_SIGNATURE) or len(data) < 45:
            raise ValueError("invalid PNG")
        if data[8:16] != b"\x00\x00\x00\x0dIHDR":
            raise ValueError("invalid PNG header")
        width, height = struct.unpack(">II", data[16:24])
        if (width, height) != (page.pixel_width, page.pixel_height) or width * height > 40_000_000:
            raise ValueError("PNG dimensions mismatch")
        position = 8
        has_pixels = False
        while position + 12 <= len(data):
            length = struct.unpack(">I", data[position:position + 4])[0]
            end = position + 12 + length
            if end > len(data):
                raise ValueError("incomplete PNG chunk")
            kind = data[position + 4:position + 8]
            payload = data[position + 8:position + 8 + length]
            checksum = struct.unpack(">I", data[position + 8 + length:end])[0]
            if zlib.crc32(kind + payload) != checksum:
                raise ValueError("invalid PNG checksum")
            has_pixels |= kind == b"IDAT" and length > 0
            if kind == b"IEND":
                if length != 0 or end != len(data) or not has_pixels:
                    raise ValueError("invalid PNG ending")
                return data
            position = end
        raise ValueError("PNG has no ending")

    @staticmethod
    def _filename(page_number: int) -> str:
        return f"page-{page_number:04d}.png"

    @staticmethod
    def _remove(path: Path) -> None:
        if path.is_symlink() or path.is_file():
            path.unlink(missing_ok=True)
        elif path.exists():
            shutil.rmtree(path)

    def _prune(self, root: Path, *, reserve: int = 0) -> None:
        """Bound private cached storage, expiring old pages and evicting oldest use first."""
        budget = self.settings.word_preview_cache_max_mb * _MIB
        if reserve > budget:
            raise DomainError("Bản xem Word vượt giới hạn kho lưu tạm.")
        entries: list[tuple[float, int, Path]] = []
        scanned = 0
        for owner in root.iterdir():
            scanned += 1
            if scanned > _MAX_CACHE_ENTRIES:
                raise ServiceUnavailableError("Kho bản xem Word cần được dọn dẹp.")
            if owner.name.startswith(".stage-"):
                # A killed office process can leave private staging files. The
                # age exceeds the maximum legitimate render duration, so active
                # renders are never removed by a cache-hit request.
                if owner.is_symlink() or time.time() - owner.stat().st_mtime > max(
                    self.settings.word_conversion_timeout_seconds * 2, 120,
                ):
                    self._remove(owner)
                continue
            if owner.name.startswith("."):
                continue
            if owner.is_symlink() or not owner.is_dir() or len(owner.name) != 32:
                raise ServiceUnavailableError("Kho bản xem Word hiện không khả dụng.")
            for cache in owner.iterdir():
                scanned += 1
                if scanned > _MAX_CACHE_ENTRIES:
                    raise ServiceUnavailableError("Kho bản xem Word cần được dọn dẹp.")
                path = cache / "manifest.json"
                try:
                    if cache.is_symlink() or not cache.is_dir() or path.is_symlink():
                        raise ValueError("unsafe cache")
                    if not 0 < path.stat().st_size <= _MAX_MANIFEST_BYTES:
                        raise ValueError("unsafe manifest size")
                    raw = json.loads(self._read_metadata(path))
                    created_at = float(raw["created_at"])
                    if not 0 <= time.time() - created_at < self.settings.word_preview_cache_ttl_seconds:
                        raise ValueError("expired cache")
                    files = list(islice(cache.iterdir(), self.settings.word_preview_max_pages + 2))
                    if len(files) > self.settings.word_preview_max_pages + 1:
                        raise ValueError("too many pages")
                    if any(entry.is_symlink() or not entry.is_file() for entry in files):
                        raise ValueError("unsafe cache entry")
                    size = sum(entry.stat().st_size for entry in files)
                    entries.append((path.stat().st_mtime, size, cache))
                except (OSError, ValueError, KeyError, TypeError):
                    self._remove(cache)
            if not any(owner.iterdir()):
                owner.rmdir()
        total = sum(entry[1] for entry in entries)
        for _, size, cache in sorted(entries):
            if total + reserve <= budget:
                break
            self._remove(cache)
            total -= size
            if not any(cache.parent.iterdir()):
                cache.parent.rmdir()
