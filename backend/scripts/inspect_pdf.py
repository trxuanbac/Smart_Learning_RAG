"""Inspect PDF text with: python scripts/inspect_pdf.py data/sample.pdf."""

import argparse
from pathlib import Path
import sys

# Direct script execution places scripts/, rather than backend/, on sys.path.
BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

import pymupdf

from app.core.config import get_settings
from app.core.exceptions import ApplicationError
from app.core.logging import configure_logging
from app.rag.document_loader import PDFDocumentLoader

PREVIEW_LENGTH = 500


def main(argv: list[str] | None = None) -> int:
    """Print page counts and text previews, returning a nonzero code on failure."""
    parser = argparse.ArgumentParser(description="Inspect text extracted from a PDF.")
    parser.add_argument("file_path", type=Path, help="Path to a PDF file")
    args = parser.parse_args(argv)
    path: Path = args.file_path

    try:
        configure_logging(get_settings().log_level)
        pages = PDFDocumentLoader().load(str(path), document_id=path.stem)
        # load() returns only text pages; read metadata to count every PDF page.
        with pymupdf.open(path) as document:
            total_pages = document.page_count
    except (ApplicationError, OSError, RuntimeError, ValueError, pymupdf.mupdf.FzErrorBase) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1

    print(f"Document: {path.name}")
    print(f"Total PDF pages: {total_pages}")
    print(f"Pages containing text: {len(pages)}")
    for page in pages:
        print(f"\nPreview page {page.page_number}:")
        preview = page.text[:PREVIEW_LENGTH]
        print(preview, end="" if preview.endswith("\n") else "\n")
        if len(page.text) > PREVIEW_LENGTH:
            print("...")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
