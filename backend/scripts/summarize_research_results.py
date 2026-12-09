"""Export measured thesis tables or explicit WAITING_FOR_DATA sections."""

import argparse
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.core.exceptions import ApplicationError
from app.evaluation.research_corpus import (
    DOCUMENTS_DIRECTORY,
    DATASET_PATH,
    EXPERIMENTS_PATH,
    RESULTS_DIRECTORY,
)
from app.evaluation.research_reporting import build_research_report


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--documents-directory", type=Path, default=DOCUMENTS_DIRECTORY)
    parser.add_argument("--dataset", type=Path, default=DATASET_PATH)
    parser.add_argument("--config", type=Path, default=EXPERIMENTS_PATH)
    parser.add_argument("--results-directory", type=Path, default=RESULTS_DIRECTORY)
    parser.add_argument(
        "--docs-directory", type=Path, default=Path(__file__).resolve().parents[2] / "docs"
    )
    args = parser.parse_args(argv)
    try:
        for path in build_research_report(
            args.documents_directory,
            args.dataset,
            args.config,
            args.results_directory,
            args.docs_directory,
        ):
            print(f"Report: {path}")
    except (ApplicationError, ValueError, OSError, KeyError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
