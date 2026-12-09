"""CLI remains local/offline and leaves v1 entry points untouched."""

import importlib.util
from pathlib import Path
from typing import Any

import pytest

from tests.evaluation.test_retrieval_comparison_v2 import LocalEmbedding, dataset
from tests.rag.test_word_document_loader import write_docx


def cli() -> Any:
    path = Path(__file__).resolve().parents[2] / "scripts" / "compare_retrieval_v2.py"
    spec = importlib.util.spec_from_file_location("comparison_v2_test_cli", path)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_cli_rejects_remote_model_name_without_loading_or_downloading(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    module = cli()
    code = module.main(
        [
            "--dataset",
            str(dataset(tmp_path / "questions.csv")),
            "--embedding-model-directory",
            "remote/name",
            "--document",
            "doc=absent.pdf",
            "--output-directory",
            str(tmp_path / "output"),
        ]
    )
    assert code == 1
    assert "local" in capsys.readouterr().err.lower()
    assert not (tmp_path / "output").exists()


def test_cli_executes_local_word_study_and_records_segment_policy(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    module = cli()
    model = tmp_path / "local-model"
    model.mkdir()
    (model / "config.json").write_text('{"fixture":true}')
    document = write_docx(
        tmp_path / "lesson.docx",
        "<w:p><w:r><w:t>General introduction</w:t></w:r></w:p><w:p><w:r><w:t>NL-DB-01</w:t></w:r></w:p>",
    )

    class Provider(LocalEmbedding):
        def __init__(self, settings: Any) -> None:
            super().__init__()
            assert settings.embedding_model_name == str(model.resolve())

        def embed_documents(self, texts: list[str]) -> list[list[float]]:
            return [[1.0, 0.0] for _ in texts]

    monkeypatch.setattr(module, "SentenceTransformerEmbeddingProvider", Provider)
    monkeypatch.setenv("HF_HUB_OFFLINE", "1")
    monkeypatch.setenv("TRANSFORMERS_OFFLINE", "1")
    output = tmp_path / "new-output"
    code = module.main(
        [
            "--dataset",
            str(dataset(tmp_path / "questions.csv")),
            "--embedding-model-directory",
            str(model),
            "--document",
            f"doc={document}",
            "--output-directory",
            str(output),
            "--top-k",
            "2",
        ]
    )
    assert code == 0
    assert (output / "retrieval_comparison_v2_bundle.json").is_file()
    assert '"location_type": "SEGMENT"' in (output / "corpus_snapshot.json").read_text()
