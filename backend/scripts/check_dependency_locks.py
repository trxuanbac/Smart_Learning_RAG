"""Check dependency lock provenance offline before installation or CI tests."""

import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.operations.dependency_lock import check_dependency_locks


def main() -> int:
    """Exit nonzero for source drift, malformed pins or missing lock artifacts."""
    try:
        print(json.dumps(check_dependency_locks(Path(__file__).resolve().parents[1]), indent=2))
    except (ValueError, OSError, KeyError, TypeError):
        print("Dependency locks are stale or invalid; run scripts/regenerate_dependency_locks.py.", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
