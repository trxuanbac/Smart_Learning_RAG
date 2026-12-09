"""Create traceable blank human-review packets without judging answers."""

import csv
from datetime import datetime, timezone
import hashlib
from html import escape
import json
from pathlib import Path
import re
from tempfile import TemporaryDirectory
from typing import Any

from app.evaluation.dataset_loader import load_evaluation_dataset
from app.evaluation.schemas import EvaluationQuestion

REVIEW_COLUMNS = (
    "question_id",
    "dataset_sha256",
    "question_type",
    "question",
    "reference_answer",
    "expected_document_id",
    "expected_document_name",
    "expected_page_number",
    "review_status",
    "reviewer_name",
    "reviewed_at",
    "review_notes",
)
STYLES = """
@page { size:A4; margin:18mm 18mm 18mm 22mm; }
body { font:11pt/1.4 Arial,sans-serif;color:#163038;max-width:170mm;margin:20px auto; }
h1 {font-size:23pt;line-height:1.15;} h2 {font-size:17pt;margin:.5em 0;}
h3 {font-size:10pt;text-transform:uppercase;letter-spacing:.04em;color:#087b77;margin:1em 0 .35em;}
p {margin:.4em 0;} .eyebrow {font-size:10pt;letter-spacing:.08em;color:#087b77;}
.meta {font-size:9pt;color:#49616a;overflow-wrap:anywhere;}
.notice {border-left:3px solid #b7791f;background:#fff9eb;padding:10px 12px;}
.question-page {break-before:page;padding-top:6mm;}
.question-text {font-size:13pt;line-height:1.45;font-weight:600;}
.evidence {white-space:pre-wrap;background:#f2f7f6;border:1px solid #cbdedb;padding:10px;font-size:10pt;}
.source {border-top:1px solid #cbdedb;border-bottom:1px solid #cbdedb;padding:7px 0;}
.review-fields {border-top:2px solid #087b77;margin-top:16px;padding-top:10px;}
.line {height:22px;border-bottom:1px solid #c4ced0;}
.checks {line-height:2.2;} ol {padding-left:20px;} li {margin:5px 0;}
@media print {body {max-width:none;margin:0;} .question-page {padding-top:0;}}
"""


def _sha(content: bytes) -> str:
    return hashlib.sha256(content).hexdigest()


def _text(value: object) -> str:
    return escape(str(value), quote=True)


def _spreadsheet_text(value: object) -> str:
    """Prevent formulas in a review copy without changing the official CSV."""
    text = "" if value is None else str(value)
    unsafe = text.lstrip().startswith(("=", "+", "-", "@")) or text.startswith(("\t", "\r"))
    return "'" + text if unsafe else text


def _corpus(review: object) -> dict[str, dict[str, Any]]:
    """Validate recorded PDF identity; this tool does not open original PDFs."""
    if not isinstance(review, dict):
        raise ValueError("Source-review JSON must be an object")
    documents = review.get("documents")
    if not isinstance(documents, list) or not documents:
        raise ValueError("Source-review corpus records are required")
    result: dict[str, dict[str, Any]] = {}
    for item in documents:
        if not isinstance(item, dict):
            raise ValueError("Every corpus record must be an object")
        identifier = item.get("document_id")
        if not isinstance(identifier, str) or not identifier.strip() or identifier in result:
            raise ValueError("Corpus document IDs must be nonempty and unique")
        if not isinstance(item.get("document_name"), str) or not item["document_name"].strip():
            raise ValueError("Corpus document name is required")
        if not isinstance(item.get("sha256"), str) or not re.fullmatch(
            r"[0-9a-f]{64}", item["sha256"]
        ):
            raise ValueError("Corpus requires a recorded SHA-256 for every PDF")
        result[identifier] = item
    return result


