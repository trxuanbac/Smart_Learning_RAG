"""Rank measured configurations without changing any production setting."""

import argparse
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.evaluation.research_corpus import RESULTS_DIRECTORY
from app.evaluation.research_analysis import rank_experiments


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--input", type=Path, default=RESULTS_DIRECTORY / "retrieval_experiments.csv"
    )
    parser.add_argument("--output", type=Path, default=RESULTS_DIRECTORY / "experiment_ranking.csv")
    args = parser.parse_args(argv)
    try:
        rows = rank_experiments(args.input, args.output)
        eligible = [row for row in rows if row["rank"] is not None]
        print(
            f"Best observed comparable run: {eligible[0]['experiment_id']}"
            if eligible
            else "No comparable run has all ranking metrics"
        )
        print(f"Ranking: {args.output}. Production configuration unchanged.")
    except (ValueError, OSError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
