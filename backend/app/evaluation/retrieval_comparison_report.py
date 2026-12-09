"""Self-contained, escaped comparison artifacts generated only from observations."""

from html import escape
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from app.evaluation.retrieval_comparison import ComparisonBundle


def render_comparison_report(bundle: "ComparisonBundle") -> tuple[str, str]:
    """Render neutral metric bars and paired rows, with no remote scripts/assets."""
    summary = bundle.summary
    strategies = summary["strategies"]
    labels = (
        ("hit_at_1", "Hit@1"),
        ("hit_at_3", "Hit@3"),
        ("hit_at_5", "Hit@5"),
        ("mrr", "MRR@top_k"),
    )
    elements = []
    for index, (metric, label) in enumerate(labels):
        y = 65 + index * 75
        elements.append(f'<text x="16" y="{y + 15}">{label}</text>')
        for branch, strategy in enumerate(("vector", "hybrid")):
            value = strategies[strategy][metric]
            if value is None:
                elements.append(
                    f'<text x="130" y="{y + branch * 25 + 12}">{strategy}: chưa có câu được chấm</text>'
                )
            else:
                color = "#64748b" if strategy == "vector" else "#0f766e"
                elements.append(
                    f'<rect x="130" y="{y + branch * 25}" width="{value * 320:.2f}" height="17" fill="{color}"/><text x="{140 + value * 320:.2f}" y="{y + branch * 25 + 13}">{strategy}: {value:.3f}</text>'
                )
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 620 390" role="img" aria-labelledby="title desc"><title id="title">So sánh retrieval trên cùng đầu vào</title><desc id="desc">Giá trị cao hơn tốt hơn; thang điểm 0 đến 1. Không phải đánh giá chất lượng câu trả lời.</desc><rect width="620" height="390" fill="white"/><g fill="#1f2937" font-family="sans-serif" font-size="13"><text x="16" y="25" font-size="16">Vector và Hybrid BM25 + vector</text>'
        + "".join(elements)
        + '<text x="16" y="380">Thang 0–1 · MRR giới hạn ở top_k · Chưa chứng minh ý nghĩa thống kê</text></g></svg>'
    )
    metric_rows = []
    for key, label in (
        *labels,
        ("average_latency_ms", "Độ trễ trung bình (ms)"),
        ("latency_p50_ms", "Độ trễ p50 (ms)"),
        ("latency_p95_ms", "Độ trễ p95 (ms)"),
        ("out_of_scope_candidate_false_positive_rate", "Tỷ lệ trả ứng viên ngoài phạm vi"),
    ):
        values = [
            "Chưa chấm" if strategies[strategy][key] is None else f"{strategies[strategy][key]:.4f}"
            for strategy in ("vector", "hybrid")
        ]
        metric_rows.append(
            f'<tr><th scope="row">{label}</th><td>{values[0]}</td><td>{values[1]}</td></tr>'
        )
    detail_rows = []
    for row in bundle.rows:
        detail_rows.append(
            f'<tr><th scope="row">{escape(row.question_id)}</th><td>{escape(row.question)}</td><td>{escape(row.question_type)}</td><td>{len(row.vector.sources)}</td><td>{len(row.hybrid.sources)}</td><td>{row.hybrid.latency_ms - row.vector.latency_ms:.3f}</td></tr>'
        )
    manifest = bundle.manifest
    html = f"""<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'"><title>So sánh retrieval</title><style>body{{font:15px/1.6 system-ui,sans-serif;color:#172121;background:#fff;max-width:1050px;margin:32px auto;padding:0 20px}}h1{{font-size:24px}}table{{border-collapse:collapse;width:100%;margin:18px 0}}th,td{{text-align:left;border-bottom:1px solid #dbe2e1;padding:10px;vertical-align:top}}th{{font-weight:600}}code{{overflow-wrap:anywhere}}.scroll{{overflow:auto}}svg{{width:100%;max-width:720px}}.notice{{border-left:3px solid #0f766e;padding:12px 16px;background:#f0f7f5}}</style></head><body><h1>So sánh vector và hybrid</h1><p class="notice">Báo cáo mô tả các lần truy xuất đã ghi nhận. Không tự xác nhận nhãn đã được con người duyệt, không suy ra độ đúng câu trả lời hoặc kết luận thống kê.</p><p>Câu hỏi: {summary["total_questions"]} · Chấm Hit/MRR: {summary["scored_questions"]} · Ngoài phạm vi: {summary["out_of_scope_questions"]}</p><p>Model embedding: {escape(manifest.embedding_model)} · top_k: {manifest.configuration.top_k} · Ngưỡng cosine: {manifest.configuration.score_threshold}</p>{svg}<div class="scroll"><table><caption>Chỉ số mô tả từ các lần truy xuất thực tế</caption><thead><tr><th>Chỉ số</th><th>Vector</th><th>Hybrid</th></tr></thead><tbody>{"".join(metric_rows)}</tbody></table></div><p>Độ trễ đo quanh retrieve, không bao gồm lập chỉ mục; không warmup riêng; đổi thứ tự hai nhánh luân phiên theo câu. p95 ít mẫu chưa ổn định. Tỷ lệ ngoài phạm vi chỉ đo việc trả ứng viên sau ngưỡng, không đo khả năng LLM từ chối.</p><h2>Cặp câu hỏi</h2><div class="scroll"><table><thead><tr><th>ID</th><th>Câu hỏi</th><th>Loại</th><th>Ứng viên vector</th><th>Ứng viên hybrid</th><th>Δ độ trễ (ms)</th></tr></thead><tbody>{"".join(detail_rows)}</tbody></table></div><h2>Dấu vân tay đầu vào</h2><p>Dataset SHA256: <code>{manifest.dataset_sha256}</code></p><p>Configuration SHA256: <code>{manifest.configuration_sha256}</code></p><p>Không gửi reference_answer vào truy xuất. Không thay đổi thuật toán mặc định hoặc tự thêm reranker dựa trên bảng này.</p></body></html>"""
    return html, svg
