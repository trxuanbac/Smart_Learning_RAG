"""Long summaries persist only validated synthesis with original PDF sources."""

from threading import Event
from uuid import UUID

import pymupdf
import pytest
from sqlalchemy import select

from app.api.rag_dependencies import get_llm_provider
from app.api.v1.conversations import get_conversation_service
from app.models import DocumentChunk, Message, MessageSource
from app.repositories.document_chunk_repository import DocumentChunkRepository
from app.schemas.conversation import MessageCreate
from app.services.chat_service import ChatService
from app.rag.prompt_builder import RAGPromptBuilder
from app.rag.service import RAGService
from tests.business.test_answer_quality_integration import summary_resources  # noqa: F401
from tests.evaluation.test_answer_quality_pipeline import answer_quality_model  # noqa: F401
from tests.business.test_chat_streaming import frames
from tests.rag.test_long_summary_service import HierarchicalLLM


class NativeHierarchy(HierarchicalLLM):
    def generate(self, system_prompt, user_prompt):
        answer = super().generate(system_prompt, user_prompt)
        payload = self.calls[-1]
        if "SUMMARIES" not in payload:
            # One representative citation keeps these deliberately tiny test
            # budgets meaningful even when a page has several real chunks.
            return f"Ghi chú. [Nguồn](source:{payload['CONTEXT'][0]['chunk_id']})"
        return answer

    def stream(self, system_prompt, user_prompt):
        yield self.generate(system_prompt, user_prompt)


@pytest.fixture
def long_conversation(client, headers, summary_resources):  # noqa: F811
    with pymupdf.open() as pdf:
        for page in range(1, 4):
            pdf.new_page().insert_textbox(
                (72, 72, 520, 760),
                "\n".join(
                    f"Artificial intelligence page {page} section {line} uses data and learning algorithms."
                    for line in range(14)
                ),
                fontsize=10,
            )
        document = client.post(
            "/api/v1/documents", headers=headers["student"], data={"visibility": "PRIVATE"},
            files={"file": ("Long.pdf", pdf.tobytes(), "application/pdf")},
        )
    assert document.status_code == 201, document.text
    response = client.post(
        "/api/v1/conversations", headers=headers["student"],
        json={"scope": "PRIVATE_DOCUMENT", "document_id": document.json()["id"]},
    )
    assert response.status_code == 201, response.text
    client.app.state.settings = client.app.state.settings.model_copy(update={
        "rag_summary_max_characters": 1000, "rag_summary_batch_characters": 500,
        "rag_summary_max_output_characters": 1000,
    })
    return response.json()["id"]


@pytest.mark.parametrize("streaming", [False, True])
def test_long_summary_saves_only_synthesis_and_original_authorized_sources(
    client, headers, db, long_conversation, streaming,
):
    provider = NativeHierarchy()
    client.app.dependency_overrides[get_llm_provider] = lambda: provider
    response = client.post(
        f"/api/v1/conversations/{long_conversation}/messages",
        headers={**headers["student"], **({"Accept": "text/event-stream"} if streaming else {})},
        json={"content": "Tóm tắt nội dung chính của tài liệu."},
    )
    assert response.status_code == (200 if streaming else 201), response.text
    if streaming:
        events = frames(response)
        assert all(kind != "delta" for kind, _ in events)
        assert events[-1][0] == "complete"
        final = events[-1][1]
    else:
        final = response.json()
    assistant = final["assistant_message"]
    assert "Tổng hợp." in assistant["content"]
    assert "Ghi chú riêng" not in assistant["content"]
    assert "3 trang có văn bản" in assistant["content"]
    assert len(provider.calls) > 2
    assert "SUMMARIES" in provider.calls[-1]
    originals = {row.chunk_id: row for row in db.scalars(select(DocumentChunk))}
    for source in assistant["sources"]:
        original = originals[source["chunk_id"]]
        assert source["document_chunk_id"] == str(original.id)
        assert source["text"] == original.text
        assert source["page_number"] == original.page_number
    assert len(list(db.scalars(select(Message)))) == 2
    assert len(list(db.scalars(select(MessageSource)))) == len(assistant["sources"])


