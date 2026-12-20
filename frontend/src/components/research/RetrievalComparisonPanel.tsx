import { useEffect, useId, useRef, useState } from "react";
import {
  retrievalComparisonApi,
  type ComparisonStrategySummary,
  type InspectedComparison,
} from "../../api/retrievalComparisonApi";
import { Button } from "../ui/Button";
import { ErrorNotice, Loading } from "../ui/Feedback";

function number(value: number | null, percent = false) {
  if (value === null) return "Chưa đo";
  return percent
    ? `${(value * 100).toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`
    : value.toLocaleString("vi-VN", { maximumFractionDigits: 3 });
}
const metrics: {
  key: keyof ComparisonStrategySummary;
  label: string;
  percent?: boolean;
  delta?: keyof InspectedComparison["summary"]["paired_differences"];
}[] = [
  { key: "hit_at_1", label: "Hit@1", percent: true, delta: "hit_at_1" },
  { key: "hit_at_3", label: "Hit@3", percent: true, delta: "hit_at_3" },
  { key: "hit_at_5", label: "Hit@5", percent: true, delta: "hit_at_5" },
  { key: "mrr", label: "MRR@top_k", delta: "mrr" },
  {
    key: "average_latency_ms",
    label: "Độ trễ trung bình (ms)",
    delta: "average_latency_ms",
  },
  { key: "latency_p50_ms", label: "Độ trễ p50 (ms)" },
  { key: "latency_p95_ms", label: "Độ trễ p95 (ms)" },
  {
    key: "out_of_scope_candidate_false_positive_rate",
    label: "Tỷ lệ trả ứng viên ngoài phạm vi",
    percent: true,
  },
];

