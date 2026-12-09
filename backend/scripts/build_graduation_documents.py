"""Export authored Vietnamese thesis and defense slides using local tools."""

import argparse
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.evaluation.graduation_documents import REPOSITORY, build_graduation_documents


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--project-root", type=Path, default=REPOSITORY)
    parser.add_argument("--manuscript", type=Path, default=Path("docs/thesis/manuscript.md"))
    parser.add_argument("--slides", type=Path, default=Path("docs/defense/slides.md"))
    parser.add_argument("--output-dir", type=Path, default=Path("docs/submission"))
    parser.add_argument("--pandoc", type=Path, help="Pandoc executable; otherwise find it on PATH")
    parser.add_argument("--pdf", action="store_true", help="Also print a real PDF with local Playwright Chromium")
    arguments = parser.parse_args(argv)
    try:
        manifest = build_graduation_documents(**vars(arguments))
    except (ValueError, OSError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1
    print(f"Document manifest: {manifest}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
