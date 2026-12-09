"""Run real in-scope RAG answers only after the user selects a configuration."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.evaluation.research_cli import run_answer_evaluation


def main(argv: list[str] | None = None) -> int:
    return run_answer_evaluation(argv)


if __name__ == "__main__":
    raise SystemExit(main())
