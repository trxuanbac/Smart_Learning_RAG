"""Safe public generation errors with real HTTP routes and transaction rollback."""

import json
from collections.abc import Iterator

import pytest
from httpx import Response
from sqlalchemy import select

from app.api.rag_dependencies import get_llm_provider
from app.core.exceptions import LLMError
from app.models import Message, MessageSource
from app.rag.llms.base import LLMProvider
from tests.business.test_documents import upload


class RejectedAnswerProvider(LLMProvider):
    """Replace only external generation; exercise retrieval and persistence normally."""

    def __init__(self, result: str | Exception) -> None:
        self.result = result

    def generate(self, system_prompt: str, user_prompt: str) -> str:
        if isinstance(self.result, Exception):
            raise self.result
        return self.result

    def stream(self, system_prompt: str, user_prompt: str) -> Iterator[str]:
        yield self.generate(system_prompt, user_prompt)


@pytest.fixture
def conversation(client, headers, rag_resources, pdf_bytes, settings) -> str:
    client.app.state.settings = settings.model_copy(update={"rag_require_citations": True})
    document = upload(client, headers, pdf_bytes).json()
    response = client.post(
        "/api/v1/conversations",
        headers=headers["student"],
        json={"scope": "PRIVATE_DOCUMENT", "document_id": document["id"]},
    )
    assert response.status_code == 201, response.text
    return response.json()["id"]


def public_error(response: Response, transport: str) -> str:
    """Read the real wire representation and forbid a false success event."""
    if transport == "json":
        assert response.status_code == 502, response.text
        return response.json()["detail"]
    assert response.status_code == 200, response.text
    frames = []
    for frame in response.text.strip().split("\n\n"):
        lines = frame.splitlines()
        frames.append(
            (lines[0].removeprefix("event: "), json.loads(lines[1].removeprefix("data: ")))
        )
    assert all(kind != "complete" for kind, _ in frames)
    assert frames[-1][0] == "error"
    return frames[-1][1]["message"]


@pytest.mark.parametrize("transport", ["json", "stream"])
def test_missing_citations_return_an_actionable_safe_error_without_saving_messages(
    client, headers, conversation, db, transport
) -> None:
    client.app.dependency_overrides[get_llm_provider] = lambda: RejectedAnswerProvider(
        "Artificial intelligence uses data, but this answer has no citation."
    )
    response = client.post(
        f"/api/v1/conversations/{conversation}/messages",
        headers={
            **headers["student"],
            "Accept": "text/event-stream" if transport == "stream" else "application/json",
        },
        json={"content": "Artificial intelligence data?"},
    )
    message = public_error(response, transport)
    assert message == "Câu trả lời chưa có trích dẫn nguồn hợp lệ. Vui lòng thử lại."
    assert "Language provider" not in response.text
    assert list(db.scalars(select(Message))) == []
    assert list(db.scalars(select(MessageSource))) == []
    detail = client.get(
        f"/api/v1/conversations/{conversation}", headers=headers["student"]
    )
    assert detail.json()["messages"] == []


@pytest.mark.parametrize("transport", ["json", "stream"])
@pytest.mark.parametrize(
    ("provider_error", "expected"),
    [
        (
            "Language provider referenced a source outside the supplied context",
            "Không xác thực được trích dẫn nguồn của câu trả lời. Vui lòng thử lại.",
        ),
        (
            "Language provider returned an invalid source destination",
            "Không xác thực được trích dẫn nguồn của câu trả lời. Vui lòng thử lại.",
        ),
        (
            "Language provider exceeded the source citation limit",
            "Không xác thực được trích dẫn nguồn của câu trả lời. Vui lòng thử lại.",
        ),
        (
            "Bản tóm tắt chưa có trích dẫn cho từng tài liệu trong phạm vi.",
            "Bản tóm tắt chưa có trích dẫn cho từng tài liệu trong phạm vi. Vui lòng thử lại.",
        ),
        (
            "Language generation failed; please try again later",
            "Dịch vụ AI tạm thời không khả dụng. Vui lòng thử lại sau.",
        ),
        (
            "Language provider omitted required source citations token=private-fixture-value",
            "Không hoàn tất được câu trả lời. Vui lòng thử lại.",
        ),
    ],
)
def test_provider_errors_are_allowlisted_in_both_transports_and_rolled_back(
    client, headers, conversation, db, transport, provider_error, expected
) -> None:
    client.app.dependency_overrides[get_llm_provider] = lambda: RejectedAnswerProvider(
        LLMError(provider_error)
    )
    response = client.post(
        f"/api/v1/conversations/{conversation}/messages",
        headers={
            **headers["student"],
            "Accept": "text/event-stream" if transport == "stream" else "application/json",
        },
        json={"content": "Artificial intelligence data?"},
    )
    assert public_error(response, transport) == expected
    assert "private-fixture-value" not in response.text
    assert list(db.scalars(select(Message))) == []
    assert list(db.scalars(select(MessageSource))) == []
