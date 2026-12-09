"""Read-only deployment preflight: no service starts, DNS changes or LLM calls."""

import argparse
from dataclasses import asdict
import json
import os
from pathlib import Path
import re
import subprocess
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.operations.production_config import (  # noqa: E402
    ProductionCheck,
    check_production_configuration,
)


def main(argv: list[str] | None = None) -> int:
    """Report safe, bounded results; Compose output is never echoed because it can contain credentials."""
    root = Path(__file__).resolve().parents[2]
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--env-file", type=Path, default=root / ".env.production")
    parser.add_argument("--skip-docker", action="store_true", help="Validate settings only; do not claim Compose validation")
    parser.add_argument("--json", action="store_true", help="Print safe machine-readable checks")
    args = parser.parse_args(argv)
    checks = check_production_configuration(args.env_file)
    if args.skip_docker:
        checks.append(ProductionCheck("compose", "SKIP", "Docker Compose validation was not requested"))
    elif not any(check.status == "FAIL" for check in checks):
        try:
            compose_path = root / "docker-compose.production.yml"
            referenced = set(re.findall(r"\$\{([A-Z][A-Z0-9_]*)", compose_path.read_text()))
            # Compose gives inherited shell values precedence over --env-file.
            # Remove every referenced setting and project override while keeping
            # Docker transport/context configuration available to its CLI.
            child_env = {name: value for name, value in os.environ.items()
                         if name not in referenced and not name.startswith("COMPOSE_")}
            result = subprocess.run([
                "docker", "compose", "--env-file", str(args.env_file.resolve()),
                "-f", str(compose_path), "config", "--quiet",
            ], cwd=root, env=child_env, capture_output=True, timeout=30, check=False)
            success = result.returncode == 0
        except (OSError, subprocess.TimeoutExpired):
            success = False
        checks.append(ProductionCheck("compose", "PASS" if success else "FAIL",
            "Standalone Compose configuration validated; services were not started" if success
            else "Compose validation failed or Docker Compose is unavailable; private diagnostic review required"))
    else:
        checks.append(ProductionCheck("compose", "SKIP", "Fix failed environment checks before Compose validation"))
    if args.json:
        print(json.dumps([asdict(check) for check in checks], ensure_ascii=False, indent=2))
    else:
        for check in checks:
            print(f"{check.status}: {check.name}: {check.message}")
    return 1 if any(check.status == "FAIL" for check in checks) else 0


if __name__ == "__main__":
    raise SystemExit(main())
