"""Check character chunking, source metadata and the inspection CLI."""

import os
from pathlib import Path
import subprocess
import sys

import pymupdf
import pytest

from app.rag.chunker import DocumentChunker
from app.rag.schemas import DocumentChunk, DocumentPage

BACKEND_DIR = Path(__file__).resolve().parents[2]


def make_page(
    text: str, document_id: str = "doc-1", page_number: int = 1,
    document_name: str = "giao_trinh_ai.pdf",
) -> DocumentPage:
    """Build a source page with explicit metadata for behavioral assertions."""
    return DocumentPage(
        document_id=document_id, document_name=document_name,
        page_number=page_number, text=text,
    )


def test_short_page_keeps_text_and_metadata() -> None:
    page = make_page("  Định lý 1.2: α ≥ 0.\n", page_number=7)
    chunks = DocumentChunker().chunk_pages([page])
    assert len(chunks) == 1
    chunk = chunks[0]
    assert isinstance(chunk, DocumentChunk)
    assert chunk.text == "  Định lý 1.2: α ≥ 0.\n"
    assert chunk.document_id == "doc-1"
    assert chunk.document_name == "giao_trinh_ai.pdf"
    assert chunk.page_number == 7
    assert chunk.chunk_index == 0


def test_long_page_falls_back_to_length_with_exact_overlap() -> None:
    chunks = DocumentChunker().chunk_pages(
        [make_page("abcdefghijklmnopqrstuvwxyz")], chunk_size=10, chunk_overlap=3,
    )
    assert [chunk.text for chunk in chunks] == [
        "abcdefghij", "hijklmnopq", "opqrstuvwx", "vwxyz",
    ]
    assert [chunk.chunk_index for chunk in chunks] == [0, 1, 2, 3]


def test_paragraph_boundary_takes_priority_over_sentence_boundary() -> None:
    chunks = DocumentChunker().chunk_pages(
        [make_page("Alpha.\n\nBeta. Gamma delta epsilon.")],
        chunk_size=20, chunk_overlap=0,
    )
    assert chunks[0].text == "Alpha.\n\n"
    assert "".join(chunk.text for chunk in chunks) == "Alpha.\n\nBeta. Gamma delta epsilon."


@pytest.mark.parametrize("ending", [".", "!", "?", "…", ".”", '!”'])
def test_sentence_boundary_precedes_length_fallback(ending: str) -> None:
    sentence = f"Chào{ending}"
    text = f"{sentence} Nội dung học thuật dài hơn giới hạn."
    chunks = DocumentChunker().chunk_pages(
        [make_page(text)], chunk_size=16, chunk_overlap=0,
    )
    assert chunks[0].text == sentence
    assert "".join(chunk.text for chunk in chunks) == text


def test_boundaries_preserve_exact_overlap_and_make_progress() -> None:
    text = "A.\n\nB.\n\nĐoạn dài hơn: dữ liệu học tập.\n\nPhần cuối cùng."
    chunks = DocumentChunker().chunk_pages(
        [make_page(text)], chunk_size=20, chunk_overlap=8,
    )
    assert all(chunk.text.strip() and len(chunk.text) <= 20 for chunk in chunks)
    for previous, following in zip(chunks, chunks[1:]):
        assert previous.text[-8:] == following.text[:8]
    reconstructed = chunks[0].text + "".join(chunk.text[8:] for chunk in chunks[1:])
    assert reconstructed == text


@pytest.mark.parametrize("chunk_size", [300, 500, 800, 1000])
@pytest.mark.parametrize("chunk_overlap", [50, 100, 150])
def test_experiment_parameters_need_no_source_changes(
    chunk_size: int, chunk_overlap: int,
) -> None:
    text = "0123456789" * 241
    chunks = DocumentChunker().chunk_pages([make_page(text)], chunk_size, chunk_overlap)
    assert all(chunk.text.strip() and len(chunk.text) <= chunk_size for chunk in chunks)
    for previous, following in zip(chunks, chunks[1:]):
        assert previous.text[-chunk_overlap:] == following.text[:chunk_overlap]
    reconstructed = chunks[0].text + "".join(
        chunk.text[chunk_overlap:] for chunk in chunks[1:]
    )
    assert reconstructed == text
    assert len({chunk.chunk_id for chunk in chunks}) == len(chunks)


def test_indices_continue_per_document_across_interleaved_pages() -> None:
    pages = [
        make_page("abcdefgh", "A", 1, "A.pdf"),
        make_page("123456", "B", 3, "B.pdf"),
        make_page("ijklmn", "A", 5, "A.pdf"),
    ]
    chunks = DocumentChunker().chunk_pages(pages, chunk_size=4, chunk_overlap=0)
    assert [(chunk.document_id, chunk.page_number, chunk.chunk_index) for chunk in chunks] == [
        ("A", 1, 0), ("A", 1, 1), ("B", 3, 0), ("B", 3, 1),
        ("A", 5, 2), ("A", 5, 3),
    ]
    assert [chunk.document_name for chunk in chunks] == ["A.pdf", "A.pdf", "B.pdf", "B.pdf", "A.pdf", "A.pdf"]
    assert [chunk.text for chunk in chunks] == ["abcd", "efgh", "1234", "56", "ijkl", "mn"]


