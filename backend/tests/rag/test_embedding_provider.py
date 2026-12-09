"""Validate embeddings using a real, small local SentenceTransformer model."""

import math
import os
from pathlib import Path
import re
import subprocess
import sys

import pytest

from app.core.config import Settings, get_settings
from app.core.exceptions import EmbeddingError
from app.rag.embeddings.base import EmbeddingProvider
from app.rag.embeddings.sentence_transformer import SentenceTransformerEmbeddingProvider

BACKEND_DIR = Path(__file__).resolve().parents[2]
SENTENCES = [
    "Trí tuệ nhân tạo là gì?",
    "Khái niệm về trí tuệ nhân tạo",
    "Hôm nay trời có mưa không?",
]


@pytest.fixture
def provider(local_model: tuple[Path, int]) -> SentenceTransformerEmbeddingProvider:
    path, _ = local_model
    settings = Settings(
        _env_file=None, embedding_model_name=str(path), embedding_batch_size=2,
    )
    return SentenceTransformerEmbeddingProvider(settings)


def assert_valid_vector(vector: list[float], dimension: int) -> None:
    """Assert the public vector shape, finite values and unit L2 norm."""
    assert isinstance(vector, list)
    assert len(vector) == dimension
    assert all(isinstance(value, float) and math.isfinite(value) for value in vector)
    assert math.sqrt(sum(value * value for value in vector)) == pytest.approx(1.0, abs=1e-6)


def test_base_provider_is_abstract() -> None:
    with pytest.raises(TypeError):
        EmbeddingProvider()


def test_batch_documents_return_one_valid_vector_per_text(
    provider: SentenceTransformerEmbeddingProvider, local_model: tuple[Path, int],
) -> None:
    texts = SENTENCES * 3
    vectors = provider.embed_documents(texts)
    assert isinstance(provider, EmbeddingProvider)
    assert len(vectors) == 9
    assert provider.get_dimension() == local_model[1]
    for vector in vectors:
        assert_valid_vector(vector, local_model[1])


def test_single_document_keeps_batch_shape(
    provider: SentenceTransformerEmbeddingProvider,
) -> None:
    vectors = provider.embed_documents([SENTENCES[0]])
    assert len(vectors) == 1
    assert_valid_vector(vectors[0], provider.get_dimension())


@pytest.mark.parametrize("text", SENTENCES)
def test_vietnamese_query_returns_valid_vector(
    provider: SentenceTransformerEmbeddingProvider, text: str,
) -> None:
    assert_valid_vector(provider.embed_query(text), provider.get_dimension())


@pytest.mark.parametrize("texts", [[], [""], [" \t\n"], [SENTENCES[0], " "]])
def test_empty_documents_fail_before_loading_a_model(texts: list[str], tmp_path: Path) -> None:
    settings = Settings(_env_file=None, embedding_model_name=str(tmp_path / "missing-model"))
    with pytest.raises(ValueError, match="non-empty|nonblank"):
        SentenceTransformerEmbeddingProvider(settings).embed_documents(texts)


@pytest.mark.parametrize("text", ["", " \t\n", "\u00a0\u2003"])
def test_empty_query_fails_before_loading_a_model(text: str, tmp_path: Path) -> None:
    settings = Settings(_env_file=None, embedding_model_name=str(tmp_path / "missing-model"))
    with pytest.raises(ValueError, match="nonblank"):
        SentenceTransformerEmbeddingProvider(settings).embed_query(text)


def test_zero_vector_is_rejected(provider: SentenceTransformerEmbeddingProvider) -> None:
    # The local BoW model cannot represent words absent from its vocabulary.
    with pytest.raises(EmbeddingError, match="zero"):
        provider.embed_query("zzzzunknownword")


def test_model_load_failure_has_an_application_exception(tmp_path: Path) -> None:
    settings = Settings(_env_file=None, embedding_model_name=str(tmp_path / "missing-model"))
    with pytest.raises(EmbeddingError, match="Unable to load embedding model"):
        SentenceTransformerEmbeddingProvider(settings).get_dimension()


def test_model_name_is_read_from_environment(
    monkeypatch: pytest.MonkeyPatch, local_model: tuple[Path, int],
) -> None:
    monkeypatch.setenv("EMBEDDING_MODEL_NAME", str(local_model[0]))
    monkeypatch.setenv("EMBEDDING_BATCH_SIZE", "2")
    get_settings.cache_clear()
    try:
        provider = SentenceTransformerEmbeddingProvider()
        assert_valid_vector(provider.embed_query(SENTENCES[0]), local_model[1])
    finally:
        get_settings.cache_clear()


def test_cli_outputs_three_finite_pairwise_similarities(local_model: tuple[Path, int]) -> None:
    environment = os.environ.copy()
    environment.pop("PYTHONPATH", None)
    environment.update(
        EMBEDDING_MODEL_NAME=str(local_model[0]), EMBEDDING_BATCH_SIZE="2",
        HF_HUB_OFFLINE="1",
    )
    result = subprocess.run(
        [sys.executable, str(BACKEND_DIR / "scripts/inspect_embeddings.py")],
        cwd=local_model[0], env=environment, capture_output=True, text=True, check=False,
    )
    assert result.returncode == 0, result.stderr
    for sentence in SENTENCES:
        assert sentence in result.stdout
    assert f"Dimension: {local_model[1]}" in result.stdout
    pairs = re.findall(r"Similarity \((\d), (\d)\): ([^\s]+)", result.stdout)
    assert {(left, right) for left, right, _ in pairs} == {("1", "2"), ("1", "3"), ("2", "3")}
    assert all(math.isfinite(float(score)) and -1 <= float(score) <= 1 for _, _, score in pairs)
