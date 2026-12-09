"""Create a private production environment file without contacting any service."""

import argparse
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.operations.production_config import (  # noqa: E402
    ProductionConfigurationError,
    prepare_production_configuration,
)


def main(argv: list[str] | None = None) -> int:
    """Require an actual domain; never overwrite existing settings or print secrets."""
    root = Path(__file__).resolve().parents[2]
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--domain", required=True, help="Public DNS hostname, without scheme/path/port")
    parser.add_argument("--email", required=True, help="Operator email for certificate notifications")
    parser.add_argument("--output", type=Path, default=root / ".env.production")
    parser.add_argument("--from-backend-env", type=Path, help="Opt-in copy of allowlisted model/provider settings from a private local file")
    args = parser.parse_args(argv)
    try:
        prepare_production_configuration(args.domain, args.email, args.output, args.from_backend_env)
    except ProductionConfigurationError as exc:
        print(str(exc), file=sys.stderr)
        return 1
    print("Private production configuration created (0600). Existing settings were not overwritten.")
    print("Run check_production.py before deployment; missing provider settings require private editing.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
