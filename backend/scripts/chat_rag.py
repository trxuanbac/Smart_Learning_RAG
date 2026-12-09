"""Chat with the configured RAG index from the command line."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.core.config import get_settings
from app.core.exceptions import ApplicationError
from app.core.logging import configure_logging
from app.rag.embeddings.sentence_transformer import SentenceTransformerEmbeddingProvider
from app.rag.llms.factory import create_llm_provider
from app.rag.prompt_builder import RAGPromptBuilder
from app.rag.retriever import Retriever
from app.rag.service import RAGService
from app.rag.vectorstores.chroma import ChromaVectorStore


def main() -> int:
    """Read questions until EOF or Ctrl+C and print backend-supplied sources."""
    settings = get_settings()
    configure_logging(settings.log_level)
    try:
        service = RAGService(
            Retriever(
                SentenceTransformerEmbeddingProvider(settings),
                ChromaVectorStore(settings),
                hybrid_enabled=settings.rag_hybrid_enabled,
                lexical_max_chunks=settings.rag_lexical_max_chunks,
            ),
            create_llm_provider(settings),
            RAGPromptBuilder(),
            settings=settings,
        )
        while True:
            try:
                result = service.ask(input("Question: "))
            except ValueError as exc:
                print(f"Error: {exc}", file=sys.stderr)
                continue
            print(f"Answer: {result.answer}\nSources:")
            for source in result.sources:
                print(
                    f"[{source.rank}]\nDocument: {source.document_name}\nPage: {source.page_number}\nScore: {source.score:.6f}\nChunk ID: {source.chunk_id}"
                )
    except (EOFError, KeyboardInterrupt):
        print()
        return 0
    except ApplicationError as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
