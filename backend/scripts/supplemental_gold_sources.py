"""Prepare/validate draft source sidecars; never evaluate or approve research."""

import argparse
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.exceptions import EvaluationDatasetError
from app.evaluation.supplemental_gold import load_supplemental_gold, prepare_supplemental_gold


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    prepare = commands.add_parser("prepare", help="Copy existing CSV labels to a new draft")
    prepare.add_argument("--dataset", required=True, type=Path)
    prepare.add_argument("--output", required=True, type=Path)
    validate = commands.add_parser("validate", help="Check a sidecar against its exact CSV")
    validate.add_argument("--dataset", required=True, type=Path)
    validate.add_argument("--sidecar", required=True, type=Path)
    args = parser.parse_args(argv)
    try:
        if args.command == "prepare":
            gold = prepare_supplemental_gold(args.dataset, args.output)
            print(f"Draft sidecar: {args.output}")
        else:
            gold = load_supplemental_gold(args.dataset, args.sidecar)
            print("Supplemental source structure and CSV hash are valid.")
    except (EvaluationDatasetError, ValueError, OSError) as error:
        print(f"Error: {error}", file=sys.stderr)
        return 1
    print(f"Questions: {len(gold.questions)}; origin: {gold.origin}; independent approval: NOT_RECORDED")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
