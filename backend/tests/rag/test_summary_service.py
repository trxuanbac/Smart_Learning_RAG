"""Document summaries exercise real domain values without an external LLM."""

import json

import pytest

from app.core.config import Settings
from app.core.exceptions import DomainError, ForbiddenError, LLMError
from app.rag.llms.base import LLMProvider
from app.rag.prompt_builder import INSUFFICIENT_CONTEXT_ANSWER
from app.rag.schemas import RetrievedChunk
from app.rag.summary_service import DocumentSummaryService, is_document_summary_question


class RecordingRetriever:
    """Return a controlled corpus and expose the retrieval boundary request."""

    def __init__(self, chunks: list[RetrievedChunk]) -> None:
        self.chunks = chunks
        self.calls: list[dict] = []

    def retrieve(
        self,
        question: str,
        top_k: int = 5,
        document_ids: list[str] | None = None,
        score_threshold: float | None = None,
    ) -> list[RetrievedChunk]:
        self.calls.append(
            {
                "question": question,
                "top_k": top_k,
                "document_ids": document_ids,
                "score_threshold": score_threshold,
            }
        )
        return self.chunks


class CapturingLLM(LLMProvider):
    """Capture the one external generation request and supply a fixed answer."""

    def __init__(self, answer: str) -> None:
        self.answer = answer
        self.calls: list[tuple[str, str]] = []

    def generate(self, system_prompt: str, user_prompt: str) -> str:
        self.calls.append((system_prompt, user_prompt))
        return self.answer


def chunk(
    chunk_id: str,
    *,
    document_id: str = "network",
    document_name: str = "Mạng.pdf",
    page_number: int = 1,
    chunk_index: int = 0,
    text: str = "LAN kết nối máy tính trong phạm vi cục bộ.",
    score: float = 0.2,
    rank: int = 1,
) -> RetrievedChunk:
    return RetrievedChunk(
        chunk_id=chunk_id,
        document_id=document_id,
        document_name=document_name,
        page_number=page_number,
        chunk_index=chunk_index,
        text=text,
        score=score,
        rank=rank,
    )


def service_for(
    chunks: list[RetrievedChunk],
    answer: str = "## Mạng\nLAN là mạng cục bộ. [Khái niệm](source:first)",
    **limits: int,
) -> tuple[DocumentSummaryService, RecordingRetriever, CapturingLLM]:
    retriever = RecordingRetriever(chunks)
    llm = CapturingLLM(answer)
    settings = Settings(_env_file=None).model_copy(
        update={
            "rag_summary_max_chunks": 1000,
            "rag_summary_max_characters": 40000,
            "rag_summary_max_sources": 16,
            "rag_summary_max_total_characters": 200000,
            "rag_summary_batch_characters": 12000,
            "rag_summary_max_batches": 20,
            "rag_summary_max_output_characters": 12000,
            **limits,
        }
    )
    return DocumentSummaryService(retriever, llm, settings), retriever, llm


@pytest.mark.parametrize(
    "question",
    [
        "Tóm tắt nội dung chính của tài liệu.",
        "Hãy tóm tắt hai tài liệu này giúp tôi.",
        "Tóm tắt những nội dung chính trong 2 tài liệu đã chọn",
        "Tóm tắt toàn bộ tài liệu",
        "Tóm tắt ngắn gọn các tài liệu này bằng tiếng Việt",
        "Bạn hãy tóm tắt nội dung chính của tài liệu tôi đã tải lên",
        "Tom tat noi dung chinh cua cac tai lieu da tai len",
        "Summarize this document.",
        "Summarize both documents",
        "Please summarize the main contents of these documents",
        "Give me an overview of these files.",
    ],
)
def test_whole_document_summary_requests_are_recognized(question: str) -> None:
    assert is_document_summary_question(question) is True


@pytest.mark.parametrize(
    "question",
    [
        "Tóm tắt khái niệm LAN",
        "Tóm tắt khái niệm LAN trong tài liệu",
        "Tóm tắt sự khác nhau giữa LAN và WAN từ các tài liệu này",
        "Tài liệu nói gì về LAN?",
        "Summarize the concept of LAN in this document",
        "What is the summary of the LAN definition?",
        "Tóm tắt",
        "",
    ],
)
def test_topic_specific_questions_stay_on_the_qa_path(question: str) -> None:
    assert is_document_summary_question(question) is False


