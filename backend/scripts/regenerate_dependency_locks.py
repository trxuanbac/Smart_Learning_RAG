"""Resolve both Linux Python3.12 CPU targets in an isolated Docker container."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.operations.dependency_lock import CPU_INDEX, LOCK_NAMES, RESOLVER_VERSION, build_lock_manifest, parse_hash_lock


def main(argv: list[str] | None = None) -> int:
    """Regenerate locks deliberately; network access is needed only here/install."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--image", default="python:3.12-slim", help="Python3.12 Linux resolver image (no live app or volumes)")
    args = parser.parse_args(argv)
    backend = Path(__file__).resolve().parents[1]
    target = backend / "requirements-locks"
    if shutil.which("docker") is None:
        print("Docker is required; no lock files were changed.", file=sys.stderr)
        return 1
    # The bootstrap itself is pinned and hash checked. Its existing lock must
    # already contain the selected uv version; changing uv is a reviewed step.
    if parse_hash_lock((target / "tooling.lock").read_text())["uv"] != RESOLVER_VERSION:
        print("Bootstrap resolver version differs from the selected resolver.", file=sys.stderr)
        return 1
    try:
        with TemporaryDirectory(prefix="smart-learning-rag-locks-") as temporary:
            work = Path(temporary)
            shutil.copyfile(backend / "requirements.txt", work / "requirements.txt")
            shutil.copyfile(backend / "requirements-tooling.in", work / "tooling.in")
            shutil.copyfile(target / "tooling.lock", work / "bootstrap.lock")
            driver = (
                "import subprocess,sys; assert sys.version_info[:2]==(3,12); "
                "subprocess.run([sys.executable,'-m','pip','install','--require-hashes','-r','/work/bootstrap.lock'],check=True); "
                "targets=[('linux-amd64','x86_64-unknown-linux-gnu'),('linux-arm64','aarch64-unknown-linux-gnu')]; "
                f"[subprocess.run(['uv','pip','compile','/work/requirements.txt','--python-version','3.12','--python-platform',platform,'--extra-index-url',{CPU_INDEX!r},'--index-strategy','unsafe-best-match','--generate-hashes','--no-emit-index-url','--no-annotate','--output-file','/work/'+name+'.lock'],check=True) for name,platform in targets]; "
                "subprocess.run(['uv','pip','compile','/work/tooling.in','--python-version','3.12','--universal','--generate-hashes','--no-annotate','--output-file','/work/tooling.lock'],check=True)"
            )
            subprocess.run([
                "docker", "run", "--rm", "--user", "root", "--entrypoint", "python",
                "--mount", f"type=bind,source={work},target=/work", args.image, "-c", driver,
            ], check=True)
            for name in ("linux-amd64.lock", "linux-arm64.lock", "tooling.lock"):
                lines = (work / name).read_text().splitlines()
                content = "\n".join(line for line in lines if not line.startswith("#")) + "\n"
                parse_hash_lock(content)
                (work / name).write_text("# Regenerate with scripts/regenerate_dependency_locks.py.\n" + content)
            torch_lines = [
                next(line for line in (work / name).read_text().replace("\\\n", " ").splitlines() if line.startswith("torch=="))
                for name in ("linux-amd64.lock", "linux-arm64.lock")
            ]
            if torch_lines[0] != torch_lines[1]:
                raise ValueError("CPU Torch pins/hashes differ between architectures; review before replacing locks")
            (work / "torch-cpu.lock").write_text("# CPU wheel only; install --no-deps before the full lock.\n" + torch_lines[0] + "\n")
            manifest = build_lock_manifest(backend, work)
            for name in LOCK_NAMES:
                (target / name).write_bytes((work / name).read_bytes())
            (target / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
        print("Dependency locks regenerated. Verify clean hash installation and tests before accepting the update.")
        return 0
    except (OSError, ValueError, subprocess.CalledProcessError, KeyError):
        print("Lock regeneration failed; inspect resolver output. Do not use incomplete artifacts.", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
