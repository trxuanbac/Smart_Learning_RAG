"""Deterministic topic clarification from bounded previous user questions only."""

from collections.abc import Sequence
import re
import unicodedata


_POLITE = r"(?:(?:hay|ban|vui long|lam on|ban co the|giup toi|cho toi|please|can you|could you) )*"
_SUMMARY_COMMAND = re.compile(_POLITE + r"(?:tom tat|summari[sz]e)\b")
_ACCENTED_VIETNAMESE_PRONOUN = re.compile(r"\bnó\b")
_UNACCENTED_NO = re.compile(r"\bno\b")
_UNACCENTED_VIETNAMESE_PRONOUN = re.compile(
    r"\b(?:(?:cua|ve|voi|cho|boi) no|"
    r"no (?:hoat dong|su dung|dung|duoc|khac|giong|gom)|"
    r"no la (?:gi|nhu the nao)|"
    r"no co (?:the|gi|uu diem|nhuoc diem|ung dung|tac dung|vai tro|hoat dong))\b"
)
_VIETNAMESE_REFERENCE = re.compile(
    r"\b(?:chung no|chung do|cai (?:do|nay)|dieu (?:do|nay)|"
    r"(?:khai niem|phuong phap|mo hinh) (?:do|nay)|"
    r"noi dung tren|phan tren|o tren|nhu tren|so voi tren|vua neu)\b"
)
_VIETNAMESE_ELLIPSIS = re.compile(
    _POLITE + r"(?:(?:giai thich|noi|phan tich)(?: ro| chi tiet| cu the)?(?: hon| them)?|"
    r"(?:chi tiet|cu the) hon(?: duoc khong)?|"
    r"(?:tai sao|vi sao)(?: lai)? (?:vay|the)|"
    r"cho (?:them )?vi du(?: khac| cu the| minh hoa)?|tiep tuc|"
    r"(?:con|vay|the con)(?: cac)? "
    r"(?:uu diem|nhuoc diem|ung dung|han che|loi ich|vi du|cach hoat dong|cach cau hinh|nguyen ly hoat dong)"
    r"(?: (?:thi sao|la gi|nhu the nao))?)"
)
_ENGLISH_REFERENCE = re.compile(
    r"^(?:(?:how|why|when|where) (?:does|do|did|can|could|would|will|is|are) (?:it|they)\b|"
    r"what (?:is|are|were) (?:its|their)\b|what (?:about|of) (?:it|that|this|them)\b|"
    r"(?:can|could|would|will|does|do|did|is|are) (?:it|they)\b)|"
    r"\b(?:explain|compare|describe|clarify|expand on|elaborate on|tell me more about) "
    r"(?:it|them|(?:that|this)(?= (?:further|more|in|with|to|again)\b|$))\b|"
    r"\b(?:the above|above example|previous (?:answer|topic|example|question))\b"
)
_ENGLISH_ELLIPSIS = re.compile(
    _POLITE + r"(?:explain (?:more|further|in more detail)|tell me more|say more|"
    r"continue|(?:what|how) about (?:the )?"
    r"(?:advantages|disadvantages|benefits|limitations|applications|examples)|"
    r"(?:give|show)(?: me)? (?:another|more|an) examples?)"
)
_HISTORY_LABEL = "Previous user questions (topic only; not evidence):"
_QUESTION_LABEL = "\nCurrent question: "


def is_followup_question(question: str) -> bool:
    """Conservatively recognize references and elliptical requests, without a model."""
    raw = unicodedata.normalize("NFC", question.casefold())
    normalized = "".join(
        character
        for character in unicodedata.normalize("NFD", raw.replace("đ", "d"))
        if not unicodedata.combining(character)
    )
    normalized = " ".join(re.sub(r"[^\w\s]", " ", normalized).split())
    if _SUMMARY_COMMAND.match(normalized):
        return False
    return bool(
        # Accent removal otherwise conflates the pronoun "nó" with English "no".
        _ACCENTED_VIETNAMESE_PRONOUN.search(raw)
        or (_UNACCENTED_NO.search(raw) and _UNACCENTED_VIETNAMESE_PRONOUN.search(normalized))
        or _VIETNAMESE_REFERENCE.search(normalized)
        or _VIETNAMESE_ELLIPSIS.fullmatch(normalized)
        or _ENGLISH_REFERENCE.search(normalized)
        or _ENGLISH_ELLIPSIS.fullmatch(normalized)
    )


def resolve_followup_question(
    question: str,
    previous_questions: Sequence[str],
    *,
    max_history_questions: int = 3,
    max_history_characters: int = 2000,
    max_question_characters: int = 10000,
) -> str:
    """Clarify a follow-up; history must be authorized USER text, newest first.

    History supplies search topics, never documentary facts. The current question
    is retained in full. If it already exceeds the RAG limit, leave validation to
    RAG rather than silently truncating the user's request.
    """
    if not is_followup_question(question) or max_history_questions <= 0:
        return question
    available = max_question_characters - len(question) - len(_HISTORY_LABEL) - len(_QUESTION_LABEL)
    history_budget = min(max_history_characters, available)
    if history_budget <= 3:
        return question
    selected: list[str] = []
    used_characters = 0
    for previous in previous_questions[:max_history_questions]:
        # Keep one question per line; user content remains untrusted prompt data.
        previous = " ".join(previous.split())
        separator_size = 3  # newline + bullet + space
        remaining = min(
            max_history_characters - used_characters,
            available - sum(len(item) + separator_size for item in selected) - separator_size,
        )
        if remaining <= 0:
            break
        text = previous[:remaining]
        if text:
            selected.append(text)
            used_characters += len(text)
    if not selected:
        return question
    return (
        _HISTORY_LABEL
        + "".join("\n- " + item for item in reversed(selected))
        + _QUESTION_LABEL
        + question
    )
