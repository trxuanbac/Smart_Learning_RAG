"""Create a reproducible source ZIP while excluding private operational files."""

import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import tempfile
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo
import sys


REPOSITORY = Path(__file__).resolve().parents[2]
PREFIX = "smart-learning-rag/"
SOURCE_DIRECTORIES = {"backend", "frontend", "docs", "scripts", "deploy", ".github"}
ROOT_FILES = {
    "README.md", "LICENSE", "LICENSE.md", "COPYING", "docker-compose.yml", "docker-compose.yaml",
    "compose.yml", "compose.yaml", "Makefile", "justfile", "pyproject.toml", ".gitignore",
    ".dockerignore", ".python-version", ".editorconfig", ".env.example", ".env.docker.example",
    "docker-compose.production.yml", ".env.production.example", ".gitattributes",
}
ENV_TEMPLATES = {".env.example", ".env.docker.example", ".env.production.example"}
EXCLUDED_COMPONENTS = {
    ".git", ".aws", ".ssh", ".codex", ".agents", ".venv", ".runtime", "venv", "env", "node_modules",
    "dist", "build", "coverage", ".coverage", "htmlcov", ".pytest_cache", ".ruff_cache",
    ".mypy_cache", ".cache", "__pycache__", "test-results", "playwright-report", "blob-report",
    "uploads", "private", "secrets", "credentials", "logs", "tmp", "temp",
}
EXCLUDED_NAMES = {
    ".DS_Store", ".npmrc", ".netrc", "credentials.json", "service-account.json", "service_account.json",
    "token.json", "tokens.json", "cookies.json", "storage-state.json", "storage_state.json",
    "auth.json", "id_rsa", "id_ed25519", "source_manifest.json", "SOURCE_MANIFEST.json",
}
EXCLUDED_SUFFIXES = {
    ".docx", ".pptx", ".pdf", ".zip", ".tar", ".gz", ".7z", ".rar", ".sqlite", ".sqlite3",
    ".db", ".pyc", ".pyo", ".log", ".pem", ".key", ".p12", ".pfx", ".tsbuildinfo",
}
# A path allowlist is deliberate: another CSV in uploads/runtime is still private.
PUBLIC_DATA_FILES = {
    "backend/data/evaluation/README.md",
    "backend/data/evaluation/questions.csv",
    "backend/data/evaluation/experiments.yaml",
    "backend/data/research/README.md",
    "backend/data/research/evaluation/questions.csv",
    "backend/data/research/evaluation/questions_holdout.csv",
    "backend/data/research/evaluation/questions_holdout_v2.csv",
    "backend/data/research/evaluation/holdout_source_review_v2.json",
    "backend/data/research/evaluation/experiments.yaml",
    "backend/data/research/evaluation/document_sources.json",
    "backend/data/research/evaluation/holdout_source_review.json",
    "backend/data/research/evaluation/answer_evaluation.csv",
}
SECRET_PATTERNS = [
    re.compile(rb"\bAIza[0-9A-Za-z_-]{30,}\b"),
    re.compile(rb"\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{20,}\b"),
    re.compile(rb"\b(?:AKIA|ASIA)[A-Z0-9]{16}\b"),
    re.compile(rb"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----"),
]
# This existing regression test deliberately injects a synthetic provider key
# into an exception to verify redaction. Keep its source intact; the exception
# is pinned to both the exact path and exact fixture hash, never a key prefix.
SYNTHETIC_FIXTURE_HASHES = {
    "backend/tests/business/test_research_job_safety.py": {
        "bc9ff70b8ec173a8e1b53af1f4d83f5f1b5bd90a1028a4413ae14f3a8e11fd0a",
    },
}
SENSITIVE_TEMPLATE_KEY = re.compile(r"(?:^|_)(?:API_KEY|SECRET(?:_KEY)?|PASSWORD|ACCESS_TOKEN|REFRESH_TOKEN|PRIVATE_KEY|CLIENT_SECRET|TOKEN)$")


def _inside(root: Path, target: Path | str, label: str) -> Path:
    path = Path(target)
    resolved = (path if path.is_absolute() else root / path).resolve()
    if not resolved.is_relative_to(root):
        raise ValueError(f"{label} must stay within the project")
    return resolved


def _selected(relative: Path, *, directory: bool = False) -> bool:
    parts = relative.parts
    # ".venv*" also covers renamed or backup virtualenvs such as ".venv.old".
    if not parts or any(
        part in EXCLUDED_COMPONENTS or part.startswith((".graduation-build-", ".venv")) for part in parts
    ):
        return False
    if parts[:2] == ("docs", "submission"):
        return False
    if any(part.startswith(".env") and part not in ENV_TEMPLATES for part in parts):
        return False
    if parts[0] not in SOURCE_DIRECTORIES:
        return len(parts) == 1 and relative.name in ROOT_FILES and not directory
    if parts[:2] == ("backend", "data"):
        name = relative.as_posix()
        return any(public.startswith(name + "/") for public in PUBLIC_DATA_FILES) if directory else name in PUBLIC_DATA_FILES
    if not directory and (relative.name in EXCLUDED_NAMES or relative.suffix.lower() in EXCLUDED_SUFFIXES):
        return False
    return True