def test_complete_context_includes_first_middle_last_in_document_page_order() -> None:
    corpus = [
        chunk("last", page_number=3, text="Kết luận: thiết kế phân lớp giảm độ phức tạp.", score=0.9),
        chunk("other", document_id="transport", document_name="Giao vận.pdf", text="TCP bảo đảm thứ tự byte.", score=0.4),
        chunk("middle-b", page_number=2, chunk_index=1, text="Token độc nhất: cửa sổ trượt.", score=0.01),
        chunk("first", text="Mở đầu: mạng máy tính dùng để trao đổi dữ liệu.", score=0.7),
        chunk("middle-a", page_number=2, text="Phân lớp chia trách nhiệm giao thức.", score=-0.2),
    ]
    service, retriever, llm = service_for(
        corpus,
        answer="## Mạng\nCác ý chính. [Mở đầu](source:first)\n## Giao vận\nThứ tự byte. [TCP](source:other)",
        rag_max_context_characters=20,
    )
    allowed = ["transport", "network"]

    result = service.summarize("Tóm tắt hai tài liệu này", allowed)

    assert retriever.calls == [
        {
            "question": "Tóm tắt hai tài liệu này",
            "top_k": 1001,
            "document_ids": ["transport", "network"],
            "score_threshold": None,
        }
    ]
    assert retriever.calls[0]["document_ids"] is allowed
    assert len(llm.calls) == 1
    context = json.loads(llm.calls[0][1])["CONTEXT"]
    assert [item["chunk_id"] for item in context] == [
        "first", "middle-a", "middle-b", "last", "other"
    ]
    assert [item["text"] for item in context] == [
        "Mở đầu: mạng máy tính dùng để trao đổi dữ liệu.",
        "Phân lớp chia trách nhiệm giao thức.",
        "Token độc nhất: cửa sổ trượt.",
        "Kết luận: thiết kế phân lớp giảm độ phức tạp.",
        "TCP bảo đảm thứ tự byte.",
    ]
    assert [item["score"] for item in context] == [0.7, -0.2, 0.01, 0.9, 0.4]
    assert "2 tài liệu" in result.answer
    assert "4 trang" in result.answer
    assert "văn bản" in result.answer
    assert "OCR" in result.answer
    assert [source.chunk_id for source in result.sources] == ["first", "other"]
    assert [source.rank for source in result.sources] == [1, 2]
    assert [source.score for source in result.sources] == [0.7, 0.4]
    assert result.sources[0].text == "Mở đầu: mạng máy tính dùng để trao đổi dữ liệu."
    assert result.sources[1].text == "TCP bảo đảm thứ tự byte."
    assert [item.chunk_id for item in corpus] == ["last", "other", "middle-b", "first", "middle-a"]


def test_summary_bypasses_similarity_threshold_even_for_low_score_text() -> None:
    service, retriever, llm = service_for([chunk("first", score=-0.9)])

    result = service.summarize("Tóm tắt tài liệu", None)

    assert retriever.calls[0]["score_threshold"] is None
    assert retriever.calls[0]["document_ids"] is None
    assert json.loads(llm.calls[0][1])["CONTEXT"][0]["score"] == -0.9
    assert result.sources[0].score == -0.9


def test_chunk_capacity_refuses_without_a_partial_summary_or_llm_call() -> None:
    service, retriever, llm = service_for(
        [chunk("first"), chunk("second"), chunk("third")],
        rag_summary_max_chunks=2,
    )

    with pytest.raises(DomainError, match="(?i)(quá|vượt).*(giới hạn|đoạn)"):
        service.summarize("Tóm tắt tài liệu", ["network"])

    assert retriever.calls[0]["top_k"] == 3
    assert llm.calls == []


def test_character_capacity_refuses_before_generation_instead_of_truncating() -> None:
    service, _, llm = service_for(
        [chunk("first", text="A" * 600), chunk("second", text="B" * 401)],
        rag_summary_max_characters=1000,
        rag_summary_max_total_characters=1000,
    )

    with pytest.raises(DomainError, match="(?i)(quá|vượt).*(giới hạn|ký tự)"):
        service.summarize("Tóm tắt tài liệu", ["network"])

    assert llm.calls == []


def test_exact_capacity_keeps_complete_text_and_generates_once() -> None:
    service, _, llm = service_for(
        [chunk("first", text="A" * 600), chunk("second", text="B" * 400)],
        rag_summary_max_chunks=2,
        rag_summary_max_characters=1000,
    )

    result = service.summarize("Tóm tắt tài liệu", ["network"])

    assert len(llm.calls) == 1
    assert [len(item["text"]) for item in json.loads(llm.calls[0][1])["CONTEXT"]] == [600, 400]
    assert result.sources[0].text == "A" * 600


@pytest.mark.parametrize("allowed", [["network"], []])
def test_foreign_document_is_rejected_before_generation(allowed: list[str]) -> None:
    service, _, llm = service_for([chunk("first", document_id="private")])

    with pytest.raises(ForbiddenError):
        service.summarize("Tóm tắt tài liệu", allowed)

    assert llm.calls == []


