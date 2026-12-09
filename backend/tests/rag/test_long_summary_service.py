"""Bounded multi-stage summaries use real planning with an offline provider."""

import json

import pytest

from app.core.exceptions import DomainError, LLMError
from app.rag.llms.base import LLMProvider
from app.rag.summary_service import DocumentSummaryService, is_document_summary_question
from tests.rag.test_summary_service import chunk, service_for


@pytest.mark.parametrize(
    "question,expected,is_summary",
    [
        ("Tóm tắt nội dung chính của tài liệu từ trang 2 đến trang 5.", (2, 5), True),
        ("Summarize this document from page 3 to page 3.", (3, 3), True),
        ("Tóm tắt nội dung chính của tài liệu.", None, True),
        ("Tóm tắt LAN trong tài liệu từ trang 2 đến trang 5.", None, False),
    ],
)
def test_page_range_is_parsed_only_for_complete_document_summary(question, expected, is_summary):
    from app.rag.summary_service import parse_summary_page_range

    assert parse_summary_page_range(question) == expected
    assert is_document_summary_question(question) is is_summary


@pytest.mark.parametrize("start,end", [(0, 2), (-1, 2), (3, 2)])
def test_invalid_page_range_rejects_before_retrieval(start, end):
    service, retriever, llm = service_for([chunk("first")])
    question = f"Tóm tắt nội dung chính của tài liệu từ trang {start} đến trang {end}."
    assert is_document_summary_question(question)
    with pytest.raises(DomainError, match="trang"):
        service.summarize(question, ["network"])
    assert retriever.calls == []
    assert llm.calls == []


def test_page_range_sends_only_inclusive_physical_pages_and_describes_coverage():
    service, _, llm = service_for(
        [chunk("last", page_number=4), chunk("first"), chunk("three", page_number=3),
         chunk("two", page_number=2)], answer="Hai trang. [Nguồn](source:two)",
    )
    result = service.summarize(
        "Tóm tắt nội dung chính của tài liệu từ trang 2 đến trang 3.", ["network"]
    )
    assert [row["chunk_id"] for row in json.loads(llm.calls[0][1])["CONTEXT"]] == ["two", "three"]
    assert "trang PDF 2–3" in result.answer
    assert "2 trang có văn bản" in result.answer
    assert [source.chunk_id for source in result.sources] == ["two"]


@pytest.mark.parametrize(
    "corpus,allowed",
    [
        ([chunk("first")], ["network"]),
        ([chunk("two", page_number=2), chunk("four", page_number=4)], ["network"]),
        ([chunk("two", page_number=2), chunk("three", page_number=3)], ["network", "missing"]),
    ],
)
def test_page_range_never_silently_skips_missing_pages_or_selected_documents(corpus, allowed):
    service, _, llm = service_for(corpus)
    with pytest.raises(DomainError, match="trang"):
        service.summarize("Tóm tắt nội dung chính của tài liệu từ trang 2 đến trang 3.", allowed)
    assert llm.calls == []


class HierarchicalLLM(LLMProvider):
    """Substitute only external generation, retaining real citation validation."""

    def __init__(self):
        self.calls = []

    def generate(self, system_prompt, user_prompt):
        payload = json.loads(user_prompt)
        self.calls.append(payload)
        prefix = "Tổng hợp. " if "SUMMARIES" in payload else "Ghi chú riêng. "
        return prefix + " ".join(
            f"[Nguồn](source:{row['chunk_id']})" for row in payload["CONTEXT"]
        )


def hierarchy_for(corpus, provider=None, **limits):
    service, retriever, _ = service_for(corpus, **limits)
    llm = provider or HierarchicalLLM()
    return DocumentSummaryService(retriever, llm, service._settings), retriever, llm


