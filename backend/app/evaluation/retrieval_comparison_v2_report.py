"""Private immutable comparison exports, separated from historical v1 report files."""

import csv
from html import escape
import json
from pathlib import Path

from app.evaluation.retrieval_comparison_v2_metrics import source_ranking_metrics
from app.evaluation.retrieval_comparison_v2_schemas import (
    ComparisonV2Bundle,
    FrozenComparisonCorpus,
)


def write_comparison_v2_reports(
    directory: Path, bundle: ComparisonV2Bundle, corpus: FrozenComparisonCorpus, dataset: Path
) -> None:
    """Write only staged fresh files; the runner owns publication and completion state."""

    def emit(name: str, value: object) -> None:
        (directory / name).write_text(
            json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False) + "\n",
            encoding="utf-8",
        )

    emit("retrieval_comparison_v2_bundle.json", bundle.model_dump(mode="json"))
    emit("retrieval_comparison_v2_summary.json", bundle.summary)
    emit("corpus_snapshot.json", corpus.model_dump(mode="json"))
    emit(
        "configuration.json",
        {
            "configuration": bundle.manifest.configuration.model_dump(mode="json"),
            "sha256": bundle.manifest.configuration_sha256,
        },
    )
    emit("gold.json", bundle.gold.model_dump(mode="json"))
    (directory / "questions.csv").write_bytes(dataset.read_bytes())
    labels = {q.question_id: q for q in bundle.gold.questions}
    rows = []
    for row in bundle.observations:
        label = labels[row.question_id]
        values = source_ranking_metrics(
            [(s.document_id, s.page_number) for s in row.sources],
            [(s.document_id, s.page_number, s.grade) for s in label.sources],
            top_k=bundle.manifest.configuration.top_k,
            relevance_complete=label.relevance_complete,
            graded=label.graded,
        )
        rows.append(
            {
                "question_id": row.question_id,
                "strategy": row.strategy,
                "repeat_index": row.repeat_index,
                "latency_ms": row.latency_ms,
                **values,
                "sources": json.dumps(
                    [s.model_dump(mode="json") for s in row.sources],
                    ensure_ascii=False,
                    allow_nan=False,
                ),
            }
        )
    with (directory / "retrieval_comparison_v2_results.csv").open(
        "w", encoding="utf-8", newline=""
    ) as stream:
        writer = csv.DictWriter(stream, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)
    headings = (
        "recall_at_k",
        "precision_at_k",
        "mrr",
        "ndcg_at_k",
        "average_precision_at_k",
        "known_source_coverage_at_k",
    )
    table = []
    for method, summary in bundle.summary["strategies"].items():
        values = [summary["metrics"][name] for name in headings]
        cells = "".join(
            f"<td>{metric['value']:.4f} (n={metric['sample_count']})</td>"
            if metric["value"] is not None
            else "<td>Chưa đo (n=0)</td>"
            for metric in values
        )
        latency = summary["latency"]
        table.append(
            f"<tr><th>{escape(method)}</th>{cells}<td>{latency['average_ms']:.3f}</td><td>{latency['p50_ms']:.3f}</td><td>{latency['p95_ms']:.3f}</td></tr>"
        )
    manifest = bundle.manifest
    html = f"""<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><title>Retrieval comparison v2</title><style>body{{font:15px/1.65 system-ui,sans-serif;color:#1f2937;max-width:1280px;margin:32px auto;padding:0 24px}}table{{border-collapse:collapse;width:100%}}th,td{{padding:10px;text-align:left;border-bottom:1px solid #e5e7eb;white-space:nowrap}}.scroll{{overflow:auto}}code{{overflow-wrap:anywhere}}</style></head><body><h1>So sánh retrieval v2</h1><p>{bundle.summary["total_questions"]} câu hỏi; {manifest.configuration.repetitions} lượt/câu; top_k={manifest.configuration.top_k}. Cùng corpus, câu hỏi, nhãn nguồn và cấu hình đã đóng băng.</p><p><strong>IN_MEMORY_EXACT_COSINE:</strong> đây là phép tìm cosine chính xác trong bộ nhớ, không phải độ trễ Chroma thực tế. Vector/Hybrid tính cả embedding câu hỏi; embedding tài liệu và chuẩn bị model không nằm trong thời gian đo.</p><div class="scroll"><table><thead><tr><th>Phương pháp</th>{"".join(f"<th>{escape(name)}</th>" for name in headings)}<th>Mean ms</th><th>P50 ms</th><th>P95 ms</th></tr></thead><tbody>{"".join(table)}</tbody></table></div><p>n là số câu hỏi có nhãn đủ để chấm chỉ số; mỗi câu được lấy trung bình qua các lần lặp. Nhãn một nguồn chính chỉ đủ để tính Hit/MRR và độ phủ nguồn đã biết. Recall/Precision/AP cần nhãn nguồn đầy đủ; nDCG phân cấp cần đủ mức liên quan. Không tự điền nhãn còn thiếu thành 0.</p><p>PDF dùng PAGE gốc; DOC/DOCX dùng SEGMENT văn bản logic, không phải số trang vật lý Word. Một nguồn lặp lại chỉ được tính điểm ở vị trí xuất hiện đầu tiên.</p><p>Ứng viên ngoài phạm vi không đánh giá việc LLM từ chối. Chưa đo chi phí tiền, chất lượng câu trả lời, ý nghĩa thống kê hoặc xác nhận nhãn bởi con người. P95 ít mẫu chưa ổn định.</p><p>Dataset SHA256: <code>{manifest.dataset_sha256}</code><br>Corpus SHA256: <code>{manifest.corpus_sha256}</code><br>Config SHA256: <code>{manifest.configuration_sha256}</code><br>Embedding: {escape(manifest.embedding_model)}; dimension={manifest.embedding_dimension}; model hash={manifest.embedding_model_sha256 or "chưa xác minh"}</p><p>Các tệp snapshot chứa nội dung tài liệu và đáp án chuẩn; lưu trong khu vực nghiên cứu riêng.</p></body></html>"""
    (directory / "retrieval_comparison_v2_report.html").write_text(html, encoding="utf-8")
