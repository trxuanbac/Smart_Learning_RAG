"""CLI preflight must fail before model loading or corpus mutation."""

import importlib.util
from pathlib import Path


def load_script():
    path = Path(__file__).resolve().parents[2] / "scripts/compare_retrieval.py"
    spec = importlib.util.spec_from_file_location("comparison_cli_fixture", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_existing_output_refused_without_loading_model(tmp_path, monkeypatch, capsys):
    script = load_script()
    output = tmp_path / "existing"
    output.mkdir()

    def forbidden(*args, **kwargs):
        raise AssertionError("Do not load embedding model during failed preflight")

    monkeypatch.setattr(script, "build_research_indexer", forbidden)
    result = script.main(
        [
            "--dataset",
            str(tmp_path / "missing.csv"),
            "--document",
            "fixture=missing.pdf",
            "--output-directory",
            str(output),
        ]
    )
    assert result == 1
    assert "fresh" in capsys.readouterr().err


def test_help_documents_offline_no_generation(capsys):
    import pytest

    with pytest.raises(SystemExit) as exc:
        load_script().main(["--help"])
    assert exc.value.code == 0
    help_text = capsys.readouterr().out
    assert "--allow-model-download" in help_text
    assert "--output-directory" in help_text