def test_long_summary_maps_every_unicode_character_in_document_page_order_then_synthesizes():
    corpus = [
        chunk("last", page_number=3, text="Kết thúc nguồn " * 90, score=0.8),
        chunk("first", text="Mở đầu tiếng Việt 🧠 " * 120, score=-0.2),
        chunk("middle", page_number=2, text="Phần giữa quan trọng " * 90, score=0.4),
        chunk("other", document_id="transport", page_number=1, text="Giao vận " * 90),
    ]
    service, _, llm = hierarchy_for(
        corpus, rag_summary_max_characters=3000, rag_summary_batch_characters=1000,
    )
    result = service.summarize("Tóm tắt hai tài liệu", ["network", "transport"])
    maps = llm.calls[:-1]
    assert len(maps) > 1
    assert "SUMMARIES" in llm.calls[-1]
    assert all(sum(len(row["text"]) for row in call["CONTEXT"]) <= 1000 for call in maps)
    reconstructed = {}
    for call in maps:
        assert len({row["document_id"] for row in call["CONTEXT"]}) == 1
        for row in call["CONTEXT"]:
            reconstructed[row["chunk_id"]] = reconstructed.get(row["chunk_id"], "") + row["text"]
            original = next(source for source in corpus if source.chunk_id == row["chunk_id"])
            assert row["score"] == original.score
            assert row["page_number"] == original.page_number
    assert list(reconstructed) == ["first", "middle", "last", "other"]
    assert reconstructed == {source.chunk_id: source.text for source in corpus}
    assert "Ghi chú riêng" not in result.answer
    assert "Tổng hợp." in result.answer
    assert "4 trang có văn bản" in result.answer
    assert {source.chunk_id: source.text for source in result.sources} == reconstructed
    assert [source.score for source in result.sources] == [0.8, 0.4, 0.2, -0.2]


@pytest.mark.parametrize("limit", ["rag_summary_max_total_characters", "rag_summary_max_batches"])
def test_long_summary_preflights_total_and_batch_budgets_without_provider_requests(limit):
    service, _, llm = hierarchy_for(
        [chunk("first", text="A" * 1800), chunk("second", text="B" * 1800)],
        rag_summary_max_characters=2000, rag_summary_batch_characters=1000,
        **{limit: 3 if limit.endswith("batches") else 3500},
    )
    with pytest.raises(DomainError, match="giới hạn"):
        service.summarize("Tóm tắt tài liệu", None)
    assert llm.calls == []


def test_long_summary_rejects_foreign_map_citation_before_synthesis():
    class ForeignMap(HierarchicalLLM):
        def generate(self, system_prompt, user_prompt):
            super().generate(system_prompt, user_prompt)
            return "Ghi chú. [Bịa](source:foreign-private)"

    service, _, llm = hierarchy_for(
        [chunk("first", text="A" * 1800), chunk("second", text="B" * 1800)],
        provider=ForeignMap(), rag_summary_max_characters=2000, rag_summary_batch_characters=1000,
    )
    with pytest.raises(LLMError, match="outside"):
        service.summarize("Tóm tắt tài liệu", None)
    assert len(llm.calls) == 1


@pytest.mark.parametrize("stage", ["map", "final"])
def test_long_summary_rejects_output_over_budget_instead_of_truncating(stage):
    class Oversized(HierarchicalLLM):
        def generate(self, system_prompt, user_prompt):
            value = super().generate(system_prompt, user_prompt)
            if ("SUMMARIES" in self.calls[-1]) == (stage == "final"):
                return "X" * 501 + value
            return value

    service, _, llm = hierarchy_for(
        [chunk("first", text="A" * 1800), chunk("second", text="B" * 1800)],
        provider=Oversized(), rag_summary_max_characters=2000, rag_summary_batch_characters=1000,
        rag_summary_max_output_characters=500,
    )
    with pytest.raises(LLMError, match="giới hạn"):
        service.summarize("Tóm tắt tài liệu", None)
    assert len(llm.calls) == (1 if stage == "map" else 5)


def test_synthesis_cannot_cite_an_original_chunk_that_no_map_used():
    class UnmappedCitation(HierarchicalLLM):
        def generate(self, system_prompt, user_prompt):
            payload = json.loads(user_prompt)
            self.calls.append(payload)
            if "SUMMARIES" in payload:
                return "Khẳng định. [Không có trong ghi chú](source:uncited)"
            return f"Ghi chú. [Nguồn](source:{payload['CONTEXT'][0]['chunk_id']})"

    service, _, llm = hierarchy_for(
        [chunk("first", text="A" * 1200), chunk("uncited", text="B" * 300),
         chunk("last", page_number=2, text="C" * 1500)],
        provider=UnmappedCitation(), rag_summary_max_characters=2000,
        rag_summary_batch_characters=1500,
    )
    with pytest.raises(LLMError, match="outside"):
        service.summarize("Tóm tắt tài liệu", None)
    assert "uncited" not in {row["chunk_id"] for row in llm.calls[-1]["CONTEXT"]}