function ComparisonResults({ report }: { report: InspectedComparison }) {
  const { manifest, summary } = report;
  return (
    <div className="space-y-4">
      <p role="status" className="text-sm border-l-2 border-amber-600 pl-3">
        Báo cáo nhập ngoài, chưa xác minh nguồn chạy. Máy chủ đã tính lại chỉ số
        từ các quan sát trong file; chưa đối chiếu PDF, dataset gốc hoặc xác
        nhận người duyệt nhãn.
      </p>
      <p className="muted text-sm">
        {summary.total_questions} câu · {summary.scored_questions} câu chấm
        Hit/MRR · {summary.out_of_scope_questions} câu ngoài phạm vi. Model
        embedding: {manifest.embedding_model}. top_k:{" "}
        {manifest.configuration.top_k}; chunk:{" "}
        {manifest.configuration.chunk_size}/
        {manifest.configuration.chunk_overlap}; ngưỡng cosine:{" "}
        {manifest.configuration.score_threshold ?? "không lọc"}.
      </p>
      <div
        className="table-scroll"
        role="region"
        tabIndex={0}
        aria-label="Bảng so sánh các chỉ số"
      >
        <table>
          <caption className="text-left font-medium mb-2">
            Chỉ số trên cùng bộ câu hỏi
          </caption>
          <thead>
            <tr>
              <th scope="col">Chỉ số</th>
              <th scope="col">Vector</th>
              <th scope="col">Hybrid</th>
              <th scope="col">Hybrid − Vector</th>
            </tr>
          </thead>
          <tbody>
            {metrics.map(({ key, label, percent, delta }) => (
              <tr key={key}>
                <th scope="row">{label}</th>
                <td>{number(summary.strategies.vector[key], percent)}</td>
                <td>{number(summary.strategies.hybrid[key], percent)}</td>
                <td>
                  {delta
                    ? number(summary.paired_differences[delta], percent)
                    : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted text-sm">
        Δ tỷ lệ là chênh lệch điểm phần trăm. Độ trễ tính quanh truy xuất, không
        gồm lập chỉ mục; không warmup riêng, luân phiên thứ tự hai nhánh. p95 ít
        mẫu chưa ổn định. Trả ứng viên ngoài phạm vi không đồng nghĩa LLM trả
        lời sai hay từ chối sai. Chưa có kiểm định ý nghĩa thống kê.
      </p>
      <details>
        <summary className="cursor-pointer font-medium focus-visible:outline-2">
          Đối chiếu từng câu hỏi ({summary.total_questions})
        </summary>
        <div
          className="table-scroll mt-3"
          role="region"
          tabIndex={0}
          aria-label="Kết quả truy xuất theo cặp câu hỏi"
        >
          <table>
            <thead>
              <tr>
                <th scope="col">Câu hỏi</th>
                <th scope="col">RR vector</th>
                <th scope="col">RR hybrid</th>
                <th scope="col">Δ độ trễ (ms)</th>
              </tr>
            </thead>
            <tbody>
              {report.paired_results.map((row) => (
                <tr key={row.question_id}>
                  <th
                    scope="row"
                    className="max-w-md whitespace-normal break-words"
                  >
                    <span className="block text-xs muted">
                      {row.question_id} · {row.question_type}
                    </span>
                    {row.question}
                  </th>
                  <td>{number(row.vector_reciprocal_rank)}</td>
                  <td>{number(row.hybrid_reciprocal_rank)}</td>
                  <td>{number(row.hybrid_minus_vector_latency_ms)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
      <details>
        <summary className="cursor-pointer font-medium focus-visible:outline-2">
          Dấu vân tay và điều kiện so sánh
        </summary>
        <dl className="text-sm space-y-2 mt-3">
          <div>
            <dt className="font-medium">Dataset SHA256</dt>
            <dd className="break-all font-mono text-xs">
              {manifest.dataset_sha256}
            </dd>
          </div>
          <div>
            <dt className="font-medium">Configuration SHA256</dt>
            <dd className="break-all font-mono text-xs">
              {manifest.configuration_sha256}
            </dd>
          </div>
          {Object.entries(manifest.documents).map(([id, document]) => (
            <div key={id}>
              <dt className="font-medium break-words">
                {document.document_name} · {document.page_count} trang ·{" "}
                {document.chunk_count} đoạn
              </dt>
              <dd className="break-all text-xs">
                ID: {id}
                <br />
                SHA256: {document.sha256}
              </dd>
            </div>
          ))}
        </dl>
        <p className="muted text-sm mt-3">
          Cùng corpus, chunking, embedding, top_k và ngưỡng; hai nhánh chỉ thay
          chiến lược vector hoặc BM25 + vector với RRF. reference_answer không
          được đưa vào truy xuất. Báo cáo này không thay đổi cấu hình ứng dụng
          hoặc tự bổ sung reranker.
        </p>
      </details>
    </div>
  );
}

export function RetrievalComparisonPanel() {
  const headingId = useId(),
    fileId = useId(),
    helpId = useId();
  const input = useRef<HTMLInputElement>(null);
  const request = useRef<AbortController | null>(null);
  const revision = useRef(0);
  const [file, setFile] = useState<File | null>(null);
  const [report, setReport] = useState<InspectedComparison | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(
    () => () => {
      request.current?.abort();
      revision.current += 1;
    },
    [],
  );
  function select(next: File | null) {
    request.current?.abort();
    revision.current += 1;
    setBusy(false);
    setReport(null);
    setError("");
    setFile(null);
    if (
      next &&
      (!next.name.toLowerCase().endsWith(".json") ||
        next.size > 4 * 1024 * 1024)
    ) {
      setError("Chọn báo cáo JSON không quá 4 MiB.");
      return;
    }
    setFile(next);
  }
  async function inspect() {
    if (!file || busy) return;
    const current = ++revision.current,
      controller = new AbortController();
    request.current?.abort();
    request.current = controller;
    setBusy(true);
    setError("");
    setReport(null);
    try {
      const next = await retrievalComparisonApi.inspect(
        file,
        controller.signal,
      );
      if (revision.current === current) setReport(next);
    } catch (failure) {
      if (revision.current === current && !controller.signal.aborted)
        setError(
          failure instanceof Error
            ? failure.message
            : "Không kiểm tra được báo cáo. Hãy thử lại.",
        );
    } finally {
      if (revision.current === current) setBusy(false);
    }
  }
  return (
    <section
      className="surface research-compare p-4 sm:p-5 space-y-4"
      aria-labelledby={headingId}
    >
      <div>
        <h2 id={headingId}>So sánh vector và hybrid</h2>
        <p className="muted text-sm mt-1">
          Đọc báo cáo truy xuất trên cùng đầu vào. Việc nhập báo cáo chỉ kiểm
          tra dữ liệu, không chạy mô hình hoặc sửa kết quả nghiên cứu đã lưu.
        </p>
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void inspect();
        }}
        className="flex flex-wrap items-end gap-3"
      >
        <div className="min-w-0 flex-1 basis-72">
          <label htmlFor={fileId} className="block text-sm font-medium mb-1">
            Báo cáo so sánh JSON
          </label>
          <input
            ref={input}
            id={fileId}
            type="file"
            accept=".json,application/json"
            aria-describedby={helpId}
            className="w-full text-sm"
            onChange={(event) => select(event.target.files?.[0] ?? null)}
          />
          <p id={helpId} className="muted text-xs mt-1">
            File retrieval_comparison_bundle.json từ compare_retrieval.py, tối
            đa 4 MiB. Chỉ ADMIN được kiểm tra báo cáo.
          </p>
        </div>
        <Button type="submit" variant="outline" disabled={!file || busy}>
          Kiểm tra báo cáo
        </Button>
        {(report || file) && (
          <Button
            variant="ghost"
            onClick={() => {
              select(null);
              if (input.current) input.current.value = "";
            }}
          >
            Xóa báo cáo khỏi màn hình
          </Button>
        )}
      </form>
      {busy && <Loading label="Đang kiểm tra và tính lại chỉ số…" />}
      {error && <ErrorNotice message={error} />}
      {report ? (
        <ComparisonResults report={report} />
      ) : (
        !busy && <p className="muted text-sm">Chưa có báo cáo so sánh.</p>
      )}
    </section>
  );
}
