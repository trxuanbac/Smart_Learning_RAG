"""Evaluate OOS questions using an explicit, reproducible exact refusal rule."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.evaluation.research_cli import run_answer_evaluation


def main(argv: list[str] | None = None) -> int:
    return run_answer_evaluation(argv, out_of_scope=True)


if __name__ == "__main__":
    raise SystemExit(main())
