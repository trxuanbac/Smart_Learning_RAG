"""Exercise OCR setup with tiny local assets; no model or network downloads."""

from contextlib import contextmanager
from http.client import IncompleteRead
import io
import json
from pathlib import Path
import subprocess
import sys
from urllib.error import URLError

import pytest

BACKEND_DIR = Path(__file__).resolve().parents[2]
SCRIPT = BACKEND_DIR / "scripts/setup_ocr.py"


@pytest.fixture
def setup_module(monkeypatch: pytest.MonkeyPatch):
    # Import lazily so a missing script is an explicit assertion, not collection failure.
    assert SCRIPT.is_file(), "The reproducible OCR setup script must exist"
    from scripts import setup_ocr

    # SHA-256("abc") is a standard independent known-answer fixture.
    monkeypatch.setattr(setup_ocr, "ASSETS", {
        "eng.traineddata": "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
        "vie.traineddata": "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
        "LICENSE": "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    })
    return setup_ocr


@pytest.fixture
def official_download(setup_module, monkeypatch: pytest.MonkeyPatch):
    @contextmanager
    def open_url(url: str):
        # A moving branch or a non-official origin must never supply assets.
        assert url in {
            "https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/"
            "87416418657359cb625c412a48b6e1d6d41c29bd/eng.traineddata",
            "https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/"
            "87416418657359cb625c412a48b6e1d6d41c29bd/vie.traineddata",
            "https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/"
            "87416418657359cb625c412a48b6e1d6d41c29bd/LICENSE",
        }
        yield io.BytesIO(b"abc")

    monkeypatch.setattr(setup_module, "_open_url", open_url)


def test_installs_verified_assets_and_complete_provenance(
    setup_module, official_download, tmp_path: Path,
) -> None:
    directory = tmp_path / "ocr"
    statuses = setup_module.setup_resources(directory)
    assert statuses == {
        "eng.traineddata": "installed", "vie.traineddata": "installed", "LICENSE": "installed",
    }
    assert {path.name for path in directory.iterdir()} == {
        "eng.traineddata", "vie.traineddata", "LICENSE", "provenance.json",
    }
    for filename in ("eng.traineddata", "vie.traineddata", "LICENSE"):
        assert (directory / filename).read_bytes() == b"abc"
    provenance = json.loads((directory / "provenance.json").read_text())
    assert provenance["repository"] == "https://github.com/tesseract-ocr/tessdata_fast"
    assert provenance["revision"] == "87416418657359cb625c412a48b6e1d6d41c29bd"
    assert provenance["license"] == "Apache-2.0"
    assert provenance["languages"] == ["vie", "eng"]
    assert provenance["resources"][0] == {
        "filename": "eng.traineddata",
        "url": "https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/"
        "87416418657359cb625c412a48b6e1d6d41c29bd/eng.traineddata",
        "sha256": "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    }


def test_valid_assets_are_reused_without_network(
    setup_module, monkeypatch: pytest.MonkeyPatch, tmp_path: Path,
) -> None:
    for filename in ("eng.traineddata", "vie.traineddata", "LICENSE"):
        (tmp_path / filename).write_bytes(b"abc")

    def no_network(url: str):
        pytest.fail("A verified local resource must not be downloaded again")

    monkeypatch.setattr(setup_module, "_open_url", no_network)
    assert set(setup_module.setup_resources(tmp_path).values()) == {"reused"}
    assert (tmp_path / "provenance.json").is_file()


def test_existing_bad_model_requires_force_before_any_download(
    setup_module, monkeypatch: pytest.MonkeyPatch, tmp_path: Path,
) -> None:
    bad_model = tmp_path / "vie.traineddata"
    bad_model.write_bytes(b"keep the existing file")

    def no_network(url: str):
        pytest.fail("Preflight must refuse an unverified existing model before downloading")

    monkeypatch.setattr(setup_module, "_open_url", no_network)
    with pytest.raises(setup_module.SetupError, match="--force"):
        setup_module.setup_resources(tmp_path)
    assert bad_model.read_bytes() == b"keep the existing file"
    assert {path.name for path in tmp_path.iterdir()} == {"vie.traineddata"}


def test_force_replaces_bad_model_after_verification(
    setup_module, official_download, tmp_path: Path,
) -> None:
    (tmp_path / "eng.traineddata").write_bytes(b"bad model")
    setup_module.setup_resources(tmp_path, force=True)
    assert (tmp_path / "eng.traineddata").read_bytes() == b"abc"


def test_hash_mismatch_never_clobbers_existing_model(
    setup_module, monkeypatch: pytest.MonkeyPatch, tmp_path: Path,
) -> None:
    original = tmp_path / "eng.traineddata"
    original.write_bytes(b"original")

    @contextmanager
    def corrupt_download(url: str):
        yield io.BytesIO(b"untrusted content")

    monkeypatch.setattr(setup_module, "_open_url", corrupt_download)
    with pytest.raises(setup_module.SetupError, match="SHA-256"):
        setup_module.setup_resources(tmp_path, force=True)
    assert original.read_bytes() == b"original"
    assert {path.name for path in tmp_path.iterdir()} == {"eng.traineddata"}


@pytest.mark.parametrize("failure", [OSError("private transport details"), IncompleteRead(b"secret")])
def test_interrupted_download_cleans_temporary_file_without_clobbering(
    setup_module, monkeypatch: pytest.MonkeyPatch, tmp_path: Path, failure: Exception,
) -> None:
    original = tmp_path / "eng.traineddata"
    original.write_bytes(b"original")

    class InterruptedStream(io.BytesIO):
        def read(self, size: int = -1) -> bytes:
            if self.tell():
                raise failure
            return super().read(1)

    @contextmanager
    def interrupted_download(url: str):
        yield InterruptedStream(b"abc")

    monkeypatch.setattr(setup_module, "_open_url", interrupted_download)
    with pytest.raises(setup_module.SetupError, match="download"):
        setup_module.setup_resources(tmp_path, force=True)
    assert original.read_bytes() == b"original"
    assert {path.name for path in tmp_path.iterdir()} == {"eng.traineddata"}


@pytest.mark.parametrize("name", ["eng.traineddata", "vie.traineddata", "LICENSE", "provenance.json"])
def test_rejects_symlink_files_even_with_force(
    setup_module, official_download, tmp_path: Path, name: str,
) -> None:
    directory = tmp_path / "ocr"
    directory.mkdir()
    target = tmp_path / "outside"
    target.write_bytes(b"untouched")
    (directory / name).symlink_to(target)
    with pytest.raises(setup_module.SetupError, match="symlink"):
        setup_module.setup_resources(directory, force=True)
    assert target.read_bytes() == b"untouched"
    assert {path.name for path in directory.iterdir()} == {name}


@pytest.mark.parametrize("child", ["", "nested/ocr"])
def test_rejects_symlink_directory_and_ancestors(
    setup_module, official_download, tmp_path: Path, child: str,
) -> None:
    target = tmp_path / "outside"
    target.mkdir()
    link = tmp_path / "link"
    link.symlink_to(target, target_is_directory=True)
    with pytest.raises(setup_module.SetupError, match="symlink"):
        setup_module.setup_resources(link / child)
    assert list(target.iterdir()) == []


def test_cli_failure_omits_transport_secrets_and_traceback(
    setup_module, monkeypatch: pytest.MonkeyPatch, tmp_path: Path, capsys: pytest.CaptureFixture[str],
) -> None:
    def unavailable_download(url: str):
        raise URLError("https://user:private-key@proxy.invalid/.env API_KEY=secret")

    monkeypatch.setattr(setup_module, "_open_url", unavailable_download)
    assert setup_module.main(["--directory", str(tmp_path / "ocr")]) == 1
    output = capsys.readouterr()
    assert "Error:" in output.err
    for secret in ("private-key", "API_KEY", "secret", ".env", "Traceback"):
        assert secret not in output.out + output.err


def test_default_destination_is_anchored_to_backend_when_cwd_changes(
    setup_module, monkeypatch: pytest.MonkeyPatch, tmp_path: Path,
) -> None:
    monkeypatch.chdir(tmp_path)
    parser = setup_module.build_parser()
    assert parser.parse_args([]).directory == BACKEND_DIR / "data/ocr"


def test_cli_help_runs_with_standard_library_from_another_directory(tmp_path: Path) -> None:
    result = subprocess.run(
        [sys.executable, "-S", str(SCRIPT), "--help"], cwd=tmp_path,
        text=True, capture_output=True, check=False,
    )
    assert result.returncode == 0, result.stderr
    assert "--directory" in result.stdout and "--force" in result.stdout
    assert "Traceback" not in result.stderr
