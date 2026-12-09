"""Shared real, offline model fixture for embedding and indexing tests."""

from pathlib import Path

import pytest
from sentence_transformers import SentenceTransformer

try:
    from sentence_transformers.sentence_transformer.modules import BoW
except ImportError:
    from sentence_transformers.models import BoW


@pytest.fixture(scope="session")
def local_model(tmp_path_factory: pytest.TempPathFactory) -> tuple[Path, int]:
    """Save a small SentenceTransformer model; no pretrained downloads required."""
    vocabulary = [
        "trí", "tuệ", "nhân", "tạo", "là", "gì", "khái", "niệm", "về",
        "hôm", "nay", "trời", "có", "mưa", "không",
    ]
    model = SentenceTransformer(modules=[BoW(vocabulary)], device="cpu")
    directory = tmp_path_factory.mktemp("embedding-model")
    model.save(str(directory), create_model_card=False)
    return directory, len(vocabulary)
