"""Validate gold citation IDs/names/original page bounds against the local corpus."""

import argparse
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.core.exceptions import ApplicationError
from app.evaluation.dataset_loader import load_evaluation_dataset
from app.evaluation.corpus_validation import validate_dataset_sources
from app.evaluation.research_corpus import (
    DATASET_PATH,
    DOCUMENTS_DIRECTORY,
    discover_research_documents,
)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dataset", type=Path, default=DATASET_PATH)
    parser.add_argument("--documents-directory", type=Path, default=DOCUMENTS_DIRECTORY)
    args = parser.parse_args(argv)
    try:
        questions = load_evaluation_dataset(args.dataset)
        documents = discover_research_documents(args.documents_directory)
        if not questions or not documents:
            raise ValueError("WAITING_FOR_DATA: supply real PDFs and labeled questions first")
        validate_dataset_sources(questions, documents)
        print(
            f"Citation labels valid: {len(questions)} questions, {len(documents)} PDFs. Dataset unchanged."
        )
    except (ApplicationError, ValueError, OSError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
