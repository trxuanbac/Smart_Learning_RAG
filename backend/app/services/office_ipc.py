"""Length-bounded Office jobs. No shell commands, filenames, or paths cross the socket."""
from __future__ import annotations

from contextlib import contextmanager
import json
import os
from pathlib import Path
import socket
import struct
import time

from app.core.config import Settings
from app.core.exceptions import DomainError, ServiceUnavailableError
from app.schemas.word_preview import WordPreviewPage

SOCKET = "/app/office-ipc/worker.sock"
UNAVAILABLE = "Bộ xử lý Word chưa sẵn sàng. Vui lòng thử lại sau."
INVALID = "Không thể đọc tài liệu Word. Vui lòng kiểm tra tệp gốc."


def worker_socket() -> str | None:
    default = SOCKET if os.environ.get("APP_ENV") == "production" else None
    return os.environ.get("OFFICE_WORKER_SOCKET") or default


class Channel:
    def __init__(self, connection: socket.socket, timeout: float):
        self.connection = connection
        self.deadline = time.monotonic() + timeout

    def _timeout(self) -> None:
        remaining = self.deadline - time.monotonic()
        if remaining <= 0:
            raise TimeoutError
        self.connection.settimeout(remaining)

    def send(self, data: bytes) -> None:
        self._timeout()
        self.connection.sendall(struct.pack(">I", len(data)))
        self._timeout()
        self.connection.sendall(data)

    def _read(self, size: int) -> bytes:
        data = bytearray()
        while len(data) < size:
            self._timeout()
            part = self.connection.recv(min(size - len(data), 65536))
            if not part:
                raise ConnectionError
            data.extend(part)
        return bytes(data)

    def receive(self, limit: int) -> bytes:
        size, = struct.unpack(">I", self._read(4))
        if size > limit:
            raise ValueError("Office response exceeds configured limit")
        return self._read(size)


@contextmanager
def job(address: str, operation: bytes, source: Path, timeout: float):
    try:
        with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as connection:
            connection.settimeout(timeout)
            connection.connect(address)
            wire = Channel(connection, timeout)
            wire.send(operation)
            wire.send(source.read_bytes())
            status = wire.receive(16)
            if status == b"invalid":
                raise DomainError(INVALID)
            if status != b"ok":
                raise ServiceUnavailableError(UNAVAILABLE)
            yield wire
    except (OSError, ValueError, TypeError, RecursionError) as exc:
        raise ServiceUnavailableError(UNAVAILABLE) from exc


def preview(address: str, source: Path, output: Path, settings: Settings) -> list[WordPreviewPage]:
    operation = b"docx" if source.suffix.lower() == ".docx" else b"doc"
    with job(address, operation, source, settings.word_conversion_timeout_seconds) as wire:
        metadata = json.loads(wire.receive(512 * 1024))
        if not isinstance(metadata, list) or not 1 <= len(metadata) <= settings.word_preview_max_pages:
            raise ValueError("Invalid page count")
        pages = [WordPreviewPage.model_validate(item) for item in metadata]
        budget = settings.word_preview_max_output_mb * 1024**2
        for number, page in enumerate(pages, 1):
            image = wire.receive(budget)
            if (number != page.page_number or len(image) < 24 or not image.startswith(b"\x89PNG\r\n\x1a\n")
                    or struct.unpack(">II", image[16:24]) != (page.pixel_width, page.pixel_height)):
                raise ValueError("Invalid page")
            budget -= len(image)
            with (output / f"page-{number:04d}.png").open("xb") as stream:
                stream.write(image)
        return pages
