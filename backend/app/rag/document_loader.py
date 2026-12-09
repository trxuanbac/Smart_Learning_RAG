"""Load PDF text page by page without cleaning or changing source numbering."""

import logging
from pathlib import Path

import pymupdf

from app.core.exceptions import DocumentLoadError, PDFReadError
from app.rag.schemas import DocumentPage

logger = logging.getLogger(__name__)


class PDFDocumentLoader:
    """Extract nonblank PDF pages into the shared DocumentPage schema."""

    def load(self, file_path: str, document_id: str) -> list[DocumentPage]:
        """Read a PDF, preserving extracted Unicode text and original page numbers.

        Raises:
            DocumentLoadError: The path is missing, not a file or not named .pdf.
            PDFReadError: The content is invalid, password protected or unreadable.
        """
        path = Path(file_path)
        if not path.exists():
            raise DocumentLoadError(f"Document does not exist: {path}")
        if not path.is_file():
            raise DocumentLoadError(f"Document path is not a regular file: {path}")
        if path.suffix.lower() != ".pdf":
            raise DocumentLoadError(f"Only PDF files are accepted: {path}")

        pages: list[DocumentPage] = []
        try:
            with pymupdf.open(path) as document:
                if not document.is_pdf:
                    raise PDFReadError(f"File content is not a PDF: {path}")
                if document.needs_pass:
                    raise PDFReadError(f"PDF requires a password: {path}")

                total_pages = document.page_count
                for page_number, page in enumerate(document, start=1):
                    text = page.get_text("text")
                    if not text.strip():
                        continue
                    pages.append(
                        DocumentPage(
                            document_id=document_id,
                            document_name=path.name,
                            page_number=page_number,
                            text=text,
                        )
                    )
        except (OSError, RuntimeError, ValueError, pymupdf.mupdf.FzErrorBase) as exc:
            raise PDFReadError(f"Unable to read PDF: {path}") from exc

        logger.info(
            "Loaded PDF %s: total_pages=%d pages_with_text=%d",
            path.name, total_pages, len(pages),
        )
        return pages
