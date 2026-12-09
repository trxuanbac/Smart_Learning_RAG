"""Inspect pairwise cosine similarity for three Vietnamese sentences."""

from itertools import combinations
from math import sqrt
from pathlib import Path
import sys

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import get_settings
from app.core.exceptions import ApplicationError
from app.core.logging import configure_logging
from app.rag.embeddings.sentence_transformer import SentenceTransformerEmbeddingProvider

SENTENCES = [
    "Trí tuệ nhân tạo là gì?",
    "Khái niệm về trí tuệ nhân tạo",
    "Hôm nay trời có mưa không?",
]


def cosine_similarity(left: list[float], right: list[float]) -> float:
    """Compute cosine for equal-length, nonzero vectors provided by the adapter."""
    dot = sum(a * b for a, b in zip(left, right, strict=True))
    norms = sqrt(sum(value * value for value in left)) * sqrt(
        sum(value * value for value in right)
    )
    if norms == 0:
        raise ValueError("Cosine similarity requires nonzero vectors")
    return max(-1.0, min(1.0, dot / norms))


def main() -> int:
    """Print all three sentence pairs without assuming an expected similarity."""
    try:
        settings = get_settings()
        configure_logging(settings.log_level)
        provider = SentenceTransformerEmbeddingProvider(settings)
        vectors = provider.embed_documents(SENTENCES)
        dimension = provider.get_dimension()
    except (ApplicationError, ValueError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1

    print(f"Model: {settings.embedding_model_name}")
    print(f"Dimension: {dimension}")
    for index, sentence in enumerate(SENTENCES, start=1):
        print(f"{index}. {sentence}")
    for left, right in combinations(range(len(SENTENCES)), 2):
        similarity = cosine_similarity(vectors[left], vectors[right])
        print(f"Similarity ({left + 1}, {right + 1}): {similarity:.6f}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
