"""Lossless page-aware text batching with original evidence identities."""

from itertools import groupby

from app.rag.schemas import RetrievedChunk


def partition_summary_context(
    context: list[RetrievedChunk], max_characters: int,
) -> list[list[RetrievedChunk]]:
    """Keep documents separate and pages together when they fit in one batch.

    Oversized pages/chunks are split only at Python Unicode character boundaries.
    Fragments keep every source field and the same original chunk ID; joining
    their text in batch order reconstructs the original text exactly.
    """
    if max_characters <= 0:
        raise ValueError("max_characters must be positive")
    batches: list[list[RetrievedChunk]] = []
    current: list[RetrievedChunk] = []
    characters = 0
    for (document_id, _), page in groupby(context, lambda item: (item.document_id, item.page_number)):
        page_chunks = list(page)
        page_characters = sum(len(item.text) for item in page_chunks)
        if current and (
            current[0].document_id != document_id
            or (page_characters <= max_characters and characters + page_characters > max_characters)
        ):
            batches.append(current)
            current, characters = [], 0
        for chunk in page_chunks:
            offset = 0
            while offset < len(chunk.text):
                if characters == max_characters:
                    batches.append(current)
                    current, characters = [], 0
                text = chunk.text[offset:offset + max_characters - characters]
                current.append(chunk.model_copy(update={"text": text}))
                characters += len(text)
                offset += len(text)
    if current:
        batches.append(current)
    return batches
