"""Catch stale sources, unpinned packages and untrusted lock contents offline."""

import hashlib
import json
from pathlib import Path

import pytest

from app.operations.dependency_lock import check_dependency_locks, parse_hash_lock


def test_hash_lock_requires_exact_versions_and_valid_hashes() -> None:
    assert parse_hash_lock("torch==2.14.1+cpu \\\n    --hash=sha256:" + "a" * 64 + "\n") == {"torch": "2.14.1+cpu"}
    for text in ("httpx>=0.28\n", "httpx==0.28.1\n", "-r private.txt\n", "--extra-index-url https://evil.test\n", "httpx @ https://evil.test/a.whl\n"):
        with pytest.raises(ValueError):
            parse_hash_lock(text)


def _fixture(tmp_path: Path) -> Path:
    root = tmp_path / "backend"
    folder = root / "requirements-locks"
    folder.mkdir(parents=True)
    sources = {}
    for name in ("requirements.txt", "requirements-dev.txt", "requirements-tooling.in"):
        data = b"# synthetic source only\n"
        (root / name).write_bytes(data)
        sources[name] = hashlib.sha256(data).hexdigest()
    outputs = {}
    for target in ("linux-amd64", "linux-arm64", "torch-cpu", "tooling"):
        data = ("torch==2.14.1+cpu --hash=sha256:" + "a" * 64 + "\n").encode()
        (folder / f"{target}.lock").write_bytes(data)
        outputs[f"{target}.lock"] = {"sha256": hashlib.sha256(data).hexdigest(), "package_count": 1}
    (folder / "manifest.json").write_text(json.dumps({
        "schema_version": 1, "python_version": "3.12",
        "resolver": {"name": "uv", "version": "0.13.5"},
        "sources": sources, "locks": outputs,
    }))
    return root


def test_source_edit_requires_regeneration(tmp_path: Path) -> None:
    root = _fixture(tmp_path)
    assert check_dependency_locks(root)["status"] == "valid"
    (root / "requirements.txt").write_text("new-source")
    with pytest.raises(ValueError, match="source"):
        check_dependency_locks(root)


def test_lock_edit_is_detected_before_install(tmp_path: Path) -> None:
    root = _fixture(tmp_path)
    (root / "requirements-locks/linux-amd64.lock").write_text("new-content")
    with pytest.raises(ValueError, match="hash"):
        check_dependency_locks(root)


def test_cuda_torch_cannot_enter_cpu_runtime_lock(tmp_path: Path) -> None:
    root = _fixture(tmp_path)
    lock = root / "requirements-locks/linux-amd64.lock"
    data = ("torch==2.14.1 --hash=sha256:" + "a" * 64 + "\n").encode()
    lock.write_bytes(data)
    manifest = root / "requirements-locks/manifest.json"
    decoded = json.loads(manifest.read_text())
    decoded["locks"][lock.name]["sha256"] = hashlib.sha256(data).hexdigest()
    manifest.write_text(json.dumps(decoded))
    with pytest.raises(ValueError, match="CPU"):
        check_dependency_locks(root)


def test_malformed_manifest_entry_is_a_clear_validation_failure(tmp_path: Path) -> None:
    root = _fixture(tmp_path)
    path = root / "requirements-locks/manifest.json"
    manifest = json.loads(path.read_text())
    manifest["locks"]["linux-amd64.lock"] = "invalid-entry"
    path.write_text(json.dumps(manifest))
    with pytest.raises(ValueError, match="manifest"):
        check_dependency_locks(root)


def test_checked_in_locks_are_consistent() -> None:
    result = check_dependency_locks(Path(__file__).resolve().parents[2])
    assert result["status"] == "valid"
    assert result["python_version"] == "3.12"

