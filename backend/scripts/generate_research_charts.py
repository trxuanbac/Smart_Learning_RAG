"""Generate only charts supported by measured CSV or completed manual scores."""

import argparse
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.evaluation.research_corpus import RESULTS_DIRECTORY
from app.evaluation.research_visualization import generate_research_charts


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--results-directory", type=Path, default=RESULTS_DIRECTORY)
    parser.add_argument(
        "--output-directory",
        type=Path,
        default=Path(__file__).resolve().parents[2] / "docs/figures",
    )
    args = parser.parse_args(argv)
    try:
        paths = generate_research_charts(args.results_directory, args.output_directory)
        for path in paths:
            print(f"Figure: {path}")
        if not paths:
            print(
                "WAITING_FOR_DATA: no measured results or completed correctness scores; no charts created."
            )
    except (ValueError, OSError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
