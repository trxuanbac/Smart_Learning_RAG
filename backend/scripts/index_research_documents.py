"""Index the user's research PDFs only, without PostgreSQL or LLM calls."""

import argparse
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.core.config import get_settings
from app.core.exceptions import ApplicationError
from app.evaluation.research_corpus import (
    DOCUMENTS_DIRECTORY,
    INDEX_DIRECTORY,
    RESULTS_DIRECTORY,
    DATASET_PATH,
    discover_research_documents,
    build_research_indexer,
    index_research_documents,
)
from app.evaluation.corpus_validation import validate_dataset_sources
from app.evaluation.research_io import research_manifest, write_json


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--documents-directory", type=Path, default=DOCUMENTS_DIRECTORY)
    parser.add_argument("--output-directory", type=Path, default=RESULTS_DIRECTORY)
    args = parser.parse_args(argv)
    try:
        documents = discover_research_documents(args.documents_directory)
        if not documents:
            raise ValueError(
                "WAITING_FOR_DATA: no PDFs in research/documents; no index or report created"
            )
        validate_dataset_sources([], documents)
        settings = get_settings()
        indexer, _, store = build_research_indexer(settings, INDEX_DIRECTORY)
        store.clear()  # Dedicated research index only; replace old snapshot on rerun.
        rows = index_research_documents(
            documents,
            indexer,
            args.output_directory / "document_index.csv",
            settings.rag_chunk_size,
            settings.rag_chunk_overlap,
        )
        write_json(
            args.output_directory / "document_index_manifest.json",
            research_manifest(DATASET_PATH, documents, settings),
        )
        for row in rows:
            print(
                f"{row['document_id']} | {row['document_name']} | pages={row['page_count']} | chunks={row['chunk_count']}"
            )
        print(
            f"Indexed {len(rows)} real PDFs. Mapping: {args.output_directory / 'document_index.csv'}"
        )
    except (ApplicationError, ValueError, OSError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
