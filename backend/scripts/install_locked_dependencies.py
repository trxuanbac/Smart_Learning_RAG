"""Install checked Linux Python3.12 CPU locks into the active environment."""

from __future__ import annotations

import argparse
from pathlib import Path
import platform
import subprocess
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.operations.dependency_lock import CPU_INDEX, check_dependency_locks


def environment_target(system: str, machine: str, version: tuple[int, int]) -> str:
    """Fail closed rather than installing a lock for a different interpreter/ABI."""
    if system != "Linux" or version != (3, 12) or machine not in {"x86_64", "aarch64"}:
        raise ValueError("Use Python 3.12 on Linux amd64 or arm64 for these locks")
    return "linux-amd64.lock" if machine == "x86_64" else "linux-arm64.lock"


def main(argv: list[str] | None = None) -> int:
    """Hash-check CPU Torch first, then all dependencies from PyPI; no CUDA."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--include-tooling", action="store_true")
    args = parser.parse_args(argv)
    try:
        name = environment_target(platform.system(), platform.machine(), sys.version_info[:2])
        backend = Path(__file__).resolve().parents[1]
        check_dependency_locks(backend)
        folder = backend / "requirements-locks"
        base = [sys.executable, "-m", "pip", "install", "--require-hashes", "--only-binary=:all:"]
        subprocess.run([*base, "--no-deps", "--index-url", CPU_INDEX, "-r", str(folder / "torch-cpu.lock")], check=True)
        arguments = [*base, "-r", str(folder / name)]
        if args.include_tooling:
            arguments.extend(["-r", str(folder / "tooling.lock")])
        subprocess.run(arguments, check=True)
        subprocess.run([sys.executable, "-m", "pip", "check"], check=True)
        return 0
    except (ValueError, OSError, subprocess.CalledProcessError):
        print("Locked installation failed; check Python/platform, lock provenance and package download output.", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
