"""Index a PDF through the document-to-vector pipeline."""

import argparse
from pathlib import Path
import sys

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import get_settings
from app.core.exceptions import ApplicationError
from app.core.logging import configure_logging
from app.rag.chunker import DocumentChunker
from app.rag.document_loader import PDFDocumentLoader
from app.rag.embeddings.sentence_transformer import SentenceTransformerEmbeddingProvider
from app.rag.indexing_service import DocumentIndexingService
from app.rag.ocr_processor import PDFOCRProcessor
from app.rag.text_cleaner import TextCleaner
from app.rag.vectorstores.chroma import ChromaVectorStore


def main(argv: list[str] | None = None) -> int:
    """Compose configured dependencies and print the completed indexing summary."""
    parser = argparse.ArgumentParser(description="Index a PDF into the document_chunks collection.")
    parser.add_argument("file_path", help="Path to a PDF file")
    parser.add_argument(
        "--document-id", required=True, help="Document identifier for stored chunks"
    )
    parser.add_argument("--chunk-size", type=int, default=500, help="Maximum characters per chunk")
    parser.add_argument("--chunk-overlap", type=int, default=100, help="Overlapping characters")
    args = parser.parse_args(argv)

    try:
        settings = get_settings()
        configure_logging(settings.log_level)
        service = DocumentIndexingService(
            document_loader=PDFDocumentLoader(),
            text_cleaner=TextCleaner(),
            document_chunker=DocumentChunker(),
            embedding_provider=SentenceTransformerEmbeddingProvider(settings),
            vector_store=ChromaVectorStore(settings),
            ocr_processor=PDFOCRProcessor(
                languages=settings.ocr_languages,
                tessdata_directory=settings.ocr_tessdata_directory,
                dpi=settings.ocr_dpi,
                max_pages=settings.ocr_max_pages,
            )
            if settings.ocr_enabled
            else None,
        )
        result = service.index_document(
            args.file_path,
            document_id=args.document_id,
            chunk_size=args.chunk_size,
            chunk_overlap=args.chunk_overlap,
        )
    except (ApplicationError, ValueError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1

    print(f"Document: {result.document_name}")
    location_label = "Segments" if Path(args.file_path).suffix.lower() in {".doc", ".docx"} else "Pages"
    print(f"{location_label}: {result.page_count}")
    print(f"Chunks: {result.chunk_count}")
    print(f"Embedding dimension: {result.embedding_dimension}")
    print("Indexing completed.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
