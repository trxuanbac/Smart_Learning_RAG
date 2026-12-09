"""Use host Python 3 and Docker; no backend environment or host pg_dump needed."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.operations.compose_backup import main  # noqa: E402


if __name__ == "__main__":
    raise SystemExit(main())
