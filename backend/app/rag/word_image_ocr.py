"""Resolve safe DOCX image relationships and run bounded local raster OCR."""

from __future__ import annotations

from hashlib import sha256
import json
import logging
import math
import os
from pathlib import Path, PurePosixPath
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET
from zipfile import ZipFile

from app.core.exceptions import DocumentLoadError
from app.rag.word_image_ocr_worker import MAX_IMAGE_BYTES, MAX_TEXT_CHARACTERS
from app.services.document_converter import WordDocumentConverter

logger = logging.getLogger(__name__)

_DRAWING_NAMESPACES = {
    "http://schemas.openxmlformats.org/drawingml/2006/main",
    "http://purl.oclc.org/ooxml/drawingml/main",
}
_RELATIONSHIP_NAMESPACES = {
    "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
    "http://purl.oclc.org/ooxml/officeDocument/relationships",
}
_IMAGE_SUFFIXES = {".png", ".jpg", ".jpeg", ".tif", ".tiff", ".bmp", ".gif", ".jp2", ".jpx", ".j2k"}
_RELATIONSHIPS_PART = "word/_rels/document.xml.rels"


def is_image_element(element: ET.Element) -> bool:
    """Recognize DrawingML and legacy VML image references by namespace."""
    return (
        element.tag in {f"{{{namespace}}}blip" for namespace in _DRAWING_NAMESPACES}
        or element.tag == "{urn:schemas-microsoft-com:vml}imagedata"
    )


def image_reference(element: ET.Element) -> str | None:
    """Return a DrawingML/VML embedded image ID, excluding non-image XML."""
    if not is_image_element(element):
        return None
    for namespace in _RELATIONSHIP_NAMESPACES:
        for name in ("embed", "id"):
            if value := element.get(f"{{{namespace}}}{name}"):
                return value
    raise DocumentLoadError("Word image does not have a valid embedded relationship")