@pytest.mark.parametrize("repair", [False, True])
def test_long_summary_stream_buffers_maps_and_repairs_until_validated_final_answer(repair):
    from app.rag.prompt_builder import RAGPromptBuilder
    from app.rag.schemas import RAGAnswer
    from app.rag.service import RAGService

    class NativeHierarchy(HierarchicalLLM):
        def stream(self, system_prompt, user_prompt):
            if repair and not self.calls:
                self.calls.append(json.loads(user_prompt))
                yield "Ghi chú chưa có nguồn, tuyệt đối không hiển thị."
            else:
                yield self.generate(system_prompt, user_prompt)

    service, retriever, llm = hierarchy_for(
        [chunk("first", text="A" * 1800), chunk("second", page_number=2, text="B" * 1800)],
        provider=NativeHierarchy(), rag_summary_max_characters=2000,
        rag_summary_batch_characters=1000, rag_citation_repair_attempts=int(repair),
    )
    output = list(RAGService(retriever, llm, RAGPromptBuilder(), settings=service._settings).stream(
        "Tóm tắt tài liệu", document_ids=["network"]
    ))
    assert len(output) == 1
    assert isinstance(output[0], RAGAnswer)
    assert "Tổng hợp." in output[0].answer
    assert "Ghi chú" not in output[0].answer
    assert len(llm.calls) == 5 + int(repair)


def test_long_summary_cancellation_between_maps_stops_before_next_request():
    from threading import Event
    from app.rag.prompt_builder import RAGPromptBuilder
    from app.rag.service import RAGService

    stop, finished = Event(), Event()

    class CancelAfterMap(HierarchicalLLM):
        def stream(self, system_prompt, user_prompt):
            yield self.generate(system_prompt, user_prompt)
            stop.set()
            finished.set()

    service, retriever, llm = hierarchy_for(
        [chunk("first", text="A" * 1800), chunk("second", text="B" * 1800)],
        provider=CancelAfterMap(), rag_summary_max_characters=2000,
        rag_summary_batch_characters=1000,
    )
    output = list(RAGService(retriever, llm, RAGPromptBuilder(), settings=service._settings).stream(
        "Tóm tắt tài liệu", document_ids=["network"], cancelled=stop,
    ))
    assert finished.wait(1)
    assert output == []
    assert len(llm.calls) == 1


def test_every_stage_can_repair_once_with_a_preflight_bounded_request_count():
    class RepairsEveryStage(HierarchicalLLM):
        def __init__(self):
            super().__init__()
            self.seen = set()

        def generate(self, system_prompt, user_prompt):
            answer = super().generate(system_prompt, user_prompt)
            if user_prompt not in self.seen:
                self.seen.add(user_prompt)
                return "Chưa gắn nguồn."
            return answer

    service, _, llm = hierarchy_for(
        [chunk("first", text="A" * 1800), chunk("second", text="B" * 1800)],
        provider=RepairsEveryStage(), rag_summary_max_characters=2000,
        rag_summary_batch_characters=1000, rag_summary_max_batches=4,
        rag_citation_repair_attempts=1,
    )
    result = service.summarize("Tóm tắt tài liệu", None)
    assert "Tổng hợp." in result.answer
    assert len(llm.calls) == 10  # Four maps + one synthesis; at most two attempts each.
    assert llm.calls[0] == llm.calls[1]
    assert llm.calls[-2] == llm.calls[-1]


def test_long_summary_refuses_selected_document_without_indexed_text_before_generation():
    service, _, llm = hierarchy_for(
        [chunk("first", text="A" * 2100)], rag_summary_max_characters=2000,
    )
    with pytest.raises(DomainError, match="tài liệu"):
        service.summarize("Tóm tắt hai tài liệu", ["network", "missing"])
    assert llm.calls == []


def test_long_final_citations_must_cover_every_document():
    class MissingDocument(HierarchicalLLM):
        def generate(self, system_prompt, user_prompt):
            answer = super().generate(system_prompt, user_prompt)
            if "SUMMARIES" in self.calls[-1]:
                return "Chỉ một tài liệu. [Nguồn](source:first)"
            return answer

    service, _, _ = hierarchy_for(
        [chunk("first", text="A" * 1800), chunk("other", document_id="transport", text="B" * 1800)],
        provider=MissingDocument(), rag_summary_max_characters=2000,
    )
    with pytest.raises(LLMError, match="từng tài liệu"):
        service.summarize("Tóm tắt hai tài liệu", None)
