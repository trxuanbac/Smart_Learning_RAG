"""Supplemental Word/language studies must preserve source meaning and provenance."""

import csv
import hashlib
import json
from pathlib import Path
from zipfile import ZipFile

import pymupdf
import pytest

from app.core.config import Settings
from app.core.exceptions import EvaluationDatasetError
from app.evaluation.dataset_loader import CSV_COLUMNS
from app.evaluation.supplemental_dataset import (
    load_supplemental_dataset,
    prepare_supplemental_protocol,
)


def study(tmp_path: Path, *, word: bool = False) -> tuple[Path, Path, Path]:
    corpus = tmp_path / "corpus"
    corpus.mkdir()
    name = "lesson.docx" if word else "lesson.pdf"
    source = corpus / name
    if word:
        with ZipFile(source, "w") as archive:
            archive.writestr("_rels/.rels", '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>')
            archive.writestr("[Content_Types].xml", '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')
            archive.writestr("word/document.xml", '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Learning materials.</w:t></w:r></w:p><w:p><w:r><w:t>Second paragraph.</w:t></w:r></w:p></w:body></w:document>')
    else:
        with pymupdf.open() as document:
            document.new_page().insert_text((40, 40), "Learning materials.")
            document.save(source)
    dataset = tmp_path / "questions.csv"
    with dataset.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=CSV_COLUMNS)
        writer.writeheader()
        writer.writerow(dict(zip(CSV_COLUMNS, ["q1", "What is this?", "Learning materials.", "doc1", name, "2" if word else "1", "FACTUAL", "Manually check before use."])))
        writer.writerow(dict(zip(CSV_COLUMNS, ["q2", "Ngày mai có mưa không?", "Ngoài phạm vi.", "", "", "", "OUT_OF_SCOPE", ""])))
    protocol = tmp_path / "protocol.json"
    prepare_supplemental_protocol(dataset, corpus, {"doc1": name}, protocol, study_id="word-language-v1", question_language="en", answer_language="vi", settings=Settings(_env_file=None))
    return dataset, protocol, corpus


def rewrite(path: Path, change) -> None:
    value = json.loads(path.read_text())
    change(value)
    path.write_text(json.dumps(value), encoding="utf-8")


@pytest.mark.parametrize("word,kind", [(False, "PAGE"), (True, "SEGMENT")])
def test_preparation_binds_original_bytes_and_declares_locations(tmp_path, word, kind):
    dataset, protocol, corpus = study(tmp_path, word=word)
    loaded = load_supplemental_dataset(dataset, protocol, corpus, settings=Settings(_env_file=None, ocr_enabled=False))
    assert len(loaded.questions) == 2
    assert loaded.protocol.sources[0].location_type == kind
    assert loaded.protocol.dataset_sha256 == hashlib.sha256(dataset.read_bytes()).hexdigest()
    assert loaded.protocol.label_status == "DRAFT"
    assert loaded.protocol.questions[0].answer_language == "vi"
    assert loaded.questions[0].expected_page_number == (2 if word else 1)
    assert dataset.read_text().splitlines()[0] == ",".join(CSV_COLUMNS)


@pytest.mark.parametrize("target", ["dataset", "source"])
def test_changed_inputs_cannot_reuse_a_protocol(tmp_path, target):
    dataset, protocol, corpus = study(tmp_path)
    path = dataset if target == "dataset" else corpus / "lesson.pdf"
    path.write_bytes(path.read_bytes() + b"\n")
    with pytest.raises(EvaluationDatasetError, match="hash"):
        load_supplemental_dataset(dataset, protocol, corpus, settings=Settings(_env_file=None, ocr_enabled=False))


def test_word_cannot_be_declared_as_pdf_pages(tmp_path):
    dataset, protocol, corpus = study(tmp_path, word=True)
    rewrite(protocol, lambda value: value["sources"][0].update(location_type="PAGE"))
    with pytest.raises(EvaluationDatasetError, match="SEGMENT"):
        load_supplemental_dataset(dataset, protocol, corpus, settings=Settings(_env_file=None, ocr_enabled=False))


def test_question_language_metadata_must_match_all_question_ids(tmp_path):
    dataset, protocol, corpus = study(tmp_path)
    rewrite(protocol, lambda value: value["questions"].pop())
    with pytest.raises(EvaluationDatasetError, match="question"):
        load_supplemental_dataset(dataset, protocol, corpus, settings=Settings(_env_file=None, ocr_enabled=False))


def test_source_paths_must_stay_inside_explicit_corpus(tmp_path):
    dataset, protocol, corpus = study(tmp_path)
    rewrite(protocol, lambda value: value["sources"][0].update(file_path="../questions.csv"))
    with pytest.raises(EvaluationDatasetError, match="corpus"):
        load_supplemental_dataset(dataset, protocol, corpus, settings=Settings(_env_file=None, ocr_enabled=False))


def test_preparation_does_not_overwrite_existing_protocol(tmp_path):
    dataset, protocol, corpus = study(tmp_path)
    original = protocol.read_bytes()
    with pytest.raises(EvaluationDatasetError, match="exist"):
        prepare_supplemental_protocol(dataset, corpus, {"doc1": "lesson.pdf"}, protocol, study_id="other", question_language="vi", answer_language="en")
    assert protocol.read_bytes() == original


def test_out_of_range_locator_is_rejected_after_hash_validates(tmp_path):
    dataset, protocol, corpus = study(tmp_path, word=True)
    text = dataset.read_text().replace(",2,FACTUAL,", ",999,FACTUAL,")
    dataset.write_text(text)
    rewrite(protocol, lambda value: value.update(dataset_sha256=hashlib.sha256(dataset.read_bytes()).hexdigest()))
    with pytest.raises(EvaluationDatasetError, match="locator"):
        load_supplemental_dataset(dataset, protocol, corpus, settings=Settings(_env_file=None, ocr_enabled=False))


def test_changed_ocr_dpi_requires_a_new_protocol(tmp_path):
    dataset, protocol, corpus = study(tmp_path)
    with pytest.raises(EvaluationDatasetError, match="OCR configuration"):
        load_supplemental_dataset(dataset, protocol, corpus, settings=Settings(_env_file=None, ocr_dpi=300))
