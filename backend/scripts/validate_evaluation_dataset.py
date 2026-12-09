"""Validate the evaluation CSV without computing or inventing research results."""

import argparse
from collections import Counter
from pathlib import Path
import sys

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import get_settings
from app.core.exceptions import ApplicationError
from app.core.logging import configure_logging
from app.evaluation.dataset_loader import DEFAULT_EVALUATION_DATASET_PATH, load_evaluation_dataset
from app.evaluation.corpus_validation import validate_dataset_sources


def main(argv: list[str] | None = None) -> int:
    """Report CSV/schema validity, question counts and empty-template status."""
    parser = argparse.ArgumentParser(description="Validate manually labeled evaluation questions.")
    parser.add_argument("file_path", nargs="?", type=Path, default=DEFAULT_EVALUATION_DATASET_PATH)
    parser.add_argument(
        "--require-non-empty", action="store_true", help="Fail if no labeled rows exist"
    )
    parser.add_argument("--document", action="append", default=[], metavar="ID=PDF_PATH")
    args = parser.parse_args(argv)
    try:
        configure_logging(get_settings().log_level)
        questions = load_evaluation_dataset(args.file_path)
        documents: dict[str, str] = {}
        for item in args.document:
            identifier, separator, path = item.partition("=")
            if not separator or not identifier.strip() or identifier in documents:
                raise ValueError("Each --document must be a unique ID=PDF_PATH")
            documents[identifier] = path
        if documents:
            validate_dataset_sources(questions, documents)
        if args.require_non_empty and not questions:
            print(
                "Error: Dataset has no questions; add verified labels before evaluation.",
                file=sys.stderr,
            )
            return 1
    except (ApplicationError, ValueError, OSError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1

    print(f"Dataset: {args.file_path}")
    print("CSV/schema validation passed.")
    print(f"Questions: {len(questions)}")
    if not questions:
        print("Empty template: no research questions or results yet.")
        return 0
    for question_type, count in sorted(
        Counter(question.question_type for question in questions).items()
    ):
        print(f"{question_type}: {count}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
