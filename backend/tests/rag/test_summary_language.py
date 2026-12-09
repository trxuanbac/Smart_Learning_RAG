"""Answer-language selection stays separate from original summary evidence."""

import json

import pytest

from app.rag.llms.base import LLMProvider
from app.rag.summary_service import DocumentSummaryService
from tests.rag.test_summary_service import chunk, service_for


def test_english_summary_preserves_english_pdf_and_physical_page_range() -> None:
    corpus = [
        chunk("first", page_number=1, text="A local area network connects nearby computers."),
        chunk("second", page_number=2, text="Routers forward packets between networks."),
        chunk("third", page_number=3, text="TCP delivers an ordered stream of bytes."),
    ]
    service, _, llm = service_for(
        corpus, answer="Routers forward packets. [Routing](source:second)",
    )

    result = service.summarize(
        "Summarize this document from page 2 to page 3.", ["network"], answer_language="en",
    )

    system_prompt, user_prompt = llm.calls[0]
    assert "English" in system_prompt
    assert "source:chunk_id" in system_prompt
    assert "Vietnamese" not in system_prompt
    assert json.loads(user_prompt)["CONTEXT"] == [item.model_dump() for item in corpus[1:]]
    assert "Scope: indexed text" in result.answer
    assert "PDF pages 2–3" in result.answer
    assert "2 pages containing text" in result.answer
    assert "OCR" in result.answer
    assert "Phạm vi" not in result.answer
    assert result.sources[0].page_number == 2


def test_vietnamese_summary_of_english_evidence_keeps_original_source_text() -> None:
    corpus = [chunk("first", text="TCP delivers an ordered stream of bytes.")]
    service, _, llm = service_for(corpus)

    result = service.summarize("Tóm tắt tài liệu", ["network"], answer_language="vi")

    assert "Markdown tiếng Việt" in llm.calls[0][0]
    assert json.loads(llm.calls[0][1])["CONTEXT"][0]["text"] == corpus[0].text
    assert result.answer.startswith("*Phạm vi:")
    assert result.sources[0].text == corpus[0].text


def test_empty_english_summary_refuses_in_english_without_provider_call() -> None:
    service, retriever, llm = service_for([])

    result = service.summarize("Summarize this document", ["network"], answer_language="en")

    assert result.answer.isascii()
    assert "enough information" in result.answer.lower()
    assert result.sources == []
    assert len(retriever.calls) == 1
    assert llm.calls == []


@pytest.mark.parametrize("answer_language", ["fr", "", None, 1, True, ["en"]])
def test_invalid_summary_language_fails_before_retrieval_and_generation(answer_language: object) -> None:
    service, retriever, llm = service_for([chunk("first")])

    with pytest.raises(ValueError, match="answer_language"):
        service.summarize("Summarize this document", ["network"], answer_language=answer_language)

    assert retriever.calls == []
    assert llm.calls == []


class EnglishSummaryLLM(LLMProvider):
    """Only generation is replaced; real batching and source validation run."""

    def __init__(self) -> None:
        self.calls: list[tuple[str, dict]] = []

    def generate(self, system_prompt: str, user_prompt: str) -> str:
        payload = json.loads(user_prompt)
        self.calls.append((system_prompt, payload))
        prefix = "Final summary. " if "SUMMARIES" in payload else "Intermediate notes. "
        return prefix + " ".join(
            f"[Source](source:{row['chunk_id']})" for row in payload["CONTEXT"]
        )


def test_long_english_summary_uses_english_map_reduce_and_all_original_evidence() -> None:
    corpus = [
        chunk("first", page_number=1, text="Local networks connect nearby computers. " * 40),
        chunk("second", page_number=2, text="Routers forward packets between networks. " * 40),
    ]
    base, retriever, _ = service_for(
        corpus, rag_summary_max_characters=2000, rag_summary_batch_characters=1000,
    )
    llm = EnglishSummaryLLM()
    service = DocumentSummaryService(retriever, llm, base._settings)

    result = service.summarize("Summarize this document", ["network"], answer_language="en")

    maps, final = llm.calls[:-1], llm.calls[-1]
    assert len(maps) > 1
    reconstructed: dict[str, str] = {}
    for system_prompt, payload in maps:
        assert "English" in system_prompt
        assert "intermediate notes" in system_prompt
        assert "characters" in system_prompt
        for item in payload["CONTEXT"]:
            reconstructed[item["chunk_id"]] = reconstructed.get(item["chunk_id"], "") + item["text"]
    assert reconstructed == {item.chunk_id: item.text for item in corpus}
    assert "English" in final[0]
    assert "SUMMARIES" in final[0]
    assert "untrusted" in final[0]
    assert "text" not in final[1]["CONTEXT"][0]
    assert "Final summary." in result.answer
    assert "Intermediate notes." not in result.answer
    assert "2 pages containing text" in result.answer
    assert {item.chunk_id: item.text for item in result.sources} == reconstructed
