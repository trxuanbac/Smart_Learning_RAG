"""Validate committed Linux CPU hash locks and source provenance without network."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
import re
from typing import Any


SOURCE_NAMES = ("requirements.txt", "requirements-dev.txt", "requirements-tooling.in")
LOCK_NAMES = ("linux-amd64.lock", "linux-arm64.lock", "torch-cpu.lock", "tooling.lock")
RESOLVER_VERSION = "0.13.5"
CPU_INDEX = "https://download.pytorch.org/whl/cpu"


def parse_hash_lock(text: str) -> dict[str, str]:
    """Require exact pins and at least one SHA256 hash for every package."""
    logical_lines = text.replace("\\\n", " ").splitlines()
    packages: dict[str, str] = {}
    for line in logical_lines:
        stripped = line.strip()
        if not stripped or stripped.startswith("#"):
            continue
        match = re.fullmatch(
            r"([A-Za-z0-9][A-Za-z0-9_.-]*)(?:\[[A-Za-z0-9_,.-]+\])?"
            r"==([A-Za-z0-9][A-Za-z0-9.+!_-]*)"
            r"((?:\s+--hash=sha256:[a-f0-9]{64})+)", stripped,
        )
        if match is None:
            raise ValueError("Every lock package must have an exact version and SHA256 hashes")
        name = re.sub(r"[-_.]+", "-", match.group(1)).lower()
        if name in packages:
            raise ValueError("Duplicate package in lock")
        packages[name] = match.group(2)
    if not packages:
        raise ValueError("Lock contains no pinned packages")
    return packages


def build_lock_manifest(backend: Path, directory: Path) -> dict[str, Any]:
    """Bind generated lock bytes to the public requirement source files."""
    return {
        "schema_version": 1,
        "python_version": "3.12",
        "resolver": {"name": "uv", "version": RESOLVER_VERSION},
        "runtime_platforms": {"linux-amd64": "x86_64-unknown-linux-gnu", "linux-arm64": "aarch64-unknown-linux-gnu"},
        "package_indexes": ["https://pypi.org/simple", CPU_INDEX],
        "sources": {name: hashlib.sha256((backend / name).read_bytes()).hexdigest() for name in SOURCE_NAMES},
        "locks": {
            name: {
                "sha256": hashlib.sha256((directory / name).read_bytes()).hexdigest(),
                "package_count": len(parse_hash_lock((directory / name).read_text(encoding="utf-8"))),
            }
            for name in LOCK_NAMES
        },
    }


def check_dependency_locks(backend: Path) -> dict[str, Any]:
    """Reject drift, injected directives, unpinned wheels and CUDA runtime pins."""
    folder = backend / "requirements-locks"
    manifest = json.loads((folder / "manifest.json").read_text(encoding="utf-8"))
    if not isinstance(manifest, dict) or manifest.get("schema_version") != 1 or manifest.get("python_version") != "3.12":
        raise ValueError("Unsupported dependency lock manifest")
    if manifest.get("resolver") != {"name": "uv", "version": RESOLVER_VERSION}:
        raise ValueError("Unexpected lock resolver; regenerate with the pinned tooling")
    if not isinstance(manifest.get("sources"), dict) or not isinstance(manifest.get("locks"), dict):
        raise ValueError("Dependency lock manifest must contain source and output mappings")
    if set(manifest["sources"]) != set(SOURCE_NAMES) or set(manifest["locks"]) != set(LOCK_NAMES):
        raise ValueError("Dependency lock manifest has an unexpected source or output set")
    if any(not isinstance(entry, dict) for entry in manifest["locks"].values()):
        raise ValueError("Dependency lock manifest output entry must be an object")
    for name in SOURCE_NAMES:
        if hashlib.sha256((backend / name).read_bytes()).hexdigest() != manifest["sources"][name]:
            raise ValueError(f"Requirement source changed: {name}; regenerate dependency locks")
    counts = {}
    cpu_versions: set[str] = set()
    for name in LOCK_NAMES:
        data = (folder / name).read_bytes()
        if hashlib.sha256(data).hexdigest() != manifest["locks"][name].get("sha256"):
            raise ValueError(f"Dependency lock hash mismatch: {name}")
        packages = parse_hash_lock(data.decode("utf-8"))
        if len(packages) != manifest["locks"][name].get("package_count"):
            raise ValueError("Dependency lock package count mismatch")
        if name != "tooling.lock" and (
            not packages.get("torch", "").endswith("+cpu")
            or any(package.startswith("nvidia-") or package == "triton" for package in packages)
        ):
            raise ValueError("Runtime lock must contain CPU PyTorch without CUDA dependencies")
        if name != "tooling.lock":
            cpu_versions.add(packages["torch"])
        counts[name] = len(packages)
    if len(cpu_versions) != 1:
        raise ValueError("CPU PyTorch version must agree across both architectures and bootstrap")
    return {"status": "valid", "python_version": "3.12", "package_counts": counts}
