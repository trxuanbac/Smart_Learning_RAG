"""Validate shared RAG objects at the pipeline boundary."""

import pytest
from pydantic import ValidationError

from app.rag.schemas import DocumentChunk, DocumentPage, RetrievedChunk


@pytest.fixture(params=[DocumentPage, DocumentChunk, RetrievedChunk])
def domain_case(
    request: pytest.FixtureRequest,
) -> tuple[type[DocumentPage], dict[str, str | int | float]]:
    """Provide a valid payload for each public domain model."""
    model = request.param
    payload: dict[str, str | int | float] = {
        "document_id": "document-1",
        "document_name": "Bài giảng.pdf",
        "page_number": 1,
        "text": "  Nội dung bài học.\nDòng tiếp theo.  ",
    }
    if model in (DocumentChunk, RetrievedChunk):
        payload.update(chunk_id="chunk-1", chunk_index=0)
    if model is RetrievedChunk:
        payload.update(score=0.85, rank=1)
    return model, payload


def test_valid_objects_preserve_text_and_metadata(
    domain_case: tuple[type[DocumentPage], dict[str, str | int | float]],
) -> None:
    model, payload = domain_case
    result = model.model_validate(payload)
    assert result.model_dump() == payload
    assert result.page_number == 1
    assert result.text == "  Nội dung bài học.\nDòng tiếp theo.  "


@pytest.mark.parametrize("text", ["", "   ", "\t\n\r", "\u00a0\u2003"])
def test_rejects_empty_or_whitespace_text(
    domain_case: tuple[type[DocumentPage], dict[str, str | int | float]],
    text: str,
) -> None:
    model, payload = domain_case
    payload["text"] = text
    with pytest.raises(ValidationError) as error:
        model.model_validate(payload)
    assert error.value.errors()[0]["loc"] == ("text",)


@pytest.mark.parametrize("page_number", [0, -1])
def test_rejects_nonpositive_page_numbers(
    domain_case: tuple[type[DocumentPage], dict[str, str | int | float]],
    page_number: int,
) -> None:
    model, payload = domain_case
    payload["page_number"] = page_number
    with pytest.raises(ValidationError) as error:
        model.model_validate(payload)
    assert error.value.errors()[0]["loc"] == ("page_number",)


@pytest.mark.parametrize("model", [DocumentChunk, RetrievedChunk])
def test_rejects_negative_chunk_index(model: type[DocumentChunk]) -> None:
    payload: dict[str, str | int | float] = {
        "chunk_id": "chunk-1",
        "document_id": "document-1",
        "document_name": "Bài giảng.pdf",
        "page_number": 1,
        "chunk_index": -1,
        "text": "Nội dung bài học.",
    }
    if model is RetrievedChunk:
        payload.update(score=0.85, rank=1)
    with pytest.raises(ValidationError) as error:
        model.model_validate(payload)
    assert error.value.errors()[0]["loc"] == ("chunk_index",)


@pytest.mark.parametrize("rank", [0, -1])
def test_rejects_nonpositive_rank(rank: int) -> None:
    with pytest.raises(ValidationError) as error:
        RetrievedChunk(
            chunk_id="chunk-1",
            document_id="document-1",
            document_name="Bài giảng.pdf",
            page_number=1,
            chunk_index=0,
            text="Nội dung bài học.",
            score=0.85,
            rank=rank,
        )
    assert error.value.errors()[0]["loc"] == ("rank",)


def test_retrieval_fields_are_required() -> None:
    with pytest.raises(ValidationError) as error:
        RetrievedChunk.model_validate(
            {
                "chunk_id": "chunk-1",
                "document_id": "document-1",
                "document_name": "Bài giảng.pdf",
                "page_number": 1,
                "chunk_index": 0,
                "text": "Nội dung bài học.",
            }
        )
    assert {item["loc"] for item in error.value.errors()} == {("score",), ("rank",)}


@pytest.mark.parametrize("score", [-0.5, 0.0, 1.5])
def test_chunk_can_be_enriched_with_retrieval_metadata(score: float) -> None:
    chunk = DocumentChunk(
        chunk_id="chunk-1",
        document_id="document-1",
        document_name="Bài giảng.pdf",
        page_number=2,
        chunk_index=3,
        text="Nội dung bài học.",
    )
    retrieved = RetrievedChunk(**chunk.model_dump(), score=score, rank=2)
    assert retrieved.model_dump(exclude={"score", "rank"}) == chunk.model_dump()
    assert retrieved.score == score
    assert retrieved.rank == 2
    assert RetrievedChunk.model_validate_json(retrieved.model_dump_json()) == retrieved