def _validate_evidence(
    questions: list[EvaluationQuestion],
    review: dict[str, Any],
    digest: str,
    documents: dict[str, dict[str, Any]],
) -> dict[str, dict[str, Any]]:
    """Refuse mixed snapshots instead of attaching evidence to wrong labels."""
    records = review.get("questions", [])
    if review.get("dataset_sha256") != digest or review.get("question_count") != len(questions):
        raise ValueError("Review evidence does not match the dataset hash/count")
    if (
        not questions
        or not isinstance(records, list)
        or not all(isinstance(row, dict) for row in records)
    ):
        raise ValueError("A nonempty dataset and source-review records are required")
    if not all(isinstance(row.get("question_id"), str) for row in records):
        raise ValueError("Source-review question IDs must be strings")
    evidence = {row.get("question_id"): row for row in records}
    if len(evidence) != len(records) or set(evidence) != {q.question_id for q in questions}:
        raise ValueError("Source-review IDs are duplicated, missing or unrelated")
    for question in questions:
        item = evidence[question.question_id]
        points = item.get("answer_review_points", [])
        if not isinstance(points, list) or not all(isinstance(point, str) for point in points):
            raise ValueError("Answer review points must be a list of strings")
        for key in ("question", "reference_answer", "question_type"):
            if item.get(key) != getattr(question, key):
                raise ValueError(f"Source-review {key} differs for {question.question_id}")
        source = item.get("gold_source")
        if question.question_type != "OUT_OF_SCOPE":
            if not isinstance(source, dict):
                raise ValueError(f"Missing source evidence for {question.question_id}")
            document = documents.get(question.expected_document_id)
            if document is None or document["document_name"] != question.expected_document_name:
                raise ValueError(f"Source-review corpus differs for {question.question_id}")
            for key, expected in (
                ("document_id", question.expected_document_id),
                ("document_name", question.expected_document_name),
                ("page_number", question.expected_page_number),
            ):
                if source.get(key) != expected:
                    raise ValueError(f"Source-review {key} differs for {question.question_id}")
            if (
                not isinstance(source.get("evidence_excerpt"), str)
                or not source["evidence_excerpt"].strip()
            ):
                raise ValueError(f"Empty source excerpt for {question.question_id}")
        elif source is not None:
            raise ValueError("OUT_OF_SCOPE evidence must not pretend a gold page exists")
    return evidence


def _question_html(
    question: EvaluationQuestion, evidence: dict[str, Any], position: int, total: int
) -> str:
    source = evidence.get("gold_source")
    if source:
        source_html = (
            f'<div class="source"><strong>{_text(source["document_name"])}</strong>'
            f"<p>Trang PDF {source['page_number']}</p>"
            f'<p class="meta">document_id: {_text(source["document_id"])}</p></div>'
            "<h3>Trích xuất nguồn để đối chiếu — vẫn cần mở PDF</h3>"
            f'<div class="evidence">{_text(source["evidence_excerpt"])}</div>'
        )
    else:
        source_html = (
            '<div class="source"><strong>Không có trang nguồn chuẩn</strong>'
            "<p>Câu ngoài phạm vi: đọc cả hai PDF để kiểm tra nội dung được yêu cầu "
            "có thực sự vắng mặt hay không.</p></div>"
        )
    points = "".join(
        f"<li>{_text(point)}</li>" for point in evidence.get("answer_review_points", [])
    )
    return (
        f'<section class="question-page" id="question-{_text(question.question_id)}">'
        f'<p class="eyebrow">PHIẾU {position:02d}/{total} · {_text(question.question_type)}</p>'
        f'<h2>{_text(question.question_id)}</h2><p class="question-text">{_text(question.question)}</p>'
        f"<h3>Đáp án tham chiếu hiện tại</h3><p>{_text(question.reference_answer)}</p>"
        f"{source_html}<h3>Điểm cần kiểm tra</h3><ul>{points}</ul>"
        f'<p class="meta">Nhận xét trợ lý, chưa phải phê duyệt: {_text(evidence.get("reason", ""))}</p>'
        '<div class="review-fields"><strong>Người duyệt tự điền</strong>'
        '<p class="checks">□ Chấp nhận &nbsp;&nbsp; □ Cần sửa &nbsp;&nbsp; □ Loại / chưa đủ bằng chứng</p>'
        "<p>Người duyệt: ..................................... Ngày: ........................</p>"
        '<p>Nhận xét / nội dung cần sửa:</p><div class="line"></div><div class="line"></div>'
        '<div class="line"></div><div class="line"></div></div></section>'
    )


