"""Prepare a blank human-review packet from frozen questions/source notes."""

import argparse
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.core.exceptions import EvaluationDatasetError
from app.evaluation.review_workbook import build_question_review_workbook

ROOT = Path(__file__).resolve().parents[2]


def main() -> int:
    """No LLM calls, judgments, signatures or changes to the official CSV."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--dataset",
        type=Path,
        default=ROOT / "backend/data/research/evaluation/questions_holdout.csv",
    )
    parser.add_argument(
        "--source-review",
        type=Path,
        default=ROOT / "backend/data/research/evaluation/holdout_source_review.json",
    )
    parser.add_argument("--output-directory", type=Path, default=ROOT / "docs/review/holdout-v1")
    parser.add_argument("--protocol", type=Path, default=ROOT / "docs/research/study_protocol.json")
    args = parser.parse_args()
    try:
        if not args.output_directory.resolve().is_relative_to(ROOT):
            raise ValueError("Review output must stay within this repository")
        protocol = json.loads(args.protocol.read_text(encoding="utf-8"))
        corpus_hashes = {item["document_id"]: item["sha256"] for item in protocol["corpus"]}
        result = build_question_review_workbook(
            args.dataset,
            args.source_review,
            args.output_directory,
            expected_document_sha256=corpus_hashes,
        )
    except (ValueError, OSError, KeyError, TypeError, EvaluationDatasetError) as exc:
        print(f"Review packet failed: {exc}", file=sys.stderr)
        return 1
    print(f"Review packet: {args.output_directory.resolve()}")
    print(f"Questions: {result['question_count']}; independent human approval: NOT_RECORDED")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
