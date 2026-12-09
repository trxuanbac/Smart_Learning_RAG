"""Measure bounded read-only HTTP load against an explicitly local server."""

from __future__ import annotations

import argparse
import asyncio
import json
import os
from pathlib import Path
import re
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.operations.load_probe import ALLOWED_ENDPOINTS, LoadProbeConfig, measure_local_endpoints


def main(argv: list[str] | None = None) -> int:
    """Read an optional token from environment; output contains aggregate measurements only."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-url", default="http://127.0.0.1:8000")
    parser.add_argument("--endpoint", action="append", choices=sorted(ALLOWED_ENDPOINTS))
    parser.add_argument("--requests", type=int, default=50)
    parser.add_argument("--concurrency", type=int, default=2)
    parser.add_argument("--requests-per-second", type=float, default=5)
    parser.add_argument("--timeout", type=float, default=5)
    parser.add_argument("--duration", type=float, default=30)
    parser.add_argument("--token-env", default="LOCAL_LOAD_BEARER_TOKEN", help="Environment variable name; never put the token in CLI arguments")
    parser.add_argument("--output", type=Path, help="New JSON file; existing measurements are never overwritten")
    args = parser.parse_args(argv)
    try:
        configuration = LoadProbeConfig(
            base_url=args.base_url, paths=tuple(args.endpoint or ["/health"]), requests=args.requests,
            concurrency=args.concurrency, requests_per_second=args.requests_per_second,
            timeout_seconds=args.timeout, duration_seconds=args.duration,
        )
        if not re.fullmatch(r"[A-Z][A-Z0-9_]{0,127}", args.token_env):
            raise ValueError("Supply an uppercase environment variable name for --token-env")
        if args.output is not None and (args.output.exists() or args.output.is_symlink()):
            raise ValueError("Output already exists; select a new measurement file")
        token = os.environ.get(args.token_env) or None
        result = asyncio.run(measure_local_endpoints(configuration, token=token))
        rendered = json.dumps(result, ensure_ascii=False, indent=2) + "\n"
        if args.output is not None:
            args.output.parent.mkdir(parents=True, exist_ok=True)
            with args.output.open("x", encoding="utf-8") as stream:
                stream.write(rendered)
        print(rendered, end="")
        return 0 if result["failed_requests"] == 0 and result["completed_requests"] > 0 else 1
    except (ValueError, OSError):
        # Neither transport messages nor supplied token values belong in logs.
        print("Error: invalid loopback origin, endpoint, bounded options, token format, or output file; no private details logged.", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
