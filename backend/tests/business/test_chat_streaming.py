"""Real HTTP streaming, authorization and atomic message persistence."""

import json
from collections.abc import Iterator
from threading import Event

import pytest

from app.api.rag_dependencies import get_llm_provider
from app.rag.llms.base import LLMProvider


class NativeTestProvider(LLMProvider):
    """Substitute only the external model, keeping the complete app pipeline."""

    def generate(self, system_prompt: str, user_prompt: str) -> str:
        chunk = json.loads(user_prompt)["CONTEXT"][0]["chunk_id"]
        return f"Artificial intelligence uses data. [Source](source:{chunk})"

    def stream(self, system_prompt: str, user_prompt: str) -> Iterator[str]:
        yield "Artificial intelligence uses data. "
        chunk = json.loads(user_prompt)["CONTEXT"][0]["chunk_id"]
        yield f"[Source](source:{chunk})"


@pytest.fixture
def conversation(client, headers, rag_resources, pdf_bytes):
    uploaded = client.post(
        "/api/v1/documents",
        headers=headers["student"],
        data={"visibility": "PRIVATE"},
        files={"file": ("AI.pdf", pdf_bytes, "application/pdf")},
    )
    assert uploaded.status_code == 201, uploaded.text
    response = client.post(
        "/api/v1/conversations",
        headers=headers["student"],
        json={"scope": "PRIVATE_DOCUMENT", "document_id": uploaded.json()["id"]},
    )
    assert response.status_code == 201, response.text
    client.app.dependency_overrides[get_llm_provider] = lambda: NativeTestProvider()
    return response.json()["id"]


def frames(response) -> list[tuple[str, dict]]:
    output = []
    for frame in response.text.strip().split("\n\n"):
        lines = frame.splitlines()
        output.append(
            (lines[0].removeprefix("event: "), json.loads(lines[1].removeprefix("data: ")))
        )
    return output


def test_streaming_accept_yields_deltas_then_persisted_complete_exchange(
    client, headers, conversation
):
    response = client.post(
        f"/api/v1/conversations/{conversation}/messages",
        headers={**headers["student"], "Accept": "text/event-stream"},
        json={"content": "Artificial intelligence data?"},
    )
    assert response.status_code == 200, response.text
    assert response.headers["content-type"].startswith("text/event-stream")
    events = frames(response)
    assert events[0] == ("status", {"stage": "retrieving"})
    status_stages = [data["stage"] for kind, data in events if kind == "status"]
    assert status_stages == ["retrieving", "generating", "validating", "saving"]
    generating_data = next(
        data for kind, data in events if kind == "status" and data["stage"] == "generating"
    )
    assert generating_data["source_count"] >= 1
    assert [event for event, _ in events].count("delta") == 2
    assert events[-1][0] == "complete"
    final = events[-1][1]
    assert final["assistant_message"]["sources"][0]["document_name"] == "AI.pdf"
    assert final["assistant_message"]["evidence_status"] == "CITED"
    detail = client.get(f"/api/v1/conversations/{conversation}", headers=headers["student"]).json()
    assert len(detail["messages"]) == 2
    assert detail["messages"][1]["content"] == final["assistant_message"]["content"]


def test_streaming_failure_rolls_back_partial_exchange(client, headers, conversation):
    class BadCitation(NativeTestProvider):
        def stream(self, system_prompt: str, user_prompt: str) -> Iterator[str]:
            yield "Partial answer "
            yield "[Wrong source](source:invented)"

    client.app.dependency_overrides[get_llm_provider] = lambda: BadCitation()
    response = client.post(
        f"/api/v1/conversations/{conversation}/messages",
        headers={**headers["student"], "Accept": "text/event-stream"},
        json={"content": "Artificial intelligence data?"},
    )
    events = frames(response)
    assert events[-1][0] == "error"
    assert all(kind != "complete" for kind, _ in events)
    detail = client.get(f"/api/v1/conversations/{conversation}", headers=headers["student"]).json()
    assert detail["messages"] == []


def test_streaming_owner_check_happens_before_headers_or_model(client, headers, conversation):
    response = client.post(
        f"/api/v1/conversations/{conversation}/messages",
        headers={**headers["other"], "Accept": "text/event-stream"},
        json={"content": "Artificial intelligence data?"},
    )
    assert response.status_code == 403


def test_existing_json_client_remains_compatible(client, headers, conversation):
    response = client.post(
        f"/api/v1/conversations/{conversation}/messages",
        headers=headers["student"],
        json={"content": "Artificial intelligence data?"},
    )
    assert response.status_code == 201, response.text
    assert response.headers["content-type"].startswith("application/json")
    assert response.json()["assistant_message"]["evidence_status"] == "CITED"


