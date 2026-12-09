"""Verify deterministic whitespace cleaning without changing academic content."""

import pytest

from app.rag.text_cleaner import TextCleaner


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("", ""),
        (" \t\r\n\u00a0\u2003 ", ""),
        ("  Trí   tuệ\t nhân tạo.  ", "Trí tuệ nhân tạo."),
        ("  Dòng một.  \n\tDòng hai.\t ", "Dòng một.\nDòng hai."),
        ("A\nB", "A\nB"),
        ("A\n\nB", "A\n\nB"),
        ("A\n\n\n\nB", "A\n\nB"),
        ("A\n \t\n\u00a0\n B", "A\n\nB"),
        ("\n\n A \n\n\n", "A"),
        ("A\r\nB\rC", "A\nB\nC"),
        ("A\r\n\r\n\r\nB", "A\n\nB"),
        ("A\u00a0\u202fB\u2009C\u3000D", "A B C D"),
        ("A\u2028B\u2029C", "A\nB\nC"),
        ("A\vB\fC", "A\nB\nC"),
    ],
)
def test_normalizes_whitespace(text: str, expected: str) -> None:
    assert TextCleaner().clean(text) == expected


@pytest.mark.parametrize(
    "text",
    [
        "Định lý Bayes: P(A|B) = P(B|A) × P(A) / P(B).",
        "CHƯƠNG 2: LLM và RAG; Hình 2.1, Bảng 3 — [12], (2026).",
        "Với α = 0.05, x² ≥ 0; ∑ᵢ xᵢ = 42 và H₂O có pH 7.",
        "Mô hình đạt 95,5% trên 1.000 mẫu! Vì sao? #AI / tài liệu.pdf",
        "Tie\u0302\u0301ng Vie\u0323\u0302t: e\u0301 và ế.",
        "1. Giả thiết\n- Điều kiện A\n- Điều kiện B\n\n2. Chứng minh",
        "Từ ghép: self-attention; ví dụ đường dẫn C:\\data\\sample.pdf.",
    ],
)
def test_preserves_vietnamese_case_numbers_punctuation_and_academic_content(
    text: str,
) -> None:
    assert TextCleaner().clean(text) == text


def test_normalization_only_changes_whitespace_in_academic_text() -> None:
    text = " \tĐỊNH LÝ  1.2:\u00a0P(A|B) = 0.75;\n\n\n  Nguyễn — α ≥ 0!  "
    assert TextCleaner().clean(text) == (
        "ĐỊNH LÝ 1.2: P(A|B) = 0.75;\n\nNguyễn — α ≥ 0!"
    )


@pytest.mark.parametrize(
    "text",
    [
        "",
        " \n\t ",
        "  Tiếng\u00a0 Việt\t có dấu.\r\n\r\n\r\n Năm 2026! ",
        "A\nB\n\nC",
        "e\u0301  =\t 3.14\u2028H₂O",
    ],
)
def test_repeated_cleaning_does_not_change_the_result(text: str) -> None:
    cleaner = TextCleaner()
    cleaned = cleaner.clean(text)
    assert cleaner.clean(cleaned) == cleaned
