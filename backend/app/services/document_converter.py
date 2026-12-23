"""Bounded Word validation and isolated local LibreOffice adapters.

Direct Word indexing uses UTF-8 text extraction for legacy DOC files. DOCX is
read natively by WordDocumentLoader. The historical convert_to_pdf interface is
retained for compatibility and is not part of the direct Word upload pipeline.
The profile below disables active content and link updates. It is not an OS
sandbox: public deployments must also restrict the converter's filesystem and
network access at the container or operating-system boundary.
"""

from __future__ import annotations

import logging
import math
import os
from pathlib import Path, PurePosixPath
import shutil
import signal
import subprocess
import tempfile
import time
import xml.etree.ElementTree as ET
import zipfile

from filelock import FileLock, Timeout
import pymupdf

from app.core.exceptions import DomainError, ServiceUnavailableError
from app.services import office_ipc

logger = logging.getLogger(__name__)

_OLE_SIGNATURE = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"
_MAX_INPUT_BYTES = 200 * 1024 * 1024
_MAX_EXPANDED_BYTES = 256 * 1024 * 1024
_MAX_XML_BYTES = 16 * 1024 * 1024
_MAX_ARCHIVE_PARTS = 5000
_MAIN_CONTENT_TYPE = (
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"
)
_WORD_NAMESPACES = {
    "http://schemas.openxmlformats.org/wordprocessingml/2006/main",
    "http://purl.oclc.org/ooxml/wordprocessingml/main",
}
_SAFE_PROFILE = """<?xml version="1.0" encoding="UTF-8"?>
<oor:items xmlns:oor="http://openoffice.org/2001/registry">
 <item oor:path="/org.openoffice.Office.Common/Security/Scripting">
  <prop oor:name="DisableMacrosExecution" oor:op="fuse"><value>true</value></prop>
  <prop oor:name="DisableActiveContent" oor:op="fuse"><value>true</value></prop>
  <prop oor:name="DisableOLEAutomation" oor:op="fuse"><value>true</value></prop>
  <prop oor:name="MacroSecurityLevel" oor:op="fuse"><value>3</value></prop>
  <prop oor:name="BlockUntrustedRefererLinks" oor:op="fuse"><value>true</value></prop>
 </item>
 <item oor:path="/org.openoffice.Office.Writer/Content/Update">
  <prop oor:name="Link" oor:op="fuse"><value>2</value></prop>
  <prop oor:name="Field" oor:op="fuse"><value>false</value></prop>
  <prop oor:name="Chart" oor:op="fuse"><value>false</value></prop>
 </item>
</oor:items>
"""


def validate_word_file(source_path: Path) -> None:
    """Validate bounded Word content before accepting an upload or starting office."""
    WordDocumentConverter._validate_source(Path(source_path))


