"""Classify recorded retrieval errors without assuming missing evidence."""

import argparse
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.core.config import get_settings
from app.evaluation.research_corpus import RESULTS_DIRECTORY
from app.evaluation.research_analysis import analyze_retrieval_errors


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, default=RESULTS_DIRECTORY / "retrieval_details.csv")
    parser.add_argument(
        "--output", type=Path, default=RESULTS_DIRECTORY / "retrieval_error_analysis.csv"
    )
    parser.add_argument("--score-threshold", type=float, default=None)
    args = parser.parse_args(argv)
    try:
        threshold = (
            args.score_threshold
            if args.score_threshold is not None
            else get_settings().rag_score_threshold
        )
        rows = analyze_retrieval_errors(args.input, args.output, threshold)
        print(f"Questions with observed error/review flags: {len(rows)}. Output: {args.output}")
    except (ValueError, OSError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
