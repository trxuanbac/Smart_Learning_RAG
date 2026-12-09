"""Run from any working directory with the backend Python environment."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.operations.recovery_cli import main  # noqa: E402


if __name__ == "__main__":
    raise SystemExit(main("restore"))