def test_ids_are_repeatable_and_unique_even_for_identical_source_pages() -> None:
    pages = [make_page("Lặp lại."), make_page("Lặp lại."), make_page("Lặp lại.", "doc-2")]
    chunker = DocumentChunker()
    first = chunker.chunk_pages(pages)
    second = chunker.chunk_pages(pages)
    assert len({chunk.chunk_id for chunk in first}) == 3
    assert [chunk.chunk_id for chunk in first] == [chunk.chunk_id for chunk in second]


@pytest.mark.parametrize(("size", "overlap"), [(0, 0), (-1, 0), (10, -1), (10, 10), (10, 11)])
def test_rejects_invalid_parameters_even_without_pages(size: int, overlap: int) -> None:
    with pytest.raises(ValueError, match="chunk_"):
        DocumentChunker().chunk_pages([], chunk_size=size, chunk_overlap=overlap)


def test_empty_input_returns_no_chunks() -> None:
    assert DocumentChunker().chunk_pages([]) == []


@pytest.mark.parametrize(("size", "overlap"), [(1, 0), (2, 1), (5, 4)])
def test_small_windows_and_high_overlap_terminate(size: int, overlap: int) -> None:
    text = "A.\n\nB  C!"
    chunks = DocumentChunker().chunk_pages([make_page(text)], size, overlap)
    assert all(chunk.text.strip() and len(chunk.text) <= size for chunk in chunks)
    assert len(chunks) <= len(text)
    assert {
        character for chunk in chunks for character in chunk.text if not character.isspace()
    } == {"A", ".", "B", "C", "!"}
    assert chunks[-1].text.endswith("!")


def test_no_extra_chunk_when_text_fits_exactly() -> None:
    chunks = DocumentChunker().chunk_pages([make_page("abcdefghij")], 10, 3)
    assert [chunk.text for chunk in chunks] == ["abcdefghij"]


def test_chunking_does_not_modify_source_pages() -> None:
    page = make_page("  Nguyên  bản.\n\nBài học tiếp theo.")
    before = page.model_dump()
    DocumentChunker().chunk_pages([page], 10, 2)
    assert page.model_dump() == before


@pytest.fixture
def sample_pdf(tmp_path: Path) -> Path:
    """Create a PDF with enough chunks and a blank page for CLI statistics."""
    path = tmp_path / "sample.pdf"
    with pymupdf.open() as document:
        document.new_page().insert_text((40, 60), "abcdefghijklmnopqrstuvwxyz")
        document.new_page()
        document.new_page().insert_text((40, 60), "0123456789")
        document.save(path)
    return path


def run_cli(path: Path, *arguments: str) -> subprocess.CompletedProcess[str]:
    environment = os.environ.copy()
    environment.pop("PYTHONPATH", None)
    return subprocess.run(
        [sys.executable, str(BACKEND_DIR / "scripts/inspect_chunks.py"), str(path), *arguments],
        cwd=path.parent, env=environment, capture_output=True, text=True, check=False,
    )


def test_cli_reports_statistics_and_only_first_five_chunks(sample_pdf: Path) -> None:
    result = run_cli(sample_pdf, "--chunk-size", "6", "--chunk-overlap", "2")
    assert result.returncode == 0, result.stderr
    assert "Total pages: 3" in result.stdout
    assert "Total chunks: 8" in result.stdout
    assert "Average chunk length: 6.00" in result.stdout
    assert "Min chunk length: 6" in result.stdout
    assert "Max chunk length: 6" in result.stdout
    assert result.stdout.count("Preview chunk ") == 5
    assert "abcdef" in result.stdout


def test_cli_handles_pdf_without_text(tmp_path: Path) -> None:
    path = tmp_path / "blank.pdf"
    with pymupdf.open() as document:
        document.new_page()
        document.save(path)
    result = run_cli(path)
    assert result.returncode == 0, result.stderr
    assert "Total chunks: 0" in result.stdout
    assert "Average chunk length: 0.00" in result.stdout
    assert "Min chunk length: 0" in result.stdout
    assert "Max chunk length: 0" in result.stdout
    assert "Preview chunk " not in result.stdout


def test_cli_reports_invalid_overlap(sample_pdf: Path) -> None:
    result = run_cli(sample_pdf, "--chunk-size", "5", "--chunk-overlap", "5")
    assert result.returncode == 1
    assert "Error:" in result.stderr
    assert "chunk_overlap" in result.stderr
    assert "Traceback" not in result.stderr


def test_cli_reports_missing_pdf(tmp_path: Path) -> None:
    result = run_cli(tmp_path / "missing.pdf")
    assert result.returncode == 1
    assert "does not exist" in result.stderr
    assert "Traceback" not in result.stderr