class WordDocumentConverter:
    """Provide bounded office adapters while retaining the existing public interface."""

    def __init__(
        self,
        soffice_path: str = "",
        timeout_seconds: float = 60.0,
        max_output_size_bytes: int = 40 * 1024 * 1024,
    ) -> None:
        if not math.isfinite(timeout_seconds) or timeout_seconds <= 0:
            raise ValueError("Word conversion timeout must be positive and finite")
        if max_output_size_bytes <= 0:
            raise ValueError("Word conversion output size must be positive")
        self.soffice_path = soffice_path.strip()
        self.timeout_seconds = timeout_seconds
        self.max_output_size_bytes = max_output_size_bytes

    def resolve_binary(self) -> Path | None:
        """Find configured, PATH, or standard portable/macOS LibreOffice binaries."""
        if self.soffice_path:
            configured = shutil.which(self.soffice_path)
            path = Path(configured or self.soffice_path).expanduser()
            return path.resolve() if path.is_file() and os.access(path, os.X_OK) else None
        for name in ("soffice", "libreoffice"):
            if binary := shutil.which(name):
                return Path(binary).resolve()
        backend = Path(__file__).resolve().parents[2]
        for path in (
            backend / "data/tools/LibreOffice.app/Contents/MacOS/soffice",
            Path("/Applications/LibreOffice.app/Contents/MacOS/soffice"),
            Path(os.environ.get("PROGRAMFILES", "C:/Program Files"))
            / "LibreOffice/program/soffice.exe",
        ):
            if path.is_file() and os.access(path, os.X_OK):
                return path.resolve()
        return None

    def convert_to_pdf(self, source_path: Path, output_path: Path) -> Path:
        """Create a validated PDF, leaving the Word source and prior targets intact."""
        source_path, output_path = Path(source_path), Path(output_path)
        self._validate_source(source_path)
        if output_path.suffix.lower() != ".pdf" or output_path.exists() or output_path.is_symlink():
            raise DomainError("Word conversion requires a new PDF destination")
        if not output_path.parent.is_dir():
            raise DomainError("Word conversion destination directory is unavailable")
        if office_ipc.worker_socket():
            raise ServiceUnavailableError("Legacy PDF conversion is disabled in isolated mode")
        binary = self.resolve_binary()
        if binary is None:
            raise ServiceUnavailableError(
                "Word upload requires LibreOffice. Install LibreOffice or upload a PDF instead."
            )
        created = False
        started = time.monotonic()
        try:
            with tempfile.TemporaryDirectory(prefix="smart-learning-rag-word-") as temp:
                directory = Path(temp)
                profile = directory / "profile"
                (profile / "user").mkdir(parents=True)
                (profile / "user/registrymodifications.xcu").write_text(
                    _SAFE_PROFILE, encoding="utf-8"
                )
                source_copy = directory / f"input{source_path.suffix.lower()}"
                shutil.copyfile(source_path, source_copy)
                converted = directory / "input.pdf"
                input_filter = (
                    "MS Word 97" if source_path.suffix.lower() == ".doc"
                    else "Office Open XML Text"
                )
                command = [
                    str(binary), f"-env:UserInstallation={profile.as_uri()}",
                    "--headless", "--nologo", "--nodefault", "--norestore",
                    "--nofirststartwizard", f"--infilter={input_filter}",
                    "--convert-to", "pdf:writer_pdf_Export", "--outdir", str(directory),
                    str(source_copy),
                ]
                self._run(command, directory, converted)
                pages = self._validate_pdf(converted)
                with output_path.open("xb") as target:
                    created = True
                    with converted.open("rb") as rendered:
                        shutil.copyfileobj(rendered, target, length=64 * 1024)
            logger.info(
                "Word conversion completed: pages=%s bytes=%s duration_ms=%.1f",
                pages, output_path.stat().st_size, (time.monotonic() - started) * 1000,
            )
            return output_path
        except DomainError:
            if created:
                output_path.unlink(missing_ok=True)
            raise
        except (OSError, ValueError) as exc:
            if created:
                output_path.unlink(missing_ok=True)
            logger.warning("Word conversion failed: %s", type(exc).__name__)
            raise DomainError("Word document could not be converted to PDF") from exc

    def extract_text(self, source_path: Path) -> str:
        """Read a legacy DOC through bounded UTF-8 text export, never a PDF.

        DOCX uses the native XML reader in WordDocumentLoader. This method keeps
        the existing process/profile protections for Word's binary DOC format.
        Only temporary text is created; the original file remains untouched.
        """
        source_path = Path(source_path)
        self._validate_source(source_path)
        if source_path.suffix.lower() != ".doc":
            raise DomainError("Word text extraction expects a legacy DOC file")
        if address := office_ipc.worker_socket():
            with office_ipc.job(address, b"text", source_path, self.timeout_seconds) as wire:
                return wire.receive(self.max_output_size_bytes).decode("utf-8-sig")
        binary = self.resolve_binary()
        if binary is None:
            raise ServiceUnavailableError(
                "Reading legacy DOC requires LibreOffice. Install LibreOffice or use DOCX."
            )
        user_id = str(os.getuid()) if hasattr(os, "getuid") else "user"
        lock_directory = Path(tempfile.gettempdir()) / f"smart-learning-rag-word-text-{user_id}"
        lock_directory.mkdir(mode=0o700, exist_ok=True)
        if lock_directory.is_symlink() or not lock_directory.is_dir():
            raise DomainError("Word text extraction lock is unavailable")
        if hasattr(os, "getuid") and lock_directory.stat().st_uid != os.getuid():
            raise DomainError("Word text extraction lock is unavailable")
        started = time.monotonic()
        try:
            with FileLock(lock_directory / "extract.lock", timeout=0, mode=0o600), \
                    tempfile.TemporaryDirectory(prefix="smart-learning-rag-word-text-") as temp:
                directory = Path(temp)
                profile = directory / "profile"
                (profile / "user").mkdir(parents=True)
                (profile / "user/registrymodifications.xcu").write_text(
                    _SAFE_PROFILE, encoding="utf-8"
                )
                source_copy = directory / "input.doc"
                shutil.copyfile(source_path, source_copy)
                text_path = directory / "input.txt"
                command = [
                    str(binary), f"-env:UserInstallation={profile.as_uri()}",
                    "--headless", "--nologo", "--nodefault", "--norestore",
                    "--nofirststartwizard", "--infilter=MS Word 97",
                    "--convert-to", "txt:Text (encoded):UTF8", "--outdir", str(directory),
                    str(source_copy),
                ]
                self._run(command, directory, text_path, text_output=True)
                if not text_path.is_file() or text_path.is_symlink():
                    raise DomainError("Word document text could not be read")
                if text_path.stat().st_size > self.max_output_size_bytes:
                    raise DomainError("Word extracted text exceeds the size limit")
                text = text_path.read_text(encoding="utf-8-sig")
            logger.info(
                "Word text extraction completed: characters=%d duration_ms=%.1f",
                len(text), (time.monotonic() - started) * 1000,
            )
            return text
        except Timeout as exc:
            raise ServiceUnavailableError(
                "Another legacy DOC is being read. Please try again shortly."
            ) from exc
        except DomainError:
            raise
        except (OSError, ValueError) as exc:
            logger.warning("Word text extraction failed: %s", type(exc).__name__)
            raise DomainError("Word document text could not be read") from exc

    @staticmethod
    def _validate_source(source: Path) -> None:
        if source.suffix.lower() not in {".doc", ".docx"} or not source.is_file():
            raise DomainError("Only valid Word DOC or DOCX files can be read")
        size = source.stat().st_size
        if size == 0 or size > _MAX_INPUT_BYTES:
            raise DomainError("Word document size is invalid")
        with source.open("rb") as stream:
            signature = stream.read(8)
        if source.suffix.lower() == ".doc":
            if signature != _OLE_SIGNATURE:
                raise DomainError("Word DOC content is invalid; use DOCX or PDF instead")
            return
        try:
            with zipfile.ZipFile(source) as archive:
                infos = archive.infolist()
                if (
                    len(infos) > _MAX_ARCHIVE_PARTS
                    or sum(info.file_size for info in infos) > _MAX_EXPANDED_BYTES
                    or len({info.filename.casefold() for info in infos}) != len(infos)
                ):
                    raise DomainError("Word DOCX package exceeds safe size limits")
                for info in infos:
                    path = PurePosixPath(info.filename)
                    lower = info.filename.lower()
                    if (
                        path.is_absolute() or ".." in path.parts or "\\" in info.filename
                        or info.flag_bits & 1 or (info.external_attr >> 16) & 0o170000 == 0o120000
                        or "vbaproject" in lower or lower.startswith("word/embeddings/")
                        or lower.startswith("word/activex/")
                    ):
                        raise DomainError("Word DOCX contains unsupported active or unsafe content")
                    parsed_part = (
                        WordDocumentConverter._read_xml(archive, info.filename)
                        if lower.endswith((".xml", ".rels")) else None
                    )
                    if lower.endswith(".rels") and parsed_part is not None:
                        relationships = parsed_part
                        for relationship in relationships:
                            if (
                                relationship.get("TargetMode", "").casefold() == "external"
                                and not relationship.get("Type", "").endswith("/hyperlink")
                            ):
                                raise DomainError("Word DOCX external linked content is unsupported")
                types = WordDocumentConverter._read_xml(archive, "[Content_Types].xml")
                if not any(
                    part.get("PartName") == "/word/document.xml"
                    and part.get("ContentType") == _MAIN_CONTENT_TYPE
                    for part in types
                ):
                    raise DomainError("Word DOCX document content type is invalid")
                document = WordDocumentConverter._read_xml(archive, "word/document.xml")
                if document.tag not in {f"{{{namespace}}}document" for namespace in _WORD_NAMESPACES}:
                    raise DomainError("Word DOCX document content is invalid")
        except (
            zipfile.BadZipFile, KeyError, OSError, RuntimeError,
            NotImplementedError, ValueError, ET.ParseError,
        ) as exc:
            raise DomainError("Word DOCX content is invalid or password protected") from exc

    @staticmethod
    def _read_xml(archive: zipfile.ZipFile, name: str) -> ET.Element:
        with archive.open(name) as stream:
            content = stream.read(_MAX_XML_BYTES + 1)
        # UTF-16/32 declarations contain NULs between the ASCII keyword bytes.
        # Check before parsing so internal as well as external entities are denied.
        declaration_bytes = content.replace(b"\x00", b"").upper()
        if (
            len(content) > _MAX_XML_BYTES or b"<!DOCTYPE" in declaration_bytes
            or b"<!ENTITY" in declaration_bytes
        ):
            raise DomainError("Word DOCX XML exceeds safe content limits")
        return ET.fromstring(content)

    def _run(
        self, command: list[str], directory: Path, converted: Path, *, text_output: bool = False,
    ) -> None:
        """Bound runtime/output and terminate the entire POSIX process group on failure."""
        environment = {
            key: os.environ[key] for key in ("PATH", "SystemRoot", "WINDIR", "LANG", "LC_ALL")
            if key in os.environ
        }
        environment.update({"HOME": str(directory), "TMPDIR": str(directory)})
        process = subprocess.Popen(
            command, cwd=directory, env=environment, stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            start_new_session=os.name == "posix",
        )
        deadline = time.monotonic() + self.timeout_seconds
        try:
            while True:
                if converted.exists() and converted.stat().st_size > self.max_output_size_bytes:
                    raise DomainError(
                        "Word extracted text exceeds the size limit" if text_output
                        else "Converted Word document exceeds the PDF size limit"
                    )
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    raise DomainError(
                        "Word text extraction timed out; try DOCX instead" if text_output
                        else "Word conversion timed out; export to PDF and try again"
                    )
                try:
                    if process.wait(timeout=min(0.1, remaining)) != 0:
                        raise DomainError(
                            "Word document text could not be read" if text_output
                            else "Word document could not be converted to PDF"
                        )
                    break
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

    def _validate_pdf(self, path: Path) -> int:
        if not path.is_file() or path.is_symlink():
            raise DomainError("Word document could not be converted to PDF")
        if path.stat().st_size > self.max_output_size_bytes:
            raise DomainError("Converted Word document exceeds the PDF size limit")
        try:
            with path.open("rb") as source:
                if source.read(5) != b"%PDF-":
                    raise DomainError("Word conversion did not produce a valid PDF")
            with pymupdf.open(path) as pdf:
                if pdf.needs_pass or not pdf.is_pdf or len(pdf) == 0:
                    raise DomainError("Word conversion did not produce a readable PDF")
                return len(pdf)
        except (OSError, RuntimeError) as exc:
            raise DomainError("Word conversion did not produce a readable PDF") from exc
