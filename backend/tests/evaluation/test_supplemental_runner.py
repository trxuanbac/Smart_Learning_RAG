"""A supplemental run uses actual retrieval and never leaks the expected source."""

import csv
import json

import pytest

from app.core.exceptions import EvaluationDatasetError
from app.evaluation.supplemental_runner import evaluate_supplemental_retrieval
from app.rag.schemas import RetrievedChunk
from tests.evaluation.test_supplemental_dataset import study
from app.core.config import Settings


class RecordingRetriever:
    def __init__(self):
        self.calls = []

    def retrieve(self, question, top_k=5, document_ids=None):
        self.calls.append((question, document_ids))
        return [RetrievedChunk(chunk_id="c1", document_id="doc1", document_name="lesson.docx", page_number=2, chunk_index=0, text="Learning materials.", score=0.7, rank=1)]


def test_draft_does_not_run_or_publish_research(tmp_path):
    dataset, protocol, corpus = study(tmp_path, word=True)
    retriever = RecordingRetriever()
    with pytest.raises(EvaluationDatasetError, match="review"):
        evaluate_supplemental_retrieval(retriever, dataset, protocol, corpus, tmp_path / "results", settings=Settings(_env_file=None))
    assert retriever.calls == []
    assert not (tmp_path / "results").exists()


def test_reviewed_study_reuses_metrics_with_explicit_word_semantics(tmp_path):
    dataset, protocol, corpus = study(tmp_path, word=True)
    content = json.loads(protocol.read_text())
    content["label_status"] = "REVIEWED"  # Synthetic fixture, not real approval.
    protocol.write_text(json.dumps(content))
    retriever = RecordingRetriever()
    directory = tmp_path / "results"
    summary = evaluate_supplemental_retrieval(retriever, dataset, protocol, corpus, directory, settings=Settings(_env_file=None))
    assert len(retriever.calls) == 2
    assert all(ids == ["doc1"] for _, ids in retriever.calls)
    assert summary.hit_at_1 == 1
    assert summary.scored_questions == 1
    assert "SEGMENT" in summary.source_matching
    snapshot = json.loads((directory / "supplemental_protocol_snapshot.json").read_text())
    assert snapshot["generation_performed"] is False
    assert snapshot["protocol"]["questions"][0]["answer_language"] == "vi"
    with (directory / "retrieval_results.csv").open() as stream:
        rows = list(csv.DictReader(stream))
    assert rows[0]["expected_page_number"] == "2"
    assert rows[1]["hit_at_1"] == ""
    with pytest.raises(EvaluationDatasetError, match="exist"):
        evaluate_supplemental_retrieval(retriever, dataset, protocol, corpus, directory, settings=Settings(_env_file=None))


def test_every_question_searches_the_whole_declared_corpus(tmp_path):
    import hashlib

    dataset, protocol, corpus = study(tmp_path, word=True)
    second = corpus / "other.docx"
    second.write_bytes((corpus / "lesson.docx").read_bytes())
    content = json.loads(protocol.read_text())
    content["label_status"] = "REVIEWED"
    content["sources"].append({
        "document_id": "doc2", "document_name": "other.docx", "file_path": "other.docx",
        "sha256": hashlib.sha256(second.read_bytes()).hexdigest(), "location_type": "SEGMENT",
    })
    protocol.write_text(json.dumps(content))
    retriever = RecordingRetriever()
    evaluate_supplemental_retrieval(retriever, dataset, protocol, corpus, tmp_path / "results", settings=Settings(_env_file=None))
    assert all(ids == ["doc1", "doc2"] for _, ids in retriever.calls)


@pytest.mark.parametrize("changed", ["protocol", "dataset", "source"])
def test_input_changes_during_retrieval_abort_publication(tmp_path, changed):
    dataset, protocol, corpus = study(tmp_path, word=True)
    content = json.loads(protocol.read_text())
    content["label_status"] = "REVIEWED"
    protocol.write_text(json.dumps(content))
    target = {"protocol": protocol, "dataset": dataset, "source": corpus / "lesson.docx"}[changed]

    class MutatingRetriever(RecordingRetriever):
        def retrieve(self, *args, **kwargs):
            result = super().retrieve(*args, **kwargs)
            target.write_bytes(target.read_bytes() + b"\n")
            return result

    with pytest.raises(EvaluationDatasetError, match="changed"):
        evaluate_supplemental_retrieval(MutatingRetriever(), dataset, protocol, corpus, tmp_path / "results", settings=Settings(_env_file=None))
    assert not (tmp_path / "results").exists()
