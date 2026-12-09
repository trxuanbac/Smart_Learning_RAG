"""Run the read-only OCR inspection CLI on temporary synthetic fixtures."""

import hashlib
import os
from pathlib import Path
import subprocess
import sys

import pymupdf
import pytest

BACKEND_DIR = Path(__file__).resolve().parents[2]


def run_cli(path: Path, *arguments: str) -> subprocess.CompletedProcess[str]:
    environment = os.environ.copy()
    environment.pop("PYTHONPATH", None)
    return subprocess.run(
        [sys.executable, str(BACKEND_DIR / "scripts/inspect_ocr.py"), str(path), *arguments],
        cwd=path.parent, env=environment, text=True, capture_output=True, check=False,
    )


def test_cli_inspects_native_pdf_without_changing_it(tmp_path: Path) -> None:
    path = tmp_path / "native.pdf"
    with pymupdf.open() as document:
        document.new_page().insert_text((40, 60), "Native sentence.")
        document.save(path)
    original_digest = hashlib.sha256(path.read_bytes()).hexdigest()
    result = run_cli(path, "--tessdata-directory", str(tmp_path / "absent"))
    assert result.returncode == 0, result.stderr
    assert "Native text pages: 1" in result.stdout
    assert "Pages after OCR: 1" in result.stdout
    assert "Preview page 1:" in result.stdout and "Native sentence." in result.stdout
    assert hashlib.sha256(path.read_bytes()).hexdigest() == original_digest


def test_cli_shows_missing_pdf_error_without_traceback(tmp_path: Path) -> None:
    result = run_cli(tmp_path / "missing.pdf")
    assert result.returncode == 1
    assert "Error:" in result.stderr and "does not exist" in result.stderr
    assert "Traceback" not in result.stderr


def test_cli_reports_unavailable_languages(tmp_path: Path) -> None:
    path = tmp_path / "blank.pdf"
    with pymupdf.open() as document:
        document.new_page()
        document.save(path)
    result = run_cli(path, "--tessdata-directory", str(tmp_path / "absent"))
    assert result.returncode == 1
    assert "vie.traineddata" in result.stderr and "Traceback" not in result.stderr


def test_cli_recovers_image_text_without_changing_source_pdf(tmp_path: Path) -> None:
    directory = BACKEND_DIR / "data/ocr"
    if not all((directory / f"{language}.traineddata").is_file() for language in ("vie", "eng")):
        pytest.skip("Real OCR requires local official vie+eng Tesseract trained data")
    path = tmp_path / "synthetic_scan.pdf"
    with pymupdf.open() as source:
        source.new_page(width=600, height=180).insert_text(
            (30, 60), "Synthetic image evidence.", fontsize=24,
        )
        with pymupdf.open() as document:
            document.new_page(width=600, height=180).insert_image(
                pymupdf.Rect(0, 0, 600, 180), pixmap=source[0].get_pixmap(dpi=200),
            )
            document.save(path)
    original_digest = hashlib.sha256(path.read_bytes()).hexdigest()
    result = run_cli(path, "--tessdata-directory", str(directory))
    assert result.returncode == 0, result.stderr
    assert "Native text pages: 0" in result.stdout
    assert "Pages after OCR: 1" in result.stdout
    assert "Synthetic image evidence." in result.stdout
    assert hashlib.sha256(path.read_bytes()).hexdigest() == original_digest
