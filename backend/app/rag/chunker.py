"""Page-preserving character chunking with paragraph and sentence boundaries."""

from bisect import bisect_right
from collections.abc import Iterator
import json
import logging
import re
from uuid import NAMESPACE_URL, uuid5

from app.rag.schemas import DocumentChunk, DocumentPage

logger = logging.getLogger(__name__)

_PARAGRAPH_BOUNDARY = re.compile(r"(?:\r?\n[^\S\r\n]*){2,}")
_SENTENCE_BOUNDARY = re.compile(r"""[.!?…]+["'”’»)\]]*(?=\s|$)""")


class DocumentChunker:
    """Create source-aware chunks with consecutive indices per document."""

    def chunk_pages(
        self,
        pages: list[DocumentPage],
        chunk_size: int = 500,
        chunk_overlap: int = 100,
    ) -> list[DocumentChunk]:
        """Chunk pages in input order using character limits and exact overlap.

        Chunk boundaries never cross pages. IDs are repeatable for identical
        ordered input. Invalid size/overlap raises ValueError, even for no pages.
        The private text-window implementation owns the unit of measurement so
        it can be replaced by token windows without changing this public method.
        """
        if chunk_size <= 0:
            raise ValueError("chunk_size must be greater than 0")
        if chunk_overlap < 0 or chunk_overlap >= chunk_size:
            raise ValueError("chunk_overlap must satisfy 0 <= chunk_overlap < chunk_size")

        chunks: list[DocumentChunk] = []
        next_indices: dict[str, int] = {}
        for page in pages:
            for text in self._chunk_text(page.text, chunk_size, chunk_overlap):
                index = next_indices.get(page.document_id, 0)
                identity = json.dumps(
                    [page.document_id, page.document_name, page.page_number, index, text],
                    ensure_ascii=False,
                )
                chunks.append(
                    DocumentChunk(
                        chunk_id=str(uuid5(NAMESPACE_URL, identity)),
                        document_id=page.document_id,
                        document_name=page.document_name,
                        page_number=page.page_number,
                        chunk_index=index,
                        text=text,
                    )
                )
                next_indices[page.document_id] = index + 1

        logger.info("Chunked pages=%d into chunks=%d", len(pages), len(chunks))
        return chunks

    def _chunk_text(
        self, text: str, chunk_size: int, chunk_overlap: int,
    ) -> Iterator[str]:
        """Yield character windows, keeping raw text and skipping blank windows."""
        paragraphs = [match.end() for match in _PARAGRAPH_BOUNDARY.finditer(text)]
        sentences = [match.end() for match in _SENTENCE_BOUNDARY.finditer(text)]
        start = 0
        while start < len(text):
            limit = min(start + chunk_size, len(text))
            if limit == len(text):
                end = limit
            else:
                end = self._choose_end(start, limit, chunk_overlap, paragraphs, sentences)

            chunk = text[start:end]
            if chunk.strip():
                yield chunk
            if end == len(text):
                break
            start = end - chunk_overlap

    @staticmethod
    def _choose_end(
        start: int, limit: int, chunk_overlap: int,
        paragraphs: list[int], sentences: list[int],
    ) -> int:
        """Prefer the last paragraph, then sentence boundary that permits progress."""
        for boundaries in (paragraphs, sentences):
            index = bisect_right(boundaries, limit) - 1
            if index >= 0 and boundaries[index] > start + chunk_overlap:
                return boundaries[index]
        return limit
