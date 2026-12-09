"""Record explicit real UAT observations and export private, pseudonymous reports offline."""

import argparse
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.evaluation.uat import (
    MAX_RECORD_BYTES,
    export_uat_study,
    initialize_uat_study,
    record_uat_observation,
)


def main(argv: list[str] | None = None) -> int:
    """Never execute user tasks, synthesize study results or read database configuration."""
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    for name in ("init", "record", "export"):
        command = commands.add_parser(name)
        command.add_argument("--directory", type=Path, required=True)
        if name == "record":
            command.add_argument("--input", type=Path, required=True)
        elif name == "export":
            command.add_argument("--output-directory", type=Path, required=True)
    args = parser.parse_args(argv)
    try:
        if args.command == "init":
            initialize_uat_study(args.directory)
            print("Empty private UAT study initialized; no participants or results recorded.")
        elif args.command == "record":
            if args.input.stat().st_size > MAX_RECORD_BYTES:
                raise ValueError("Observed task JSON exceeds the supported input limit")
            record_uat_observation(args.directory, json.loads(args.input.read_bytes()))
            print("Facilitator-supplied observation recorded; not independently verified.")
        else:
            summary = export_uat_study(args.directory, args.output_directory)
            print(f"{summary['status']}: {summary['observation_count']} recorded task observations.")
        return 0
    except (ValueError, OSError):
        print(
            "Error: invalid UAT input, unavailable or busy private storage, or existing output; no private input details logged.",
            file=sys.stderr,
        )
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
