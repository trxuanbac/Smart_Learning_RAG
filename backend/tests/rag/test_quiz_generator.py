"""Grounded quiz generation and dev-only demo login unit tests."""

import json
import pytest
from pydantic import SecretStr

from app.core.config import Settings
from app.core.enums import UserRole
from app.core.exceptions import LLMError
from app.rag.llms.base import LLMProvider
from app.rag.quiz_generator import generate_grounded_quiz
from app.rag.schemas import RetrievedChunk
from app.services.demo_auth_service import demo_login_enabled, get_demo_auth_config


class FakeQuizProvider(LLMProvider):
    def __init__(self, responses: list[str]) -> None:
        self.responses = responses
        self.calls = 0

    def generate(self, system_prompt: str, user_prompt: str) -> str:
        reply = self.responses[self.calls]
        self.calls += 1
        return reply


def _chunk(chunk_id: str = "dhcp-p18", page: int = 18) -> RetrievedChunk:
    return RetrievedChunk(
        chunk_id=chunk_id,
        document_id="doc-net",
        document_name="Mang_may_chu.pdf",
        page_number=page,
        chunk_index=3,
        text="Tiến trình DHCP cấp phát IP động qua 4 bản tin Discover, Offer, Request, Acknowledge.",
        score=0.89,
        rank=1,
    )


def test_grounded_quiz_verifies_real_chunk_id_and_strips_option_prefixes() -> None:
    payload = {
        "items": [
            {
                "question": "Tiến trình cấp phát IP của DHCP gồm mấy bản tin?",
                "options": [
                    "A. 2 bản tin",
                    "B. 3 bản tin",
                    "C. 4 bản tin (DORA)",
                    "D. 5 bản tin",
                ],
                "correct_index": 2,
                "explanation": "Giáo trình nêu rõ 4 bước Discover, Offer, Request, Acknowledge.",
                "chunk_id": "dhcp-p18",
            }
        ]
    }
    provider = FakeQuizProvider([f"```json\n{json.dumps(payload, ensure_ascii=False)}\n```"])
    items = generate_grounded_quiz(provider, [_chunk()], question_count=3)
    assert len(items) == 1
    assert items[0].options[2] == "4 bản tin (DORA)"
    assert items[0].correct_index == 2
    assert items[0].source.chunk_id == "dhcp-p18"
    assert items[0].source.page_number == 18


def test_grounded_quiz_repairs_once_and_rejects_invented_chunk_ids() -> None:
    bad = json.dumps(
        {
            "items": [
                {
                    "question": "Câu hỏi?",
                    "options": ["Một", "Hai", "Ba", "Bốn"],
                    "correct_index": 0,
                    "explanation": "Giải thích.",
                    "chunk_id": "invented-id",
                }
            ]
        }
    )
    good = json.dumps(
        {
            "items": [
                {
                    "question": "Câu hỏi chuẩn?",
                    "options": ["Một", "Hai", "Ba", "Bốn"],
                    "correct_index": 1,
                    "explanation": "Giải thích từ nguồn thật.",
                    "chunk_id": "dhcp-p18",
                }
            ]
        }
    )
    repaired = generate_grounded_quiz(FakeQuizProvider([bad, good]), [_chunk()], question_count=3)
    assert repaired[0].source.chunk_id == "dhcp-p18"

    with pytest.raises(LLMError):
        generate_grounded_quiz(FakeQuizProvider([bad, bad]), [_chunk()], question_count=3)


def test_demo_login_is_strictly_disabled_in_test_and_production() -> None:
    test_cfg = Settings(
        _env_file=None,
        app_env="test",
        dev_seed_password=SecretStr("valid-seed-password-123"),
    )
    assert not demo_login_enabled(test_cfg)
    assert get_demo_auth_config(test_cfg).enabled is False

    dev_empty = Settings(_env_file=None, app_env="development")
    assert not demo_login_enabled(dev_empty)

    dev_ready = Settings(
        _env_file=None,
        app_env="development",
        dev_seed_password=SecretStr("valid-seed-password-123"),
    )
    assert demo_login_enabled(dev_ready)
    config = get_demo_auth_config(dev_ready)
    assert config.enabled is True
    assert [a.role for a in config.accounts] == [
        UserRole.STUDENT,
        UserRole.LECTURER,
        UserRole.ADMIN,
    ]


def test_grounded_quiz_drops_only_the_items_it_cannot_ground() -> None:
    def entry(question: str, chunk_id: str) -> dict:
        return {
            "question": question,
            "options": ["Một", "Hai", "Ba", "Bốn"],
            "correct_index": 1,
            "explanation": "Theo giáo trình.",
            "chunk_id": chunk_id,
        }

    reply = json.dumps(
        {"items": [entry("Câu một?", "dhcp-p18"), entry("Câu bịa?", "invented-id"), entry("Câu hai?", "dhcp-p18")]}
    )
    provider = FakeQuizProvider([reply])
    items = generate_grounded_quiz(provider, [_chunk()], question_count=5)
    assert [item.question for item in items] == ["Câu một?", "Câu hai?"]
    assert provider.calls == 1


def test_avoid_questions_reach_the_model() -> None:
    class Recording(FakeQuizProvider):
        def generate(self, system_prompt: str, user_prompt: str) -> str:
            self.prompts = (system_prompt, json.loads(user_prompt))
            return super().generate(system_prompt, user_prompt)

    reply = json.dumps(
        {
            "items": [
                {
                    "question": "Câu mới?",
                    "options": ["Một", "Hai", "Ba", "Bốn"],
                    "correct_index": 0,
                    "explanation": "Theo giáo trình.",
                    "chunk_id": "dhcp-p18",
                }
            ]
        }
    )
    provider = Recording([reply])
    generate_grounded_quiz(provider, [_chunk()], question_count=3, avoid_questions=["Câu   cũ?", " "])
    system, payload = provider.prompts
    assert payload["AVOID_QUESTIONS"] == ["Câu cũ?"]
    assert "AVOID_QUESTIONS" in system
