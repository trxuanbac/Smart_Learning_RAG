"""Preview local OCR without modifying the PDF or indexing any document."""

import argparse
from pathlib import Path
import sys

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

from app.core.exceptions import ApplicationError
from app.rag.document_loader import PDFDocumentLoader
from app.rag.ocr_processor import PDFOCRProcessor


def main(argv: list[str] | None = None) -> int:
    """Inspect native/OCR page text, returning a nonzero code on failure."""
    parser = argparse.ArgumentParser(description="Read-only local OCR inspection of a PDF.")
    parser.add_argument("file_path", type=Path)
    parser.add_argument("--languages", default="vie+eng")
    parser.add_argument("--tessdata-directory", type=Path, default=BACKEND_DIR / "data/ocr")
    parser.add_argument("--dpi", type=int, default=200)
    parser.add_argument("--max-pages", type=int, default=200)
    args = parser.parse_args(argv)
    try:
        # This temporary identity is only for previews; nothing is persisted.
        pages = PDFDocumentLoader().load(str(args.file_path), "ocr-inspection")
        processor = PDFOCRProcessor(
            languages=args.languages, tessdata_directory=args.tessdata_directory,
            dpi=args.dpi, max_pages=args.max_pages,
        )
        result = processor.process(str(args.file_path), pages, document_id="ocr-inspection")
    except (ApplicationError, OSError, RuntimeError, ValueError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1
    print(f"Document: {args.file_path.name}")
    print(f"Native text pages: {len(pages)}")
    print(f"Pages after OCR: {len(result)}")
    for page in result:
        print(f"\nPreview page {page.page_number}:")
        preview = page.text[:500]
        print(preview, end="" if preview.endswith("\n") else "\n")
        if len(page.text) > 500:
            print("...")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
