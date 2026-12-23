"""Bounded local Office pagination into PNG pages, with no PDF intermediate."""

from __future__ import annotations

import json
import logging
import os
from pathlib import Path
import shutil
import signal
import struct
import subprocess
import tempfile
import time

from pydantic import ValidationError

from app.core.config import Settings
from app.core.exceptions import DomainError, ServiceUnavailableError
from app.services import office_ipc
from app.schemas.word_preview import WordPreviewPage
from app.services.document_converter import _SAFE_PROFILE, WordDocumentConverter, validate_word_file

logger = logging.getLogger(__name__)

# Allow the application's own entrypoint in this isolated profile. Uploaded
# document macros are independently NEVER_EXECUTE at load; active content/OLE,
# link updates and field/chart updates retain the existing restricted settings.
_PREVIEW_PROFILE = _SAFE_PROFILE.replace(
    '<prop oor:name="DisableMacrosExecution" oor:op="fuse"><value>true</value></prop>',
    '<prop oor:name="DisableMacrosExecution" oor:op="fuse"><value>false</value></prop>',
)


class WordPreviewRenderer:
    """Render validated Word copies with the real Office page-layout engine.

    This is not a Microsoft Word equivalence certificate. The host must provide
    appropriate fonts and a LibreOffice build with the Python script provider.
    Public deployments must also restrict the converter at the OS boundary.
    """

    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    def render(self, source_path: Path, output_dir: Path) -> list[WordPreviewPage]:
        """Export contiguous page PNGs into an empty private staging directory."""
        source_path, output_dir = Path(source_path), Path(output_dir)
        validate_word_file(source_path)
        if source_path.stat().st_size > self.settings.word_preview_max_input_mb * 1024**2:
            raise DomainError("Tệp Word vượt giới hạn dung lượng xem trước.")
        if output_dir.is_symlink() or not output_dir.is_dir() or any(output_dir.iterdir()):
            raise DomainError("Word preview requires an empty, regular output directory")
        if address := office_ipc.worker_socket():
            try:
                return office_ipc.preview(address, source_path, output_dir, self.settings)
            except DomainError:
                self._clean_output(output_dir)
                raise
        binary = WordDocumentConverter(self.settings.libreoffice_binary).resolve_binary()
        if binary is None:
            raise ServiceUnavailableError(
                "Bản xem phân trang Word cần LibreOffice cùng Python script provider trên máy chủ.",
            )
        created: list[Path] = []
        started = time.monotonic()
        try:
            with tempfile.TemporaryDirectory(prefix="smart-learning-rag-word-preview-") as temp:
                work = Path(temp)
                source = work / f"source{source_path.suffix.lower()}"
                shutil.copyfile(source_path, source)
                profile = work / "profile"
                scripts = profile / "user/Scripts/python"
                scripts.mkdir(parents=True, mode=0o700)
                (profile / "user/registrymodifications.xcu").write_text(_PREVIEW_PROFILE, encoding="utf-8")
                shutil.copyfile(Path(__file__).with_name("word_preview_worker.py"), scripts / "word_preview_worker.py")
                result_file = work / "result.json"
                (scripts / "job.json").write_text(json.dumps({
                    "source_path": str(source.resolve()),
                    "output_directory": str(output_dir.resolve()),
                    "result_path": str(result_file),
                    "max_pages": self.settings.word_preview_max_pages,
                    "max_output_bytes": self.settings.word_preview_max_output_mb * 1024**2,
                    "dpi": self.settings.word_preview_dpi,
                }), encoding="utf-8")
                command = [
                    str(binary), f"-env:UserInstallation={profile.as_uri()}",
                    "--headless", "--nologo", "--nodefault", "--norestore", "--nofirststartwizard",
                    "vnd.sun.star.script:word_preview_worker.py$run?language=Python&location=user",
                ]
                self._run(command, work, output_dir)
                if not result_file.is_file() or result_file.stat().st_size > 512 * 1024:
                    raise ServiceUnavailableError(
                        "Bộ dựng Word chưa sẵn sàng. Kiểm tra LibreOffice Python script provider.",
                    )
                result = json.loads(result_file.read_text(encoding="utf-8"))
                if result.get("completed") is not True:
                    if result.get("error") in {"PAGE_LIMIT", "OUTPUT_SIZE_LIMIT", "PAGE_SIZE_LIMIT", "RASTER_SIZE_LIMIT"}:
                        raise DomainError("Tài liệu Word vượt giới hạn số trang hoặc kích thước bản xem.")
                    raise DomainError("Không dựng được trang Word. Tệp có thể bị lỗi, có mật khẩu hoặc bố cục chưa được hỗ trợ.")
                pages = [WordPreviewPage.model_validate(page) for page in result["pages"]]
                if not 1 <= len(pages) <= self.settings.word_preview_max_pages:
                    raise DomainError("Invalid Word preview page count")
                created = sorted(output_dir.iterdir())
                expected = [output_dir / f"page-{number:04d}.png" for number in range(1, len(pages) + 1)]
                if created != expected:
                    raise DomainError("Word preview page files are incomplete")
                total = 0
                for number, (page, image) in enumerate(zip(pages, expected, strict=True), 1):
                    if image.is_symlink() or not image.is_file() or page.page_number != number:
                        raise DomainError("Invalid Word preview page")
                    with image.open("rb") as stream:
                        header = stream.read(24)
                    if len(header) != 24 or header[:8] != b"\x89PNG\r\n\x1a\n" or struct.unpack(">II", header[16:24]) != (page.pixel_width, page.pixel_height):
                        raise DomainError("Invalid Word preview image dimensions")
                    total += image.stat().st_size
                if total > self.settings.word_preview_max_output_mb * 1024**2:
                    raise DomainError("Word preview exceeds output size limit")
            logger.info("Word page preview completed: pages=%d duration_ms=%.1f", len(pages), (time.monotonic() - started) * 1000)
            return pages
        except (OSError, ValueError, KeyError, TypeError, ValidationError) as exc:
            self._clean_output(output_dir)
            raise DomainError("Không đọc được các trang Word đã dựng.") from exc
        except DomainError:
            self._clean_output(output_dir)
            raise

    @staticmethod
    def _clean_output(directory: Path) -> None:
        for path in directory.iterdir():
            if path.is_file() or path.is_symlink():
                path.unlink(missing_ok=True)

    def _run(self, command: list[str], work: Path, output: Path) -> None:
        """Bound process lifetime and output; never pass API settings to Office."""
        environment = {key: os.environ[key] for key in ("PATH", "SystemRoot", "WINDIR", "LANG", "LC_ALL") if key in os.environ}
        environment.update({"TMPDIR": str(work), "HOME": str(work)})
        process = subprocess.Popen(
            command, cwd=work, env=environment, stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            start_new_session=os.name == "posix",
        )
        deadline = time.monotonic() + self.settings.word_conversion_timeout_seconds
        try:
            while True:
                if sum(path.stat().st_size for path in output.iterdir() if path.is_file()) > self.settings.word_preview_max_output_mb * 1024**2:
                    raise DomainError("Word preview exceeds output size limit")
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    raise ServiceUnavailableError("Dựng trang Word quá thời gian. Hãy thử lại hoặc kiểm tra bộ dựng Office trên máy chủ.")
                try:
                    if process.wait(timeout=min(0.1, remaining)) != 0:
                        raise DomainError("Bộ dựng Word không hoàn thành.")
                    return
                except subprocess.TimeoutExpired:
                    continue
        finally:
            if process.poll() is None:
                if os.name == "posix":
                    try:
                        os.killpg(process.pid, signal.SIGKILL)
                    except ProcessLookupError:
                        pass
                else:
                    process.kill()
                process.wait(timeout=5)