def _check_content(relative: Path, content: bytes) -> None:
    known_fixtures = SYNTHETIC_FIXTURE_HASHES.get(relative.as_posix(), set())
    for pattern in SECRET_PATTERNS:
        for match in pattern.finditer(content):
            if hashlib.sha256(match.group()).hexdigest() not in known_fixtures:
                raise ValueError(f"Possible secret credential in selected source: {relative.as_posix()} (value withheld)")
    if relative.name not in ENV_TEMPLATES:
        return
    text = content.decode("utf-8")
    for line in text.splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("#") or "=" not in stripped:
            continue
        key, value = stripped.removeprefix("export ").split("=", 1)
        key = key.strip()
        value = value.split("#", 1)[0].strip().strip("\"'")
        if SENSITIVE_TEMPLATE_KEY.search(key) and value:
            raise ValueError(f"Template {relative.as_posix()} must keep {key} empty (value withheld)")
        if key.endswith("DATABASE_URL"):
            password = re.search(r"://[^:/@\s]+:([^@/\s]+)@", value)
            if password and password.group(1).lower() not in {"change-me", "changeme", "<password>", "your_password"}:
                raise ValueError(f"Template {relative.as_posix()} contains a non-placeholder database password (value withheld)")


def _members(root: Path) -> list[tuple[str, bytes, int]]:
    members = []
    for directory, directories, files in os.walk(root, followlinks=False):
        base = Path(directory)
        retained = []
        for name in sorted(directories):
            candidate = base / name
            if not _selected(candidate.relative_to(root), directory=True):
                continue
            _inside(root, candidate, "Directory symlink")
            if candidate.is_symlink():
                raise ValueError(f"Directory symlinks are not packaged: {candidate.relative_to(root)}")
            retained.append(name)
        directories[:] = retained
        for name in sorted(files):
            candidate = base / name
            relative = candidate.relative_to(root)
            if not _selected(relative):
                continue
            if candidate.is_symlink():
                raise ValueError(f"File symlinks are not packaged: {relative}")
            _inside(root, candidate, "Source symlink")
            if not candidate.is_file():
                raise ValueError(f"Selected source is not a regular file: {relative}")
            if candidate.stat().st_size > 50 * 1024 * 1024:
                raise ValueError(f"Unexpectedly large selected source: {relative}")
            content = candidate.read_bytes()
            _check_content(relative, content)
            mode = 0o755 if candidate.stat().st_mode & 0o111 else 0o644
            members.append((relative.as_posix(), content, mode))
    if not members:
        raise ValueError("No authored source files found in project")
    return sorted(members)


def _zip_member(archive: ZipFile, name: str, content: bytes, mode: int = 0o644) -> None:
    information = ZipInfo(PREFIX + name, date_time=(1980, 1, 1, 0, 0, 0))
    information.compress_type = ZIP_DEFLATED
    information.external_attr = (0o100000 | mode) << 16
    archive.writestr(information, content)


def package_graduation_source(
    *, project_root: Path | str = REPOSITORY,
    output: Path | str = "docs/submission/smart-learning-rag-source.zip",
) -> Path:
    """Package only selected authored files and return the ZIP path.

    The inner manifest hashes source members and excludes itself. The external
    source_manifest.json also hashes the complete ZIP without recursive hashes.
    Environment files and excluded runtime trees are never read.
    """
    root = Path(project_root).resolve()
    if not root.is_dir():
        raise ValueError("Project root is missing")
    destination = _inside(root, output, "Output ZIP")
    if destination.suffix != ".zip" or destination.is_dir():
        raise ValueError("Output ZIP must be a .zip file within the project")
    manifest_path = _inside(root, destination.parent / "source_manifest.json", "Output manifest")
    members = _members(root)
    if any(root / name == destination for name, _, _ in members):
        raise ValueError("Output ZIP would overwrite a selected source")
    manifest = {
        "schema_version": 1,
        "archive_prefix": PREFIX,
        "file_count": len(members),
        "files": {
            name: {"sha256": hashlib.sha256(content).hexdigest(), "size_bytes": len(content)}
            for name, content, _ in members
        },
        "hash_scope": "Source members only; SOURCE_MANIFEST.json excludes its own hash.",
        "exclusions": [
            "Local .env files and credentials; only empty-key example templates are allowed.",
            "Uploaded PDFs, runtime jobs, indexes, models and backend/data paths outside the explicit public-data allowlist.",
            "Installed dependencies, caches, builds, browser artifacts and test outputs.",
            "Generated submission documents, archives and docs/submission itself.",
        ],
    }
    destination.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix=".source-package-", dir=destination.parent) as temporary:
        staging = Path(temporary)
        temporary_zip = staging / destination.name
        with ZipFile(temporary_zip, "w") as archive:
            for name, content, mode in members:
                _zip_member(archive, name, content, mode)
            _zip_member(archive, "SOURCE_MANIFEST.json", (json.dumps(manifest, ensure_ascii=False, indent=2) + "\n").encode("utf-8"))
        with ZipFile(temporary_zip) as archive:
            if archive.testzip() is not None:
                raise ValueError("Source ZIP failed its integrity check")
        outer = {
            **manifest,
            "built_at_utc": datetime.now(timezone.utc).isoformat(),
            "archive": {
                "path": destination.relative_to(root).as_posix(),
                "sha256": hashlib.sha256(temporary_zip.read_bytes()).hexdigest(),
                "size_bytes": temporary_zip.stat().st_size,
            },
        }
        temporary_manifest = staging / "source_manifest.json"
        temporary_manifest.write_text(json.dumps(outer, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        os.replace(temporary_zip, destination)
        os.replace(temporary_manifest, manifest_path)
    return destination


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--project-root", type=Path, default=REPOSITORY)
    parser.add_argument("--output", type=Path, default=Path("docs/submission/smart-learning-rag-source.zip"))
    arguments = parser.parse_args(argv)
    try:
        archive = package_graduation_source(**vars(arguments))
    except (ValueError, OSError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1
    print(f"Source ZIP: {archive}")
    print(f"Source manifest: {archive.parent / 'source_manifest.json'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
