"""RAG dispatch and authorization before any evidence reaches a model."""

import json
from unittest.mock import create_autospec

import pytest

from app.core.config import Settings
from app.core.exceptions import ApplicationError
from app.rag.llms.base import LLMProvider
from app.rag.prompt_builder import RAGPromptBuilder
from app.rag.retriever import Retriever
from app.rag.schemas import RetrievedChunk
from app.rag.service import RAGService


def evidence(identifier: str, text: str, page: int = 1, document: str = "allowed") -> RetrievedChunk:
    return RetrievedChunk(
        chunk_id=identifier, document_id=document, document_name="Lecture.pdf",
        page_number=page, chunk_index=page-1, text=text, score=0.6, rank=1,
    )


def setup(chunks: list[RetrievedChunk], answer: str):
    retriever = create_autospec(Retriever, instance=True)
    llm = create_autospec(LLMProvider, instance=True)
    retriever.retrieve.return_value = chunks
    llm.generate.return_value = answer
    service = RAGService(retriever, llm, RAGPromptBuilder(), settings=Settings(_env_file=None))
    return retriever, llm, service


def test_qa_uses_bounded_candidates_but_returns_only_selected_real_evidence():
    retriever, llm, service = setup([
        evidence("end", "Thank you for your attention!"),
        evidence("title", "CÁC PHẦN MỀM TERMINAL", 30),
        evidence("body", "Cấu hình Router Cisco bằng kết nối Console.", 31),
    ], "Dùng kết nối Console [1](source:body).")
    result = service.ask("Cấu hình Router Cisco bằng cách nào?", top_k=1, document_ids=["allowed"], score_threshold=0.4)
    retriever.retrieve.assert_called_once_with(
        "Cấu hình Router Cisco bằng cách nào?", top_k=3,
        document_ids=["allowed"], score_threshold=0.4,
    )
    assert [source.chunk_id for source in result.sources] == ["body"]
    assert result.sources[0].score == 0.6
    prompt = json.loads(llm.generate.call_args.args[1])
    assert [item["chunk_id"] for item in prompt["CONTEXT"]] == ["body"]


@pytest.mark.parametrize("question", ["Máy chủ là gì?", "Tóm tắt nội dung chính của tài liệu."])
def test_foreign_source_is_rejected_before_prompting(question):
    _, llm, service = setup([evidence("foreign", "PRIVATE CONTENT", document="forbidden")], "Never return")
    with pytest.raises(ApplicationError):
        service.ask(question, document_ids=["allowed"])
    llm.generate.assert_not_called()


def test_summary_dispatch_reads_all_pages_without_similarity_floor():
    chunks = [evidence("first", "Máy chủ cung cấp dịch vụ.", 1),
              evidence("middle", "Router kết nối các mạng khác nhau.", 20),
              evidence("last", "IOS hỗ trợ trợ giúp cú pháp bằng dấu hỏi.", 50)]
    retriever, llm, service = setup(chunks, "Tổng quan [1](source:first), mạng [2](source:middle), lệnh [3](source:last).")
    result = service.ask("Tóm tắt nội dung chính của tài liệu.", top_k=1, document_ids=["allowed"], score_threshold=0.99)
    retriever.retrieve.assert_called_once_with(
        "Tóm tắt nội dung chính của tài liệu.", top_k=1001,
        document_ids=["allowed"], score_threshold=None,
    )
    assert len(llm.generate.call_args_list) == 1
    context = json.loads(llm.generate.call_args.args[1])["CONTEXT"]
    assert {item["chunk_id"] for item in context} == {"first", "middle", "last"}
    assert {item.chunk_id for item in result.sources} == {"first", "middle", "last"}
    assert "3" in result.answer and "văn bản" in result.answer.lower()