def test_cancellation_during_final_response_assembly_rolls_back(
    client,
    accounts,
    settings,
    db,
    conversation,
    rag_resources,
    monkeypatch,
):
    from uuid import UUID
    from app.api.rag_dependencies import get_rag_service
    from app.api.v1.conversations import get_conversation_service
    from app.repositories.document_chunk_repository import DocumentChunkRepository
    from app.schemas.conversation import MessageCreate
    from app.services.chat_service import ChatService

    stop = Event()
    embedding, store = rag_resources
    rag = get_rag_service(embedding, store, NativeTestProvider(), settings)
    service = ChatService(get_conversation_service(db), DocumentChunkRepository(db), rag, settings)
    original = service.conversations.message_response

    def cancel_after_building_message(message, user):
        result = original(message, user)
        if message.role.value == "ASSISTANT":
            stop.set()
        return result

    monkeypatch.setattr(service.conversations, "message_response", cancel_after_building_message)
    events = list(
        service.stream(
            UUID(conversation),
            MessageCreate(content="Artificial intelligence?"),
            accounts["student"],
            cancelled=stop,
        )
    )
    assert all(item["event"] != "complete" for item in events)
    assert service.conversations.messages.list_for_conversation(UUID(conversation)) == []


@pytest.mark.parametrize("streaming", [False, True])
def test_missing_citation_is_repaired_before_one_exchange_is_committed(
    client, headers, conversation, streaming
):
    class RecoveringProvider(NativeTestProvider):
        def __init__(self) -> None:
            self.calls = 0

        def generate(self, system_prompt: str, user_prompt: str) -> str:
            self.calls += 1
            if self.calls == 1:
                return "Initial answer without a source."
            return super().generate(system_prompt, user_prompt)

        def stream(self, system_prompt: str, user_prompt: str) -> Iterator[str]:
            yield self.generate(system_prompt, user_prompt)

    provider = RecoveringProvider()
    client.app.state.settings = client.app.state.settings.model_copy(
        update={"rag_require_citations": True, "rag_citation_repair_attempts": 1}
    )
    client.app.dependency_overrides[get_llm_provider] = lambda: provider
    response = client.post(
        f"/api/v1/conversations/{conversation}/messages",
        headers={**headers["student"], **({"Accept": "text/event-stream"} if streaming else {})},
        json={"content": "Artificial intelligence data?"},
    )
    assert response.status_code == (200 if streaming else 201), response.text
    if streaming:
        events = frames(response)
        assert events[-1][0] == "complete"
        assert [data["text"] for kind, data in events if kind == "delta"] == [
            "Initial answer without a source."
        ]
        final = events[-1][1]
    else:
        final = response.json()
    assert final["assistant_message"]["evidence_status"] == "CITED"
    assert "Initial answer" not in final["assistant_message"]["content"]
    assert provider.calls == 2
    detail = client.get(f"/api/v1/conversations/{conversation}", headers=headers["student"]).json()
    assert len(detail["messages"]) == 2
    assert detail["messages"][1]["content"] == final["assistant_message"]["content"]


@pytest.mark.parametrize("streaming", [False, True])
def test_failed_citation_repair_rolls_back_both_attempts_and_reports_vietnamese(
    client, headers, conversation, streaming
):
    class UncitedProvider(NativeTestProvider):
        def __init__(self) -> None:
            self.calls = 0

        def generate(self, system_prompt: str, user_prompt: str) -> str:
            self.calls += 1
            return "Answer without citations."

        def stream(self, system_prompt: str, user_prompt: str) -> Iterator[str]:
            yield self.generate(system_prompt, user_prompt)

    provider = UncitedProvider()
    client.app.state.settings = client.app.state.settings.model_copy(
        update={"rag_require_citations": True, "rag_citation_repair_attempts": 1}
    )
    client.app.dependency_overrides[get_llm_provider] = lambda: provider
    response = client.post(
        f"/api/v1/conversations/{conversation}/messages",
        headers={**headers["student"], **({"Accept": "text/event-stream"} if streaming else {})},
        json={"content": "Artificial intelligence data?"},
    )
    assert response.status_code == (200 if streaming else 502)
    assert "Câu trả lời chưa có trích dẫn nguồn hợp lệ." in response.text
    assert "Language provider" not in response.text
    assert provider.calls == 2
    if streaming:
        assert all(kind != "complete" for kind, _ in frames(response))
    detail = client.get(f"/api/v1/conversations/{conversation}", headers=headers["student"]).json()
    assert detail["messages"] == []
