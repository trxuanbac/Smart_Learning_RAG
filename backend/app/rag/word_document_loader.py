"""Read original Word files as text without rendering or storing a PDF."""

from __future__ import annotations

from collections.abc import Callable, Iterator
from hashlib import file_digest
import logging
from pathlib import Path
import xml.etree.ElementTree as ET
from zipfile import BadZipFile, ZipFile

from app.core.config import Settings, get_settings
from app.core.exceptions import DocumentLoadError, DomainError, ServiceUnavailableError
from app.rag.schemas import DocumentPage
from app.rag.word_image_ocr import WordImageOCRProcessor, image_reference, is_image_element
from app.rag.word_structure_extractor import WordStructureExtractor
from app.rag.word_structure_schemas import WordStructureSidecar
from app.services.document_converter import WordDocumentConverter, validate_word_file

logger = logging.getLogger(__name__)

_MAX_TEXT_CHARACTERS = 2_000_000
_MAX_SEGMENTS = 10_000

_WORD_NAMESPACES = {
    "http://schemas.openxmlformats.org/wordprocessingml/2006/main",
    "http://purl.oclc.org/ooxml/wordprocessingml/main",
}
_MARKUP_COMPATIBILITY = "http://schemas.openxmlformats.org/markup-compatibility/2006"


def _word_tag(element: ET.Element) -> str:
    """Recognize Word elements without mistaking arbitrary XML for document text."""
    for namespace in _WORD_NAMESPACES:
        prefix = f"{{{namespace}}}"
        if element.tag.startswith(prefix):
            return element.tag[len(prefix) :]
    return ""


def _inline_text(element: ET.Element, read_image: Callable[[str], str] | None = None) -> str:
    """Retain visible run text, tabs and breaks while excluding deleted content."""
    tag = _word_tag(element)
    if tag in {"del", "moveFrom", "instrText", "delText"}:
        return ""
    if read_image is not None and (identity := image_reference(element)) is not None:
        text = read_image(identity)
        return f"\n{text}\n" if text else ""
    if element.tag == f"{{{_MARKUP_COMPATIBILITY}}}AlternateContent":
        # DrawingML's VML fallback describes the same content, not a second image.
        selected = next(
            (child for child in element if child.tag == f"{{{_MARKUP_COMPATIBILITY}}}Choice"), None
        )
        if selected is None:
            selected = next(
                (child for child in element if child.tag == f"{{{_MARKUP_COMPATIBILITY}}}Fallback"),
                None,
            )
        return _inline_text(selected, read_image) if selected is not None else ""
    if tag == "t":
        return element.text or ""
    if tag == "tab":
        return "\t"
    if tag in {"br", "cr"}:
        return "\n"
    if tag == "noBreakHyphen":
        return "\u2011"
    if tag == "softHyphen":
        return "\u00ad"
    return "".join(_inline_text(child, read_image) for child in element)


def _table_rows(element: ET.Element) -> Iterator[ET.Element]:
    """Visit rows in document order, including rows wrapped in content controls."""
    for child in element:
        tag = _word_tag(child)
        if tag == "tr":
            yield child
        elif tag in {"sdt", "sdtContent", "customXml", "ins"}:
            yield from _table_rows(child)


def _blocks(
    element: ET.Element,
    read_image: Callable[[str], str] | None = None,
    *,
    capture: Callable[[ET.Element, str, bool], None] | None = None,
    source_segment: bool = True,
) -> Iterator[str]:
    """Yield paragraph and table-row text as stable, logical source segments."""
    for child in element:
        tag = _word_tag(child)
        if tag == "p":
            text = _inline_text(child, read_image)
            if capture is not None:
                capture(child, text, source_segment)
            yield text
        elif tag == "tbl":
            for row in _table_rows(child):
                cells: list[str] = []
                for cell in row:
                    if _word_tag(cell) != "tc":
                        continue
                    text = "\n".join(
                        _blocks(
                            cell,
                            read_image,
                            capture=capture,
                            source_segment=False,
                        )
                    )
                    cells.append(text)
                    if capture is not None:
                        capture(cell, text, False)
                text = "\t".join(cells)
                if capture is not None:
                    capture(row, text, source_segment)
                yield text
        elif tag in {"sdt", "sdtContent", "customXml", "ins"}:
            yield from _blocks(child, read_image, capture=capture, source_segment=source_segment)


