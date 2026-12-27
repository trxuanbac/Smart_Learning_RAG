"""Generation evidence quality and stable citations, without changing raw retrieval."""

import pytest

from app.core.exceptions import LLMError
from app.rag.schemas import RetrievedChunk


def chunk(identifier: str, text: str, score: float = 0.7, page: int = 1) -> RetrievedChunk:
    return RetrievedChunk(
        chunk_id=identifier, document_id="doc", document_name="Lecture.pdf",
        page_number=page, chunk_index=page-1, text=text, score=score, rank=1,
    )


def test_substantive_evidence_beats_heading_and_closing_without_changing_scores():
    from app.rag.context_selection import select_qa_context
    heading = chunk("heading", "Phần 3: MỤC ĐÍCH GIẢI PHÁP\nSlide số: 14", 0.8, 14)
    body = chunk("body", "Sau cài đặt máy chủ, cần đặt hostname, IP và cấu hình firewall.", 0.65, 30)
    closing = chunk("closing", "Thank you for your attention!\nSlide số: 44", 0.9, 44)
    result = select_qa_context("Cấu hình máy chủ sau cài đặt gồm những gì?", [closing, heading, body], 1)
    assert [item.chunk_id for item in result] == ["body"]
    assert result[0].score == 0.65
    assert body.rank == 1 and result[0].text == body.text


def test_same_page_overlap_does_not_crowd_out_distinct_evidence():
    from app.rag.context_selection import select_qa_context
    text = "Router lưu cấu hình đang chạy trong RAM và mất dữ liệu này khi tắt nguồn."
    result = select_qa_context("Router lưu cấu hình trong RAM và NVRAM như thế nào?", [
        chunk("ram", text, 0.9, 50),
        chunk("ram-duplicate", text + "\n50", 0.88, 50),
        chunk("nvram", "NVRAM lưu startup-config và giữ cấu hình sau khi tắt nguồn.", 0.85, 51),
    ], 2)
    assert [item.chunk_id for item in result] == ["ram", "nvram"]
    assert [item.rank for item in result] == [1, 2]


@pytest.mark.parametrize("text", ["E = mc²", "NAT: chuyển đổi địa chỉ IP.", "RAM là bộ nhớ khả biến.", "GIỚI THIỆU WAN"])
def test_short_academic_content_is_not_deleted_as_boilerplate(text):
    from app.rag.context_selection import is_boilerplate_text
    assert not is_boilerplate_text(text)


@pytest.mark.parametrize("text", ["Thank you for\nyour attention!\nSlide số: 44", "Cảm ơn!\n73", "\n30\n"])
def test_obvious_closing_or_number_only_text_is_boilerplate(text):
    from app.rag.context_selection import is_boilerplate_text
    assert is_boilerplate_text(text)


def test_explicit_question_about_closing_can_still_use_its_text():
    from app.rag.context_selection import select_qa_context
    result = select_qa_context("Trang cuối có lời cảm ơn gì?", [chunk("end", "Thank you for your attention!")], 1)
    assert [item.chunk_id for item in result] == ["end"]


def test_citation_uses_stable_chunk_id_instead_of_generated_label_or_position():
    from app.rag.context_selection import resolve_answer_sources
    one, two = chunk("low", "Actual low-score source.", 0.4), chunk("high", "Actual high-score source.", 0.8, 2)
    result = resolve_answer_sources("Ý thứ nhất [99](source:low), ý thứ hai [1](source:high).", [one, two], require_citations=True)
    assert [item.chunk_id for item in result] == ["high", "low"]
    assert [item.rank for item in result] == [1, 2]
    assert result[1].text == "Actual low-score source."
    assert result[1].score == 0.4


def test_invented_source_id_is_rejected_without_leaking_model_output():
    from app.rag.context_selection import resolve_answer_sources
    with pytest.raises(LLMError) as error:
        resolve_answer_sources("private-answer [1](source:made-up)", [chunk("real", "Actual source.")])
    assert "private-answer" not in str(error.value)


def test_missing_required_or_excessive_citations_are_rejected():
    from app.rag.context_selection import resolve_answer_sources
    context = [chunk("one", "First real source."), chunk("two", "Second real source.", page=2)]
    with pytest.raises(LLMError):
        resolve_answer_sources("No citation.", context, require_citations=True)
    with pytest.raises(LLMError):
        resolve_answer_sources("[1](source:one) [2](source:two)", context, max_sources=1)


def test_legacy_answer_without_citations_keeps_supplied_context():
    from app.rag.context_selection import resolve_answer_sources
    context = [chunk("one", "Original source.")]
    assert resolve_answer_sources("Legacy plain answer.", context) == context


