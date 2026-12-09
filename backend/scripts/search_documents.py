"""Interactively search indexed documents and print source chunks."""

import argparse
from math import isfinite
from pathlib import Path
import sys

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import get_settings
from app.core.exceptions import ApplicationError
from app.core.logging import configure_logging
from app.rag.embeddings.sentence_transformer import SentenceTransformerEmbeddingProvider
from app.rag.retriever import Retriever
from app.rag.vectorstores.chroma import ChromaVectorStore


def main(argv: list[str] | None = None) -> int:
    """Prompt until EOF/Ctrl+C and display retrieved metadata and text."""
    parser = argparse.ArgumentParser(description="Search indexed PDF chunks interactively.")
    parser.add_argument("--top-k", type=int, default=5, help="Maximum number of candidates")
    parser.add_argument("--document-ids", nargs="*", default=None, help="Restrict search to document IDs")
    parser.add_argument("--score-threshold", type=float, default=None, help="Minimum inclusive similarity score")
    args = parser.parse_args(argv)
    if args.top_k <= 0:
        parser.error("--top-k must be a positive integer")
    if args.score_threshold is not None and not isfinite(args.score_threshold):
        parser.error("--score-threshold must be a finite number")

    try:
        settings = get_settings()
        configure_logging(settings.log_level)
        retriever = Retriever(
            embedding_provider=SentenceTransformerEmbeddingProvider(settings),
            vector_store=ChromaVectorStore(settings),
            hybrid_enabled=settings.rag_hybrid_enabled,
            lexical_max_chunks=settings.rag_lexical_max_chunks,
        )
    except ApplicationError as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1

    while True:
        try:
            question = input("Question: ")
            results = retriever.retrieve(
                question, top_k=args.top_k, document_ids=args.document_ids,
                score_threshold=args.score_threshold,
            )
        except (EOFError, KeyboardInterrupt):
            print()
            return 0
        except ValueError as exc:
            print(f"Error: {exc}", file=sys.stderr)
            continue
        except ApplicationError as exc:
            print(f"Error: {exc}", file=sys.stderr)
            return 1

        if not results:
            print("No relevant information found.")
            continue
        for index, chunk in enumerate(results, start=1):
            print(f"\nResult {index}")
            print(f"Rank: {chunk.rank}")
            print(f"Score: {chunk.score:.6f}")
            print(f"Document: {chunk.document_name}")
            print(f"Page: {chunk.page_number}")
            print(f"Chunk ID: {chunk.chunk_id}")
            print(f"Text: {chunk.text}")


if __name__ == "__main__":
    raise SystemExit(main())