class WordImageOCRProcessor:
    """OCR DOCX raster images in order, with a per-document process deadline.

    DOCX relationships are read inside the archive, never extracted or fetched.
    Repeated identical images share an OCR result within one load. A timeout,
    missing resource or unsupported image fails the load rather than silently
    publishing an incomplete OCR result. Native Word text is handled separately.
    """

    def __init__(
        self, *, languages: str, tessdata_directory: Path, dpi: int,
        max_images: int, timeout_seconds: float,
    ) -> None:
        if not re.fullmatch(r"[A-Za-z0-9_]+(?:\+[A-Za-z0-9_]+)*", languages):
            raise ValueError("OCR languages must contain valid Tesseract language names")
        if type(dpi) is not int or not 72 <= dpi <= 600:
            raise ValueError("OCR DPI must be between 72 and 600")
        if type(max_images) is not int or not 1 <= max_images <= 10_000:
            raise ValueError("OCR image limit must be between 1 and 10000")
        if not math.isfinite(timeout_seconds) or timeout_seconds <= 0:
            raise ValueError("OCR timeout must be positive and finite")
        self._languages = languages
        self._tessdata_directory = Path(tessdata_directory)
        self._dpi = dpi
        self._max_images = max_images
        self._deadline = time.monotonic() + timeout_seconds
        self._references = 0
        self._text_characters = 0
        self._relationships: dict[str, str] | None = None
        self._cache: dict[str, str] = {}

    def read(self, archive: ZipFile, identity: str) -> str:
        """Resolve one safe local raster and return its recognized text."""
        if time.monotonic() >= self._deadline:
            raise DocumentLoadError("Word image OCR timed out; reduce the number or size of images")
        self._references += 1
        if self._references > self._max_images:
            raise DocumentLoadError(
                f"Word OCR image limit exceeded: maximum {self._max_images} image references",
            )
        relationships = self._load_relationships(archive)
        target = relationships.get(identity)
        if target is None:
            raise DocumentLoadError("Word image relationship is absent or is not an image")
        path = PurePosixPath(target)
        if (
            path.is_absolute() or ".." in path.parts or "\\" in target
            or any(character in target for character in ("%", ":", "?", "#"))
            or len(path.parts) < 2 or path.parts[0] != "media"
            or path.suffix.casefold() not in _IMAGE_SUFFIXES
        ):
            raise DocumentLoadError("Word image target is unsupported; use a local raster image")
        name = f"word/{path.as_posix()}"
        try:
            info = archive.getinfo(name)
            if info.file_size <= 0 or info.file_size > MAX_IMAGE_BYTES:
                raise DocumentLoadError("Word image byte limit exceeded or image is empty")
            with archive.open(info) as stream:
                data = stream.read(MAX_IMAGE_BYTES + 1)
        except (KeyError, OSError) as exc:
            raise DocumentLoadError("Word image content is absent or unreadable") from exc
        key = sha256(data).hexdigest()
        if key not in self._cache:
            self._cache[key] = self._run_worker(data)
        text = self._cache[key]
        self._text_characters += len(text)
        if self._text_characters > MAX_TEXT_CHARACTERS:
            raise DocumentLoadError("Word image OCR aggregate text limit exceeded")
        return text

    def _load_relationships(self, archive: ZipFile) -> dict[str, str]:
        if self._relationships is not None:
            return self._relationships
        try:
            relationships = WordDocumentConverter._read_xml(archive, _RELATIONSHIPS_PART)
        except (KeyError, OSError) as exc:
            raise DocumentLoadError("Word image relationships are missing or unreadable") from exc
        result: dict[str, str] = {}
        known: set[str] = set()
        for relationship in relationships:
            identity = relationship.get("Id", "")
            if not identity or identity in known:
                raise DocumentLoadError("Word image relationships contain invalid duplicate IDs")
            known.add(identity)
            if (
                relationship.get("Type") in {
                    f"{namespace}/image" for namespace in _RELATIONSHIP_NAMESPACES
                }
                and relationship.get("TargetMode", "Internal") == "Internal"
            ):
                result[identity] = relationship.get("Target", "")
        self._relationships = result
        return result

    def _run_worker(self, image: bytes) -> str:
        """Run one isolated Python OCR child without inheriting application keys."""
        for language in self._languages.split("+"):
            resource = self._tessdata_directory / f"{language}.traineddata"
            try:
                if not resource.is_file() or resource.stat().st_size == 0:
                    raise OSError("trained data absent")
                with resource.open("rb") as stream:
                    stream.read(1)
            except OSError as exc:
                raise DocumentLoadError(
                    f"OCR resource unavailable for {language}; configure OCR_TESSDATA_DIRECTORY",
                ) from exc
        remaining = self._deadline - time.monotonic()
        if remaining <= 0:
            raise DocumentLoadError("Word image OCR timed out; reduce the number or size of images")
        environment = {
            key: os.environ[key] for key in ("SystemRoot", "WINDIR", "LANG", "LC_ALL")
            if key in os.environ
        }
        try:
            result = subprocess.run(
                [sys.executable, "-I", str(Path(__file__).with_name("word_image_ocr_worker.py")),
                 self._languages, str(self._tessdata_directory), str(self._dpi)],
                input=image, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                env=environment, timeout=remaining, check=False,
            )
        except subprocess.TimeoutExpired as exc:
            raise DocumentLoadError(
                "Word image OCR timed out; reduce the number or size of images",
            ) from exc
        except OSError as exc:
            raise DocumentLoadError("Word image OCR process could not start") from exc
        if result.returncode != 0 or len(result.stdout) > MAX_TEXT_CHARACTERS * 4 + 1024:
            raise DocumentLoadError(
                "Word image OCR failed; check image format, pixel limits and local OCR resources",
            )
        try:
            payload = json.loads(result.stdout.decode("utf-8"))
            if not isinstance(payload, dict) or set(payload) != {"text"}:
                raise ValueError("Unexpected image OCR protocol")
            text = payload["text"]
            if not isinstance(text, str):
                raise ValueError("Image OCR text is not a string")
        except (UnicodeDecodeError, ValueError) as exc:
            raise DocumentLoadError("Word image OCR returned invalid text") from exc
        if len(text) > MAX_TEXT_CHARACTERS:
            raise DocumentLoadError("Word image OCR text limit exceeded")
        logger.debug("Word image OCR completed characters=%d", len(text))
        return text.strip()