def test_exact_insufficient_context_answer_does_not_present_unrelated_sources():
    from app.rag.context_selection import resolve_answer_sources
    from app.rag.prompt_builder import INSUFFICIENT_CONTEXT_ANSWER
    context = [chunk("heading", "Phần 3: Mục đích giải pháp", 0.35)]
    assert resolve_answer_sources(INSUFFICIENT_CONTEXT_ANSWER, context) == []


@pytest.mark.parametrize('answer', [
    '[Đúng](source:known) [Bịa](source:foreign "title")',
    '[Đúng](source:known) [Bịa][bad]\n\n[bad]: source:foreign',
    '[Đúng](source:known) <source:foreign>',
])
def test_unknown_markdown_destinations_are_rejected_for_all_rendered_link_forms(answer):
    from app.rag.context_selection import resolve_answer_sources
    with pytest.raises(LLMError, match='outside'):
        resolve_answer_sources(answer, [chunk('known', 'Real source.')])


@pytest.mark.parametrize('answer', [
    '[Nguồn](SOURCE:known)',
    '[Nguồn](source:%6Bnown)',
    '[Nguồn](source:known "title")',
    '[Nguồn][ref]\n\n[ref]: source:known',
    '<source:known>',
])
def test_supported_markdown_destinations_resolve_to_the_same_actual_source(answer):
    from app.rag.context_selection import resolve_answer_sources
    assert [source.chunk_id for source in resolve_answer_sources(
        answer, [chunk('known', 'Real source.')], require_citations=True
    )] == ['known']


@pytest.mark.parametrize('answer', [
    '![Ảnh](source:known)',
    '`[Nguồn](source:known)`',
    '```text\n[Nguồn](source:known)\n```',
])
def test_images_and_code_are_not_counted_as_required_source_citations(answer):
    from app.rag.context_selection import resolve_answer_sources
    with pytest.raises(LLMError, match='omitted'):
        resolve_answer_sources(answer, [chunk('known', 'Real source.')], require_citations=True)


def test_bigram_and_technical_token_overlap_promotes_exact_definition_page():
    from app.rag.context_selection import select_qa_context
    intro = chunk(
        "intro-page",
        "Giới thiệu chung về dịch vụ web và kiến trúc máy khách truy cập qua mạng.",
        0.74,
        33,
    )
    specific = chunk(
        "specific-page",
        "Ba phần mềm Web Server phổ biến là Apache, Nginx, IIS xử lý HTTP/2 request.",
        0.71,
        34,
    )
    result = select_qa_context(
        "Phần mềm Web Server Apache Nginx xử lý HTTP/2 request như thế nào?",
        [intro, specific],
        1,
    )
    assert [item.chunk_id for item in result] == ["specific-page"]
    assert result[0].score == 0.71



def test_duplicate_across_pages_keeps_first_and_fills_with_distinct_same_page():
    from app.rag.context_selection import select_qa_context

    candidates = [
        chunk("first", "Router chuyển tiếp gói tin.", page=1),
        chunk("more", "Bộ nhớ RAM chứa cấu hình đang chạy.", page=1),
        chunk("copy", "Router chuyển tiếp gói tin.", page=2),
        chunk("third", "NVRAM giữ cấu hình khởi động.", page=3),
    ]
    result = select_qa_context("Router", candidates, 3, preserve_candidate_order=True)
    assert [item.chunk_id for item in result] == ["first", "third", "more"]
    assert [item.rank for item in result] == [1, 2, 3]


def test_multi_document_context_represents_competitive_secondary_documents():
    from app.rag.context_selection import select_qa_context

    candidates = [
        RetrievedChunk(
            chunk_id=f"docA-{p}",
            document_id="doc-a",
            document_name="Chapter1.pdf",
            page_number=p,
            chunk_index=p - 1,
            text=f"Chương 1 trình bày giao thức định tuyến OSPF tại vùng {p}.",
            score=0.82 - p * 0.01,
            rank=p,
        )
        for p in range(1, 5)
    ] + [
        RetrievedChunk(
            chunk_id="docB-1",
            document_id="doc-b",
            document_name="Chapter2.pdf",
            page_number=1,
            chunk_index=0,
            text="Chương 2 trình bày cấu hình thực hành định tuyến OSPF trên Router.",
            score=0.75,
            rank=5,
        )
    ]
    result = select_qa_context("Cấu hình giao thức định tuyến OSPF", candidates, 3)
    picked_docs = {item.document_id for item in result}
    assert "doc-a" in picked_docs
    assert "doc-b" in picked_docs