def build_question_review_workbook(
    dataset_path: Path,
    source_review_path: Path,
    output_dir: Path,
    *,
    expected_document_sha256: dict[str, str] | None = None,
) -> dict[str, Any]:
    """Publish HTML/blank review CSV atomically; never change source labels."""
    dataset_bytes = Path(dataset_path).read_bytes()
    review_bytes = Path(source_review_path).read_bytes()
    digest = _sha(dataset_bytes)
    questions = load_evaluation_dataset(dataset_path)
    review = json.loads(review_bytes)
    documents = _corpus(review)
    document_hashes = {identifier: item["sha256"] for identifier, item in documents.items()}
    if expected_document_sha256 is not None and document_hashes != expected_document_sha256:
        raise ValueError("Recorded PDF hashes do not match the supplied study protocol")
    evidence = _validate_evidence(questions, review, digest, documents)
    output = Path(output_dir)
    if output.is_symlink() or output.exists() and (not output.is_dir() or any(output.iterdir())):
        raise ValueError("Use a fresh/empty directory; existing human review must be preserved")
    intro = (
        '<!doctype html><html lang="vi"><head><meta charset="utf-8">'
        f"<title>Phiếu duyệt câu hỏi — smart-learning-rag</title><style>{STYLES}</style></head><body>"
        '<p class="eyebrow">SMART LEARNING RAG · DUYỆT NHÃN ĐỘC LẬP</p>'
        "<h1>Phiếu đối chiếu câu hỏi và nguồn</h1>"
        f"<p>{len(questions)} câu hỏi · bản sao phục vụ duyệt, không thay bộ dữ liệu đã đóng băng.</p>"
        '<p class="notice">Chưa có phê duyệt độc lập được ghi nhận. Mọi ô đánh dấu, tên người duyệt, '
        "ngày và nhận xét đều để trống. Phiếu này không phải kết quả chấm chatbot.</p>"
        "<h3>Quy trình duyệt</h3><ol><li>Mở đúng PDF và đúng số trang PDF ghi trên từng phiếu.</li>"
        "<li>Đọc câu hỏi, đáp án, trích xuất; kiểm tra tính rõ nghĩa và mức nguồn hỗ trợ.</li>"
        "<li>Với câu ngoài phạm vi, đọc cả corpus; không coi thiếu từ khóa là đủ chứng minh.</li>"
        "<li>Tự ghi quyết định, người duyệt và ngày; giữ lại ý kiến bất đồng.</li>"
        "<li>Nếu sửa nhãn, tạo revision mới và giữ nguyên bản đã dùng đo; không đổi hash để hợp thức hóa kết quả cũ.</li></ol>"
        "<p>CSV question_review.csv là bảng ghi nhận riêng. Các cột người duyệt chưa điền. "
        "Chuỗi có thể bị Excel hiểu là công thức được thêm dấu nháy bảo vệ trong bản sao này.</p>"
        f'<h3>SHA-256 bộ câu hỏi</h3><p class="meta">{digest}</p>'
        f'<h3>SHA-256 hồ sơ trợ lý đối chiếu nguồn</h3><p class="meta">{_sha(review_bytes)}</p>'
        "<p>Đây là nhãn chuẩn bị cho nghiên cứu, không phải bằng chứng chất lượng câu trả lời sinh. "
        "Không có lời gọi LLM trong công cụ này.</p>"
    )
    intro += (
        "<h3>Định danh PDF đã ghi trong hồ sơ nguồn</h3>"
        + "".join(
            f'<p class="meta"><strong>{_text(item["document_name"])}</strong><br>'
            f"{_text(identifier)}<br>SHA-256: {item['sha256']}</p>"
            for identifier, item in documents.items()
        )
        + (
            '<p class="meta">Hash PDF lấy từ hồ sơ nguồn; công cụ tạo phiếu không đọc lại PDF. '
            "Đối chiếu với giao thức nếu được cung cấp, rồi mở đúng tệp khi duyệt.</p>"
        )
    )
    html = (
        intro
        + "".join(
            _question_html(q, evidence[q.question_id], i, len(questions))
            for i, q in enumerate(questions, start=1)
        )
        + "</body></html>"
    )
    output.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=output.parent, prefix=".review-packet-") as temporary:
        staged = Path(temporary) / "packet"
        staged.mkdir()
        (staged / "question_review.html").write_text(html, encoding="utf-8")
        with (staged / "question_review.csv").open("w", encoding="utf-8-sig", newline="") as stream:
            writer = csv.DictWriter(stream, fieldnames=REVIEW_COLUMNS)
            writer.writeheader()
            for question in questions:
                row = {key: "" for key in REVIEW_COLUMNS}
                row.update(
                    {
                        key: _spreadsheet_text(value)
                        for key, value in question.model_dump().items()
                        if key in row
                    }
                )
                row["dataset_sha256"] = digest
                writer.writerow(row)
        manifest = {
            "created_at_utc": datetime.now(timezone.utc).isoformat(),
            "question_count": len(questions),
            "dataset_sha256": digest,
            "source_review_sha256": _sha(review_bytes),
            "document_sha256": document_hashes,
            "corpus_hash_origin": "Recorded source-review metadata; not a fresh PDF content verification",
            "protocol_corpus_match": expected_document_sha256 is not None,
            "independent_human_review": "NOT_RECORDED",
            "review_columns": list(REVIEW_COLUMNS),
            "artifact_sha256": {p.name: _sha(p.read_bytes()) for p in staged.iterdir()},
            "policy": "No human review, signatures, scores or study inputs are generated/modified.",
        }
        (staged / "review_manifest.json").write_text(
            json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        if (
            Path(dataset_path).read_bytes() != dataset_bytes
            or Path(source_review_path).read_bytes() != review_bytes
        ):
            raise ValueError("Review inputs changed while building")
        if output.exists():
            output.rmdir()
        staged.rename(output)
    return manifest
