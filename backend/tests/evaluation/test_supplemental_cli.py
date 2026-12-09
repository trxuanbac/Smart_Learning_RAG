"""Preparation commands do not create labels, scores or provider calls."""

import csv
import importlib.util
from pathlib import Path

from app.evaluation.dataset_loader import CSV_COLUMNS


def cli():
    path = Path(__file__).resolve().parents[2] / "scripts/supplemental_evaluation.py"
    spec = importlib.util.spec_from_file_location("supplemental_evaluation_cli", path)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_init_creates_only_an_empty_official_csv_and_refuses_overwrite(tmp_path):
    module = cli()
    assert module.main(["init", "--directory", str(tmp_path)]) == 0
    path = tmp_path / "questions.csv"
    with path.open() as stream:
        rows = list(csv.reader(stream))
    assert rows == [list(CSV_COLUMNS)]
    assert module.main(["init", "--directory", str(tmp_path)]) == 1
    assert list(tmp_path.iterdir()) == [path]