class WordDocumentLoader:
    """Read DOCX XML/images or legacy DOC text into the shared DocumentPage schema.

    Word does not provide reliable physical page boundaries without rendering.
    Therefore page_number is a one-based logical segment locator for Word files:
    a nonblank DOCX paragraph/table row, or a nonblank legacy DOC text line.
    Consumers must label these Word locators as segments rather than PDF pages.
    """

    def __init__(self, settings: Settings | None = None) -> None:
        self.settings = settings

    def load(self, file_path: str, document_id: str) -> list[DocumentPage]:
        """Load original Word text while preserving filename, Unicode and order."""
        pages, _ = self.load_with_structure(file_path, document_id)
        return pages

    def load_with_structure(
        self,
        file_path: str,
        document_id: str,
    ) -> tuple[list[DocumentPage], WordStructureSidecar]:
        """Extract once and return an independent, versioned structural sidecar.

        The same text/OCR pass supplies pages and metadata, so image-only
        paragraphs cannot shift source anchors. Physical page numbers stay null.
        """
        source = Path(file_path)
        if not source.exists():
            raise DocumentLoadError(f"Document does not exist: {source}")
        if not source.is_file():
            raise DocumentLoadError(f"Document path is not a regular file: {source}")
        if source.suffix.lower() not in {".doc", ".docx"}:
            raise DocumentLoadError(f"Only Word DOC or DOCX files are accepted: {source}")
        try:
            validate_word_file(source)
            with source.open("rb") as stream:
                original_digest = file_digest(stream, "sha256").hexdigest()
            if source.suffix.lower() == ".docx":
                pages, structure = self._load_docx(source, document_id, original_digest)
            else:
                configuration = self.settings or get_settings()
                if configuration.ocr_enabled:
                    logger.warning(
                        "Legacy DOC image OCR is unavailable; use DOCX for embedded-image OCR",
                    )
                text = WordDocumentConverter(
                    soffice_path=configuration.libreoffice_binary,
                    timeout_seconds=configuration.word_conversion_timeout_seconds,
                    max_output_size_bytes=_MAX_TEXT_CHARACTERS * 4 + 3,
                ).extract_text(source)
                pages = self._pages(text.splitlines(), document_id, source.name)
                structure = WordStructureExtractor(
                    document_id,
                    source.name,
                    original_digest,
                ).extract_legacy(pages)
            with source.open("rb") as stream:
                if file_digest(stream, "sha256").hexdigest() != original_digest:
                    raise DocumentLoadError("Word document changed during extraction")
        except ServiceUnavailableError:
            raise
        except (DomainError, OSError, ValueError, BadZipFile, KeyError, ET.ParseError) as exc:
            raise DocumentLoadError(f"Unable to read Word document: {source.name}") from exc
        logger.info(
            "Loaded Word document %s: text_segments=%d locator=logical_segment",
            source.name,
            len(pages),
        )
        return pages, structure

    @staticmethod
    def _pages(segments: list[str], document_id: str, document_name: str) -> list[DocumentPage]:
        """Apply the existing text/segment bounds without changing any text."""
        pages: list[DocumentPage] = []
        total_characters = 0
        for text in segments:
            if not text.strip():
                continue
            total_characters += len(text)
            if total_characters > _MAX_TEXT_CHARACTERS or len(pages) >= _MAX_SEGMENTS:
                raise DocumentLoadError(
                    "Word document exceeds the text limit of 2,000,000 characters "
                    "or 10,000 logical segments"
                )
            pages.append(
                DocumentPage(
                    document_id=document_id,
                    document_name=document_name,
                    page_number=len(pages) + 1,
                    text=text,
                )
            )
        return pages

    def _load_docx(
        self,
        source: Path,
        document_id: str,
        original_digest: str,
    ) -> tuple[list[DocumentPage], WordStructureSidecar]:
        """Parse the validated main document part without extracting archive files."""
        configuration = self.settings or get_settings()
        with ZipFile(source) as archive:
            document = WordDocumentConverter._read_xml(archive, "word/document.xml")
            body = next((child for child in document if _word_tag(child) == "body"), None)
            if body is None:
                raise DocumentLoadError("Word DOCX does not contain a document body")
            read_image: Callable[[str], str] | None = None
            if not configuration.ocr_enabled:
                if any(is_image_element(element) for element in body.iter()):
                    logger.warning("Word image OCR disabled; only native document text is read")
            else:
                processor = WordImageOCRProcessor(
                    languages=configuration.ocr_languages,
                    tessdata_directory=configuration.ocr_tessdata_directory,
                    dpi=configuration.ocr_dpi,
                    max_images=configuration.ocr_max_pages,
                    timeout_seconds=configuration.word_conversion_timeout_seconds,
                )

                def read_image(identity: str) -> str:
                    return processor.read(archive, identity)

            captured: dict[ET.Element, str] = {}
            source_elements: list[ET.Element] = []

            def capture(element: ET.Element, text: str, is_source: bool) -> None:
                captured[element] = text
                if is_source and text.strip():
                    source_elements.append(element)

            segments = list(_blocks(body, read_image, capture=capture))
            pages = self._pages(segments, document_id, source.name)
            structure = WordStructureExtractor(
                document_id, source.name, original_digest
            ).extract_docx(
                archive=archive,
                body=body,
                pages=pages,
                source_elements=source_elements,
                captured=captured,
                auxiliary_reader=lambda root: "\n".join(
                    text for text in _blocks(root) if text.strip()
                ),
            )
            return pages, structure
