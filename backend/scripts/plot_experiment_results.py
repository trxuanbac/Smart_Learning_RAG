"""Create figures only after real experiment results exist."""

import argparse
import csv
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.evaluation.plotting import plot_experiment_results


def main(argv: list[str] | None = None) -> int:
    """Report missing/empty/invalid measurements without inventing a chart."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv_path", type=Path)
    parser.add_argument(
        "--output-directory",
        type=Path,
        default=Path(__file__).resolve().parents[2] / "docs/figures",
    )
    args = parser.parse_args(argv)
    try:
        for path in plot_experiment_results(args.csv_path, args.output_directory):
            print(f"Figure: {path}")
    except (ValueError, OSError, csv.Error) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
