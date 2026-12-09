"""Export the completed frozen development/holdout study from Research Web jobs."""

import argparse
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.core.config import Settings
from app.core.exceptions import ApplicationError
from app.evaluation.web_reporting import export_web_study


def main(argv: list[str] | None = None) -> int:
    """Use configured research storage; never print Settings, credentials or audits."""
    root = Path(__file__).resolve().parents[2]
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--runtime-root", type=Path)
    parser.add_argument("--protocol", type=Path, default=root / "docs/research/study_protocol.json")
    parser.add_argument("--study-state", type=Path, default=root / "docs/research/study_state.json")
    parser.add_argument("--output-directory", type=Path, default=root / "docs/research/results")
    parser.add_argument(
        "--retrieval-only",
        action="store_true",
        help="Export verified retrieval measurements with incomplete_generation status; omit answer stages",
    )
    args = parser.parse_args(argv)
    try:
        runtime = (
            args.runtime_root if args.runtime_root is not None else Settings().research_storage_path
        )
        summary = export_web_study(
            runtime,
            args.protocol,
            args.study_state,
            args.output_directory,
            retrieval_only=args.retrieval_only,
        )
    except (ApplicationError, ValueError, OSError, KeyError, TypeError) as exc:
        print(f"Study export failed: {exc}", file=sys.stderr)
        return 1
    print(
        json.dumps(
            {
                "output_directory": str(args.output_directory.resolve()),
                "status": summary["status"],
                "development_questions": summary["development"]["dataset"]["total_questions"],
                "holdout_questions": summary["holdout"]["dataset"]["total_questions"],
            },
            indent=2,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
