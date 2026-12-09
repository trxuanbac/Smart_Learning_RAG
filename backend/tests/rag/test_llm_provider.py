"""Provider contract tests use a local HTTP transport, never an external LLM."""

import httpx
import pytest
from openai import OpenAI
from app.core.config import Settings
from app.core.exceptions import ConfigurationError, LLMError
from app.rag.llms.base import LLMProvider
from app.rag.llms.openai_provider import OpenAILLMProvider


def provider(handler: object) -> OpenAILLMProvider:
    settings = Settings(
        _env_file=None, openai_api_key="test-key", llm_model_name="configured-model", llm_max_output_tokens=321
    )
    client = OpenAI(
        api_key="test-key",
        max_retries=0,
        http_client=httpx.Client(transport=httpx.MockTransport(handler)),
    )
    return OpenAILLMProvider(settings, client=client)


def test_abstract_provider() -> None:
    with pytest.raises(TypeError):
        LLMProvider()


def test_generate_uses_configured_model_and_preserves_vietnamese() -> None:
    import json

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        assert body["model"] == "configured-model"
        assert body["max_completion_tokens"] == 321
        assert body["messages"] == [
            {"role": "system", "content": "Chỉ dùng tài liệu."},
            {"role": "user", "content": "Trí tuệ nhân tạo?"},
        ]
        return httpx.Response(
            200,
            json={
                "id": "test",
                "object": "chat.completion",
                "created": 1,
                "model": "configured-model",
                "choices": [
                    {
                        "index": 0,
                        "message": {
                            "role": "assistant",
                            "content": "Trí tuệ nhân tạo.",
                        },
                        "finish_reason": "stop",
                    }
                ],
            },
        )

    assert (
        provider(handler).generate("Chỉ dùng tài liệu.", "Trí tuệ nhân tạo?")
        == "Trí tuệ nhân tạo."
    )


@pytest.mark.parametrize("status", [401, 429, 500])
def test_api_failures_hide_response_and_secrets(status: int) -> None:
    with pytest.raises(LLMError) as error:
        provider(
            lambda _: httpx.Response(
                status, json={"error": {"message": "secret-key-private-context"}}
            )
        ).generate("system", "question")
    assert "secret-key" not in str(error.value)


def test_empty_response_is_rejected() -> None:
    with pytest.raises(LLMError):
        provider(
            lambda _: httpx.Response(
                200,
                json={
                    "id": "x",
                    "object": "chat.completion",
                    "created": 1,
                    "model": "x",
                    "choices": [],
                },
            )
        ).generate("system", "question")


def test_missing_key_fails_clearly() -> None:
    with pytest.raises(ConfigurationError):
        OpenAILLMProvider(Settings(_env_file=None, openai_api_key="")).generate(
            "system", "question"
        )


@pytest.mark.parametrize("system,user", [(" ", "x"), ("x", "")])
def test_blank_prompt_is_rejected(system: str, user: str) -> None:
    with pytest.raises(ValueError):
        provider(lambda _: pytest.fail("HTTP must not run")).generate(system, user)
