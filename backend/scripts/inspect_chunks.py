"""Inspect page chunks with configurable character size and overlap."""

import argparse
from pathlib import Path
from statistics import mean
import sys

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

import pymupdf

from app.core.config import get_settings
from app.core.exceptions import ApplicationError
from app.core.logging import configure_logging
from app.rag.chunker import DocumentChunker
from app.rag.document_loader import PDFDocumentLoader
from app.rag.text_cleaner import TextCleaner


def main(argv: list[str] | None = None) -> int:
    """Load, clean and chunk a PDF, then print statistics and five previews."""
    parser = argparse.ArgumentParser(description="Inspect character-based PDF chunks.")
    parser.add_argument("file_path", type=Path, help="Path to a PDF file")
    parser.add_argument("--chunk-size", type=int, default=500, help="Maximum characters per chunk")
    parser.add_argument("--chunk-overlap", type=int, default=100, help="Overlapping characters")
    args = parser.parse_args(argv)

    try:
        configure_logging(get_settings().log_level)
        pages = PDFDocumentLoader().load(str(args.file_path), document_id=args.file_path.stem)
        with pymupdf.open(args.file_path) as document:
            total_pages = document.page_count
        cleaner = TextCleaner()
        cleaned_pages = [
            page.model_copy(update={"text": cleaner.clean(page.text)}) for page in pages
        ]
        chunks = DocumentChunker().chunk_pages(
            cleaned_pages, chunk_size=args.chunk_size, chunk_overlap=args.chunk_overlap,
        )
    except (ApplicationError, OSError, RuntimeError, ValueError, pymupdf.mupdf.FzErrorBase) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1

    lengths = [len(chunk.text) for chunk in chunks]
    average = mean(lengths) if lengths else 0.0
    print(f"Total pages: {total_pages}")
    print(f"Total chunks: {len(chunks)}")
    print(f"Average chunk length: {average:.2f}")
    print(f"Min chunk length: {min(lengths, default=0)}")
    print(f"Max chunk length: {max(lengths, default=0)}")
    for number, chunk in enumerate(chunks[:5], start=1):
        print(f"\nPreview chunk {number}:")
        print(f"ID: {chunk.chunk_id}")
        print(f"Document: {chunk.document_name}; page: {chunk.page_number}; index: {chunk.chunk_index}")
        print(chunk.text)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
