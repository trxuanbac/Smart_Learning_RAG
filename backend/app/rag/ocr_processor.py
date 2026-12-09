"""Recover image text locally while retaining the loader's native page text."""

import logging
from math import ceil
from pathlib import Path
import re
import unicodedata

import pymupdf

from app.core.exceptions import DocumentIndexingError, DocumentLoadError, PDFReadError
from app.rag.schemas import DocumentPage

logger = logging.getLogger(__name__)

# A bounded DPI alone cannot protect against PDFs with enormous page dimensions.
MAX_PAGE_PIXELS = 40_000_000
_PDF_ERRORS = (OSError, RuntimeError, ValueError, pymupdf.mupdf.FzErrorBase)


class PDFOCRProcessor:
    """Selectively add OCR text using PyMuPDF's integrated Tesseract runtime.

    Native pages without visible images are skipped. When the loader found no
    text at all, every page is considered for full-page OCR, including PDFs
    whose scan was encoded as vector outlines. The source PDF is never saved.
    Language resources are checked lazily, only when a page needs OCR.
    """

    def __init__(
        self,
        *,
        languages: str = "vie+eng",
        tessdata_directory: Path | None = None,
        dpi: int = 200,
        max_pages: int = 200,
    ) -> None:
        if not isinstance(languages, str) or not re.fullmatch(
            r"[A-Za-z0-9_]+(?:\+[A-Za-z0-9_]+)*", languages,
        ):
            raise ValueError("languages must contain Tesseract language names joined by '+'")
        if type(dpi) is not int or not 72 <= dpi <= 600:
            raise ValueError("dpi must be an integer between 72 and 600")
        if type(max_pages) is not int or not 1 <= max_pages <= 10_000:
            raise ValueError("max_pages must be an integer between 1 and 10000")
        self._languages = languages
        self._tessdata_directory = Path(tessdata_directory) if tessdata_directory is not None else None
        self._dpi = dpi
        self._max_pages = max_pages

    def process(
        self,
        file_path: str,
        pages: list[DocumentPage],
        *,
        document_id: str | None = None,
    ) -> list[DocumentPage]:
        """Return pages in source order with native text unchanged and OCR added.

        A completely scanned document has no loader pages from which to infer
        its identity, so callers must supply ``document_id`` in that case.
        Resource/runtime failures raise DocumentIndexingError; they never
        silently turn a failed scan into an apparently blank document.
        """
        path = Path(file_path)
        if not path.exists():
            raise DocumentLoadError(f"Document does not exist: {path}")
        if not path.is_file():
            raise DocumentLoadError(f"Document path is not a regular file: {path}")
        if path.suffix.lower() != ".pdf":
            raise DocumentLoadError(f"Only PDF files are accepted: {path}")
        identity = document_id if document_id is not None else (pages[0].document_id if pages else None)
        if not isinstance(identity, str) or not identity.strip():
            raise ValueError("document_id is required when no native pages are available")

        try:
            document = pymupdf.open(path)
        except _PDF_ERRORS as exc:
            raise PDFReadError(f"Unable to read PDF: {path}") from exc
        with document:
            if not document.is_pdf:
                raise PDFReadError(f"File content is not a PDF: {path}")
            if document.needs_pass:
                raise PDFReadError(f"PDF requires a password: {path}")
            if document.page_count > self._max_pages:
                raise DocumentIndexingError(
                    f"OCR page limit exceeded: {document.page_count} pages; maximum {self._max_pages}",
                )
            originals: dict[int, DocumentPage] = {}
            for page in pages:
                if page.document_id != identity:
                    raise ValueError("All pages must have the requested document_id")
                if not 1 <= page.page_number <= document.page_count:
                    raise ValueError("Native page number is outside the source PDF")
                if page.page_number in originals:
                    raise ValueError("Native pages contain a duplicate page number")
                originals[page.page_number] = page

            full_page = not pages
            candidates: list[pymupdf.Page] = []
            try:
                for page in document:
                    images = page.get_image_info()
                    if full_page or images:
                        if any(
                            image["width"] * image["height"] > MAX_PAGE_PIXELS for image in images
                        ):
                            raise DocumentIndexingError(
                                f"OCR image pixel limit exceeded on page {page.number + 1}: "
                                f"maximum {MAX_PAGE_PIXELS} pixels per embedded image",
                            )
                        width = ceil(page.rect.width * self._dpi / 72)
                        height = ceil(page.rect.height * self._dpi / 72)
                        if width <= 0 or height <= 0 or width * height > MAX_PAGE_PIXELS:
                            raise DocumentIndexingError(
                                f"OCR pixel limit exceeded on page {page.number + 1}: "
                                f"maximum {MAX_PAGE_PIXELS} pixels",
                            )
                        candidates.append(page)
            except _PDF_ERRORS as exc:
                raise PDFReadError(f"Unable to read PDF pages for OCR: {path}") from exc
            if not candidates:
                return [originals[number] for number in sorted(originals)]

            tessdata = self._resolve_resources()
            result = dict(originals)
            for page in candidates:
                number = page.number + 1
                original = originals.get(number)
                native_text = original.text if original is not None else ""
                try:
                    textpage = page.get_textpage_ocr(
                        language=self._languages, dpi=self._dpi, full=full_page,
                        tessdata=str(tessdata),
                    )
                    added = self._new_ocr_lines(textpage, native_text)
                except _PDF_ERRORS as exc:
                    raise DocumentIndexingError(
                        f"OCR failed on page {number} of {path.name}; check the Tesseract "
                        f"runtime and trained data for {self._languages}",
                    ) from exc
                if not added:
                    continue
                separator = ("\n" if native_text.endswith("\n") else "\n\n") if native_text else ""
                result[number] = DocumentPage(
                    document_id=identity,
                    document_name=original.document_name if original is not None else path.name,
                    page_number=number,
                    text=native_text + separator + "\n".join(added) + "\n",
                )
            logger.info(
                "OCR completed document=%s candidate_pages=%d text_pages=%d",
                path.name, len(candidates), len(result),
            )
            return [result[number] for number in sorted(result)]

    def _resolve_resources(self) -> Path:
        """Fail before OCR if any requested local language model is unavailable."""
        try:
            directory = (
                self._tessdata_directory
                if self._tessdata_directory is not None
                else Path(pymupdf.get_tessdata())
            )
        except _PDF_ERRORS as exc:
            raise DocumentIndexingError(
                "OCR resources unavailable; configure OCR_TESSDATA_DIRECTORY with "
                f"Tesseract trained data for {self._languages}",
            ) from exc
        for language in self._languages.split("+"):
            resource = directory / f"{language}.traineddata"
            try:
                if not resource.is_file() or resource.stat().st_size == 0:
                    raise OSError("trained data is absent or empty")
                with resource.open("rb") as stream:
                    stream.read(1)
            except OSError as exc:
                raise DocumentIndexingError(
                    f"OCR resource unavailable: {resource}; install the requested "
                    "Tesseract trained data or configure OCR_TESSDATA_DIRECTORY",
                ) from exc
        return directory

    @staticmethod
    def _new_ocr_lines(textpage: pymupdf.TextPage, native_text: str) -> list[str]:
        """Keep OCR spans only and suppress exact text despite layout spacing.

        PyMuPDF uses GlyphLessFont for OCR text. Comparing normalized content
        across line boundaries also avoids appending a native paragraph again
        when OCR wrapped the same paragraph differently. Only case, Unicode
        normalization and whitespace are ignored: punctuation, operators and
        token boundaries may change the meaning and must remain distinct.
        Native text itself is never normalized or rewritten.
        """
        def comparable(text: str) -> str:
            normalized = unicodedata.normalize("NFC", text).casefold()
            return " ".join(normalized.split())

        known = f" {comparable(native_text)} "
        added: list[str] = []
        for block in textpage.extractDICT()["blocks"]:
            if block["type"] != 0:
                continue
            for line in block["lines"]:
                text = "".join(
                    span["text"] for span in line["spans"] if span["font"] == "GlyphLessFont"
                ).strip()
                key = comparable(text)
                if key and f" {key} " not in known:
                    added.append(text)
                    known += key + " "
        return added
