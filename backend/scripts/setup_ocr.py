"""Install pinned local OCR resources using only the Python standard library."""

import argparse
from contextlib import contextmanager
import hashlib
from http.client import HTTPException
import json
import os
from pathlib import Path
import stat
import sys
import tempfile
from typing import BinaryIO, Iterator
from urllib.request import HTTPRedirectHandler, Request, build_opener

BACKEND_DIR = Path(__file__).resolve().parents[1]
DEFAULT_DIRECTORY = BACKEND_DIR / "data/ocr"
REPOSITORY = "https://github.com/tesseract-ocr/tessdata_fast"
REVISION = "87416418657359cb625c412a48b6e1d6d41c29bd"
SOURCE_ROOT = f"https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/{REVISION}"
ASSETS = {
    "eng.traineddata": "7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2",
    "vie.traineddata": "79df64caf7bcfb2a27df5042ecb6121e196eada34da774956995747636d5bfa1",
    "LICENSE": "cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30",
}
CHUNK_SIZE = 64 * 1024


class SetupError(Exception):
    """An actionable setup failure whose message is safe for terminal output."""


class _NoRedirect(HTTPRedirectHandler):
    """Never follow a download to a different URL or origin."""

    def redirect_request(self, request, stream, code, message, headers, new_url):
        return None


def _open_url(url: str):
    """External download boundary; no application configuration is imported."""
    request = Request(url, headers={"User-Agent": "smart-learning-rag-ocr-setup/1"})
    return build_opener(_NoRedirect()).open(request, timeout=60)


def _check_directory(directory: Path) -> None:
    for part in (directory, *directory.parents):
        if part.is_symlink():
            raise SetupError("OCR destination and its parents must not be symlinks.")
    if directory.exists() and not directory.is_dir():
        raise SetupError("OCR destination must be a directory.")


def _check_file(path: Path) -> None:
    try:
        mode = path.lstat().st_mode
    except FileNotFoundError:
        return
    if stat.S_ISLNK(mode):
        raise SetupError("OCR resource and provenance files must not be symlinks.")
    if not stat.S_ISREG(mode):
        raise SetupError("OCR resource and provenance paths must be regular files.")


def _sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(CHUNK_SIZE), b""):
            digest.update(chunk)
    return digest.hexdigest()


@contextmanager
def _atomic_output(destination: Path) -> Iterator[BinaryIO]:
    """Replace a file only after the caller has finished and validated output."""
    _check_directory(destination.parent)
    descriptor, name = tempfile.mkstemp(
        prefix=f".{destination.name}.", suffix=".tmp", dir=destination.parent,
    )
    temporary = Path(name)
    try:
        with os.fdopen(descriptor, "wb") as stream:
            yield stream
            stream.flush()
            os.fsync(stream.fileno())
        _check_directory(destination.parent)
        _check_file(destination)
        os.replace(temporary, destination)
    finally:
        temporary.unlink(missing_ok=True)


def _download_asset(directory: Path, filename: str, expected_hash: str) -> None:
    digest = hashlib.sha256()
    with _atomic_output(directory / filename) as output:
        try:
            with _open_url(f"{SOURCE_ROOT}/{filename}") as response:
                for chunk in iter(lambda: response.read(CHUNK_SIZE), b""):
                    digest.update(chunk)
                    output.write(chunk)
        except (HTTPException, OSError, ValueError) as exc:
            # Transport errors may contain proxy credentials. Do not echo them.
            raise SetupError(
                f"Unable to download {filename} from the pinned official source; "
                "check network access and retry.",
            ) from exc
        if digest.hexdigest() != expected_hash:
            raise SetupError(
                f"SHA-256 verification failed for {filename}; the existing file was preserved.",
            )


def setup_resources(
    directory: Path = DEFAULT_DIRECTORY, *, force: bool = False,
) -> dict[str, str]:
    """Install/reuse verified English and Vietnamese models and their license.

    Validation happens before replacement. A failed transfer leaves that
    destination unchanged; already verified assets from an earlier transfer
    may be reused by the next run. No PDF, index, or application config is read.
    """
    directory = Path(directory).expanduser().absolute()
    try:
        _check_directory(directory)
        paths = [directory / filename for filename in ASSETS]
        provenance_path = directory / "provenance.json"
        for path in [*paths, provenance_path]:
            _check_file(path)
        statuses = {}
        for filename, expected_hash in ASSETS.items():
            path = directory / filename
            if path.exists() and _sha256(path) == expected_hash:
                statuses[filename] = "reused"
            elif path.exists() and not force:
                raise SetupError(
                    f"Existing {filename} does not match the pinned SHA-256; "
                    "inspect it and use --force to replace it.",
                )
        directory.mkdir(parents=True, exist_ok=True)
        _check_directory(directory)
        for filename, expected_hash in ASSETS.items():
            if filename not in statuses:
                _download_asset(directory, filename, expected_hash)
                statuses[filename] = "installed"
        provenance = {
            "schema_version": 1,
            "repository": REPOSITORY,
            "revision": REVISION,
            "license": "Apache-2.0",
            "languages": ["vie", "eng"],
            "resources": [
                {"filename": filename, "url": f"{SOURCE_ROOT}/{filename}", "sha256": digest}
                for filename, digest in ASSETS.items()
            ],
        }
        payload = (json.dumps(provenance, indent=2, sort_keys=True) + "\n").encode("utf-8")
        if not provenance_path.exists() or provenance_path.read_bytes() != payload:
            with _atomic_output(provenance_path) as output:
                output.write(payload)
        return statuses
    except OSError as exc:
        raise SetupError(
            "Unable to read or write OCR resources; check destination permissions and retry.",
        ) from exc


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Set up verified local Vietnamese and English OCR resources.",
    )
    parser.add_argument(
        "--directory", type=Path, default=DEFAULT_DIRECTORY,
        help="Destination directory (default: backend/data/ocr, independent of current directory).",
    )
    parser.add_argument(
        "--force", action="store_true",
        help="Replace existing resources that fail the pinned SHA-256 check.",
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    try:
        statuses = setup_resources(args.directory, force=args.force)
    except SetupError as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1
    for filename, status in statuses.items():
        print(f"{filename}: {status} (SHA-256 verified)")
    print("OCR resources ready; provenance.json records the pinned official sources.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