@pytest.mark.parametrize("stage", ["map", "final"])
@pytest.mark.parametrize("streaming", [False, True])
def test_invalid_long_summary_at_any_stage_rolls_back_entire_exchange(
    client, headers, db, long_conversation, stage, streaming,
):
    class Fabricated(NativeHierarchy):
        def generate(self, system_prompt, user_prompt):
            answer = super().generate(system_prompt, user_prompt)
            if ("SUMMARIES" in self.calls[-1]) == (stage == "final"):
                return "Không hợp lệ. [Nguồn](source:private-foreign-source)"
            return answer

    provider = Fabricated()
    client.app.dependency_overrides[get_llm_provider] = lambda: provider
    response = client.post(
        f"/api/v1/conversations/{long_conversation}/messages",
        headers={**headers["student"], **({"Accept": "text/event-stream"} if streaming else {})},
        json={"content": "Tóm tắt nội dung chính của tài liệu."},
    )
    assert response.status_code == (200 if streaming else 502), response.text
    assert "private-foreign-source" not in response.text
    assert provider.calls
    assert ("SUMMARIES" in provider.calls[-1]) is (stage == "final")
    if streaming:
        events = frames(response)
        assert all(kind not in ("complete", "delta") for kind, _ in events)
        assert events[-1][0] == "error"
    assert list(db.scalars(select(Message))) == []
    assert list(db.scalars(select(MessageSource))) == []


def test_cancelled_long_summary_does_not_save_partial_messages_or_start_next_batch(
    client, accounts, db, long_conversation, summary_resources,  # noqa: F811
):
    stop = Event()

    class CancelAfterMap(NativeHierarchy):
        def stream(self, system_prompt, user_prompt):
            yield self.generate(system_prompt, user_prompt)
            stop.set()

    provider = CancelAfterMap()
    _, retriever = summary_resources
    settings = client.app.state.settings
    service = ChatService(
        get_conversation_service(db), DocumentChunkRepository(db),
        RAGService(retriever, provider, RAGPromptBuilder(), settings=settings), settings,
    )
    events = list(service.stream(
        UUID(long_conversation), MessageCreate(content="Tóm tắt nội dung chính của tài liệu."),
        accounts["student"], cancelled=stop,
    ))
    assert all(item["event"] not in ("complete", "delta") for item in events)
    assert len(provider.calls) == 1
    assert list(db.scalars(select(Message))) == []
    assert list(db.scalars(select(MessageSource))) == []


def test_page_range_in_real_pipeline_summarizes_only_requested_pdf_page(
    client, headers, long_conversation,
):
    provider = NativeHierarchy()
    client.app.dependency_overrides[get_llm_provider] = lambda: provider
    response = client.post(
        f"/api/v1/conversations/{long_conversation}/messages", headers=headers["student"],
        json={"content": "Tóm tắt nội dung chính của tài liệu từ trang 2 đến trang 2."},
    )
    assert response.status_code == 201, response.text
    final = response.json()["assistant_message"]
    assert "trang PDF 2–2" in final["content"]
    assert {source["page_number"] for source in final["sources"]} == {2}
    assert all(
        row["page_number"] == 2
        for payload in provider.calls if "SUMMARIES" not in payload
        for row in payload["CONTEXT"]
    )


@pytest.mark.parametrize("streaming", [False, True])
def test_oversized_summary_returns_clear_limit_error_without_partial_exchange(
    client, headers, db, long_conversation, streaming,
):
    class Oversized(NativeHierarchy):
        def generate(self, system_prompt, user_prompt):
            return "X" * 1001 + super().generate(system_prompt, user_prompt)

    client.app.dependency_overrides[get_llm_provider] = lambda: Oversized()
    response = client.post(
        f"/api/v1/conversations/{long_conversation}/messages",
        headers={**headers["student"], **({"Accept": "text/event-stream"} if streaming else {})},
        json={"content": "Tóm tắt nội dung chính của tài liệu."},
    )
    assert response.status_code == (200 if streaming else 502), response.text
    assert "vượt giới hạn ký tự" in response.text
    assert list(db.scalars(select(Message))) == []
    assert list(db.scalars(select(MessageSource))) == []