@pytest.mark.parametrize(
    "corpus",
    [[], [chunk("closing", text="Cảm ơn các bạn đã lắng nghe!"), chunk("number", text="12")]],
)
def test_empty_or_only_definite_boilerplate_returns_exact_refusal_without_llm(
    corpus: list[RetrievedChunk],
) -> None:
    service, _, llm = service_for(corpus)

    result = service.summarize("Tóm tắt tài liệu", None)

    assert result.answer == INSUFFICIENT_CONTEXT_ANSWER
    assert result.sources == []
    assert llm.calls == []


def test_short_academic_text_and_headings_survive_closing_slide_filter() -> None:
    service, _, llm = service_for(
        [
            chunk("closing", text="Thank you!", page_number=4),
            chunk("first", text="LAN: Local Area Network.", page_number=1),
            chunk("heading", text="Mô hình OSI", page_number=2),
            chunk("number", text="4", page_number=4, chunk_index=1),
        ]
    )

    result = service.summarize("Tóm tắt tài liệu", None)

    assert [item["text"] for item in json.loads(llm.calls[0][1])["CONTEXT"]] == [
        "LAN: Local Area Network.", "Mô hình OSI"
    ]
    assert "2 trang" in result.answer


@pytest.mark.parametrize(
    "answer",
    [
        "Nội dung không có nguồn.",
        "Nội dung. [Nguồn](source:invented)",
        "Nội dung. [Nguồn](source:first) [Bịa](source:invented)",
    ],
)
def test_missing_or_unknown_summary_citations_are_rejected(answer: str) -> None:
    service, _, llm = service_for([chunk("first")], answer=answer)

    with pytest.raises(LLMError):
        service.summarize("Tóm tắt tài liệu", ["network"])

    assert len(llm.calls) == 1


def test_citations_must_cover_every_document_in_summary_scope() -> None:
    service, _, _ = service_for(
        [chunk("first"), chunk("other", document_id="transport", document_name="Giao vận.pdf")]
    )

    with pytest.raises(LLMError):
        service.summarize("Tóm tắt hai tài liệu", None)


def test_source_limit_rejects_extra_citations_instead_of_silently_hiding_them() -> None:
    service, _, _ = service_for(
        [chunk("first"), chunk("second", page_number=2)],
        answer="[Một](source:first) [Hai](source:second)",
        rag_summary_max_sources=1,
    )

    with pytest.raises(LLMError):
        service.summarize("Tóm tắt tài liệu", None)


def test_source_budget_must_allow_at_least_one_source_per_document_before_llm() -> None:
    service, _, llm = service_for(
        [chunk("first"), chunk("other", document_id="transport")],
        rag_summary_max_sources=1,
    )
    with pytest.raises(DomainError, match="giới hạn tóm tắt"):
        service.summarize("Tóm tắt tài liệu", None)
    assert llm.calls == []


def test_sources_are_real_cited_chunks_sorted_by_original_similarity() -> None:
    service, _, llm = service_for(
        [
            chunk("first", text="LAN là mạng cục bộ.", score=0.05, rank=3),
            chunk("second", page_number=2, text="WAN kết nối nhiều khu vực.", score=0.8, rank=2),
            chunk("uncited", page_number=3, text="Nội dung nền không được trích dẫn.", score=0.9),
        ],
        answer="Bản tóm tắt ngắn. [LAN](source:first) [WAN](source:second)",
    )

    result = service.summarize("Tóm tắt tài liệu", None)

    assert len(llm.calls) == 1
    assert [source.model_dump() for source in result.sources] == [
        {
            "chunk_id": "second", "document_id": "network", "document_name": "Mạng.pdf",
            "page_number": 2, "chunk_index": 0, "text": "WAN kết nối nhiều khu vực.",
            "score": 0.8, "rank": 1,
        },
        {
            "chunk_id": "first", "document_id": "network", "document_name": "Mạng.pdf",
            "page_number": 1, "chunk_index": 0, "text": "LAN là mạng cục bộ.",
            "score": 0.05, "rank": 2,
        },
    ]
    assert "Bản tóm tắt ngắn." in result.answer


@pytest.mark.parametrize(
    "question", ["", " \n ", pytest.param("x" * 10001, id="oversized")]
)
def test_invalid_summary_question_does_not_reach_retrieval_or_llm(question: str) -> None:
    service, retriever, llm = service_for([chunk("first")])

    with pytest.raises(ValueError):
        service.summarize(question, None)

    assert retriever.calls == []
    assert llm.calls == []
