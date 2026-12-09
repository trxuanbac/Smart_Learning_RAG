"""Real temporary PDFs exercise research IDs and index exports, never thesis data."""

from pathlib import Path
import csv
from unittest.mock import Mock
import pymupdf
import pytest
from app.evaluation.research_corpus import (
    discover_research_documents,
    index_research_documents,
    validate_index_directory,
)
from app.rag.schemas import IndexingResult


def pdf(path: Path, text: str = "Fixture only") -> None:
    with pymupdf.open() as document:
        document.new_page().insert_text((72, 72), text)
        document.save(path)


def test_ids_survive_content_updates_and_discovery_order(tmp_path: Path) -> None:
    pdf(tmp_path / "B.PDF")
    first = discover_research_documents(tmp_path)
    identifier = next(iter(first))
    pdf(tmp_path / "B.PDF", "Updated fixture")
    pdf(tmp_path / "A.pdf")
    second = discover_research_documents(tmp_path)
    assert second[identifier] == str(tmp_path / "B.PDF")
    assert len(second) == 2
    assert len(set(second)) == 2


def test_app_index_and_nested_paths_are_never_reused(tmp_path: Path) -> None:
    app = tmp_path / "app"
    for target in (app, app / "nested", tmp_path):
        with pytest.raises(ValueError):
            validate_index_directory(target, app)
    validate_index_directory(tmp_path / "research", app)


def test_empty_corpus_does_not_write_an_index_report(tmp_path: Path) -> None:
    output = tmp_path / "document_index.csv"
    with pytest.raises(ValueError, match="WAITING_FOR_DATA"):
        index_research_documents({}, Mock(), output, 500, 100)
    assert not output.exists()


def test_mapping_contains_only_successfully_indexed_real_documents(tmp_path: Path) -> None:
    path = tmp_path / "Fixture.pdf"
    pdf(path)
    documents = discover_research_documents(tmp_path)
    identifier = next(iter(documents))
    indexer = Mock()
    indexer.index_pdf.return_value = IndexingResult(
        document_id=identifier,
        document_name=path.name,
        page_count=1,
        chunk_count=2,
        embedding_dimension=3,
    )
    output = tmp_path / "results/document_index.csv"
    index_research_documents(documents, indexer, output, 300, 50)
    rows = list(csv.DictReader(output.open()))
    assert rows[0]["document_id"] == identifier
    assert rows[0]["document_name"] == "Fixture.pdf"
    assert rows[0]["page_count"] == "1" and rows[0]["chunk_count"] == "2"


def test_mapping_page_count_uses_original_pdf_pages_not_only_text_pages(tmp_path: Path) -> None:
    path = tmp_path / "Pages.pdf"
    with pymupdf.open() as document:
        for _ in range(3):
            document.new_page()
        document.save(path)
    indexer = Mock()
    indexer.index_pdf.return_value = IndexingResult(
        document_id="doc",
        document_name="Pages.pdf",
        page_count=2,
        chunk_count=2,
        embedding_dimension=3,
    )
    rows = index_research_documents({"doc": str(path)}, indexer, tmp_path / "index.csv", 500, 100)
    assert rows[0]["page_count"] == 3
    assert rows[0]["text_page_count"] == 2
