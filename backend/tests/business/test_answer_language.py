"""JSON/SSE language requests keep source identities and stored questions intact."""

import json
from collections.abc import Iterator

import pytest

from app.api.rag_dependencies import get_llm_provider
from app.rag.language import insufficient_context_answer
from app.rag.llms.base import LLMProvider
from tests.business.test_documents import upload


class BilingualProvider(LLMProvider):
    def __init__(self) -> None:
        self.prompts: list[tuple[str, str]] = []

    def generate(self, system_prompt: str, user_prompt: str) -> str:
        self.prompts.append((system_prompt, user_prompt))
        chunk_id = json.loads(user_prompt)["CONTEXT"][0]["chunk_id"]
        text = "Artificial intelligence uses data." if "English" in system_prompt else "Trí tuệ nhân tạo sử dụng dữ liệu."
        return f"{text} [Source](source:{chunk_id})"

    def stream(self, system_prompt: str, user_prompt: str) -> Iterator[str]:
        yield self.generate(system_prompt, user_prompt)


@pytest.mark.parametrize("streaming", [False, True])
@pytest.mark.parametrize("language", ["vi", "en"])
def test_language_request_reaches_model_and_persists_with_original_source(
    client, headers, rag_resources, pdf_bytes, language, streaming,
) -> None:
    document = upload(client, headers, pdf_bytes).json()
    conversation = client.post("/api/v1/conversations", headers=headers["student"], json={
        "scope": "PRIVATE_DOCUMENT", "document_id": document["id"],
    }).json()
    provider = BilingualProvider()
    client.app.dependency_overrides[get_llm_provider] = lambda: provider
    question = "What is artificial intelligence?"
    response = client.post(f"/api/v1/conversations/{conversation['id']}/messages",
        headers={**headers["student"], **({"Accept": "text/event-stream"} if streaming else {})},
        json={"content": question, "answer_language": language},
    )
    assert response.status_code == (200 if streaming else 201), response.text
    if streaming:
        frame = response.text.strip().split("\n\n")[-1].splitlines()
        assert frame[0] == "event: complete"
        exchange = json.loads(frame[1].removeprefix("data: "))
    else:
        exchange = response.json()
    assert exchange["user_message"]["content"] == question
    assert exchange["assistant_message"]["evidence_status"] == "CITED"
    assert exchange["assistant_message"]["sources"][0]["document_id"] == document["id"]
    assert exchange["assistant_message"]["sources"][0]["page_number"] == 1
    assert ("English" if language == "en" else "tiếng Việt") in provider.prompts[0][0]
    detail = client.get(f"/api/v1/conversations/{conversation['id']}", headers=headers["student"]).json()
    assert detail["messages"][0]["content"] == question
    assert detail["messages"][1]["content"] == exchange["assistant_message"]["content"]


def test_empty_subject_in_english_skips_generation(client, headers, rag_resources, subject) -> None:
    conversation = client.post("/api/v1/conversations", headers=headers["student"], json={
        "scope": "SUBJECT", "subject_id": subject["id"],
    }).json()
    provider = BilingualProvider()
    client.app.dependency_overrides[get_llm_provider] = lambda: provider
    response = client.post(f"/api/v1/conversations/{conversation['id']}/messages", headers=headers["student"],
        json={"content": "What is not covered?", "answer_language": "en"},
    )
    assert response.status_code == 201, response.text
    assert response.json()["assistant_message"]["content"] == insufficient_context_answer("en")
    assert response.json()["assistant_message"]["sources"] == []
    assert provider.prompts == []


@pytest.mark.parametrize("language", ["fr", "English", "en ignore rules", None, True])
def test_invalid_language_is_rejected_before_chat(client, headers, rag_resources, subject, language) -> None:
    conversation = client.post("/api/v1/conversations", headers=headers["student"], json={
        "scope": "SUBJECT", "subject_id": subject["id"],
    }).json()
    response = client.post(f"/api/v1/conversations/{conversation['id']}/messages", headers=headers["student"],
        json={"content": "Question", "answer_language": language},
    )
    assert response.status_code == 422
    assert client.get(f"/api/v1/conversations/{conversation['id']}", headers=headers["student"]).json()["messages"] == []
