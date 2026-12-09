import { useId, useState } from "react";
import {
  researchApi,
  type JsonValue,
  type ResearchResults as Results,
  type ScoreInput,
  type Summary,
} from "../../api/researchApi";
import { saveBlob } from "../../utils/format";
import { Button } from "../ui/Button";
import { ErrorNotice } from "../ui/Feedback";
import { ManualScoring } from "./ManualScoring";
import { AnswerQualityPanel } from "./AnswerQualityPanel";
import { ResearchCharts } from "./ResearchCharts";
import { ResearchSourceEvidence } from "./ResearchSourceEvidence";
import { ResearchAnswer } from "./ResearchAnswer";
export function measured(value: number | null | undefined, percent = false) {
  if (value === null || value === undefined) return "Chưa đo";
  return percent
    ? `${(value * 100).toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`
    : value.toLocaleString("vi-VN", { maximumFractionDigits: 3 });
}
const labels: Record<string, string> = {
  total_questions: "Tổng số câu",
  scored_questions: "Số câu đã chấm",
  count: "Số quan sát",
  average: "Trung bình",
  distribution: "Phân bố",
  correctness_score: "Độ đúng",
  faithfulness_score: "Bám sát nguồn",
  citation_score: "Trích dẫn",
  document_citation_accuracy: "Tỷ lệ đúng tài liệu",
  page_citation_accuracy: "Tỷ lệ đúng trang",
  out_of_scope_rejection_rate: "Tỷ lệ từ chối đúng ngoài phạm vi",
  rejected_questions: "Số câu từ chối đúng",
  retrieval_latency_ms: "Truy xuất (ms)",
  llm_latency_ms: "Mô hình LLM (ms)",
  latency_ms: "Tổng thời gian (ms)",
  average_ms: "Trung bình (ms)",
  p50_ms: "P50 (ms)",
  p95_ms: "P95 (ms)",
  retrieval: "Truy xuất",
  generation: "Sinh câu trả lời",
  model: "Mô hình",
  llm_model: "Mô hình LLM",
  llm_provider: "Nhà cung cấp LLM",
  embedding_model: "Mô hình embedding",
  retrieval_mode: "Chế độ truy xuất",
  hybrid_enabled: "Bật truy xuất kết hợp",
  lexical_max_chunks: "Giới hạn đoạn tìm theo từ khóa",
  ocr_enabled: "Nguồn văn bản",
  provider: "Nhà cung cấp",
  experiment_id: "Cấu hình",
  policy: "Quy tắc",
  rule: "Quy tắc",
  source_matching: "Đối chiếu nguồn",
  out_of_scope_policy: "Quy tắc ngoài phạm vi",
  latency_scope: "Phạm vi đo thời gian",
  max_similarity_policy: "Quy tắc điểm tương đồng",
};
function modelInformationSummary(data: Results["model_information"]): Summary {
  const { retrieval_mode, ocr_enabled, ...recorded } = data ?? {};
  return {
    retrieval_mode:
      retrieval_mode === "vector"
        ? "Vector"
        : retrieval_mode === "hybrid-bm25-vector-rrf"
          ? "Kết hợp từ khóa và ngữ nghĩa"
          : "Chưa ghi nhận",
    ...(ocr_enabled === false ? { ocr_enabled: "Văn bản gốc, không OCR" } : {}),
    ...recorded,
  };
}
function flatten(
  value: JsonValue,
  prefix = "",
): { name: string; value: string }[] {
  if (value === null) return [{ name: prefix, value: "Chưa đo" }];
  if (Array.isArray(value))
    return value.flatMap((item, index) =>
      flatten(item, `${prefix} ${index + 1}`),
    );
  if (typeof value === "object")
    return Object.entries(value).flatMap(([key, child]) =>
      flatten(child, [prefix, labels[key] ?? key].filter(Boolean).join(" · ")),
    );
  return [
    {
      name: prefix,
      value:
        typeof value === "number"
          ? measured(value)
          : typeof value === "boolean"
            ? value
              ? "Có"
              : "Không"
            : value || "—",
    },
  ];
}
function SummaryTable({
  title,
  data,
  emptyDescription,
}: {
  title: string;
  data: Summary | null;
  emptyDescription: string;
}) {
  const titleId = useId();
  const rows = data ? flatten(data) : [];
  return (
    <section>
      <h3 id={titleId} className="mb-3">
        {title}
      </h3>
      {rows.length ? (
        <div
          className="table-scroll"
          role="region"
          tabIndex={0}
          aria-labelledby={titleId}
        >
          <table>
            <thead>
              <tr>
                <th scope="col">Chỉ số / thông số</th>
                <th scope="col">Kết quả</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={index}>
                  <td className="research-summary-label">{row.name}</td>
                  <td className="research-summary-value">{row.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="research-unmeasured">
          <p className="text-sm font-medium">Chưa đo</p>
          <p className="muted text-xs mt-1">{emptyDescription}</p>
        </div>
      )}
    </section>
  );
}
function ResultCoverage({ results }: { results: Results }) {
  const retrieval = results.ranking.length
    ? results.ranking
    : results.retrieval;
  const scoreRows = results.manual_scores?.rows ?? [];
  const fullyScored = scoreRows.filter((row) =>
    [row.correctness_score, row.faithfulness_score, row.citation_score].every(
      (score) => score !== null,
    ),
  ).length;
  const items = [
    {
      label: "Truy xuất",
      value: retrieval.length ? `${retrieval.length} cấu hình` : "Chưa đo",
      detail: "Các chỉ số đã lưu trong lượt này.",
      available: retrieval.length > 0,
    },
    {
      label: "Sinh câu trả lời",
      value: results.generation.length
        ? `${results.generation.length} câu đã lưu`
        : "Chưa đo",
      detail: "Đối chiếu nội dung và nguồn bên dưới.",
      available: results.generation.length > 0,
    },
    {
      label: "Chấm thủ công",
      value: scoreRows.length
        ? `${fullyScored}/${scoreRows.length} câu`
        : "Chưa chấm",
      detail: "Đã chấm đủ cả ba tiêu chí.",
      available: fullyScored > 0,
    },
    {
      label: "Ngoài phạm vi",
      value: results.out_of_scope_results.length
        ? `${results.out_of_scope_results.length} câu đã lưu`
        : "Chưa đo",
      detail: "Kết quả kiểm tra khả năng từ chối.",
      available: results.out_of_scope_results.length > 0,
    },
  ];
  return (
    <dl
      className="research-result-coverage"
      aria-label="Phạm vi kết quả của lượt đánh giá"
    >
      {items.map((item) => (
        <div key={item.label}>
          <dt>{item.label}</dt>
          <dd className={item.available ? "" : "muted"}>{item.value}</dd>
          <dd className="research-coverage-detail">{item.detail}</dd>
        </div>
      ))}
    </dl>
  );
}
export function ResearchResults({
  results,
  onSaveScore,
}: {
  results: Results;
  onSaveScore: (questionId: string, input: ScoreInput) => Promise<Results>;
}) {
  const [download, setDownload] = useState("");
  const [error, setError] = useState("");
  async function artifact(name: string) {
    if (download) return;
    setDownload(name);
    setError("");
    try {
      saveBlob(await researchApi.artifact(results.run.id, name), name);
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : "Không tải được kết quả.",
      );
    } finally {
      setDownload("");
    }
  }
  const retrieval = results.ranking.length
    ? results.ranking
    : results.retrieval;
  return (
    <section className="panel research-section" aria-labelledby="results-title">
      <div className="section-header">
        <div>
          <h2 id="results-title">4. Kết quả thực đo</h2>
          <p className="muted text-xs mt-1">
            Lượt {results.run.id.slice(0, 8)} · Phiên bản dữ liệu{" "}
            {results.run.dataset_revision}
          </p>
        </div>
      </div>
      <div className="research-content">
        <ResultCoverage results={results} />
        <p className="muted text-sm">
          “Chưa đo” khác với 0. Hit@5 chỉ được đo khi Top K ≥ 5; câu ngoài phạm
          vi không nằm trong mẫu số Hit/MRR.
        </p>
        {!!retrieval.length && (
          <section>
            <h3 className="mb-3">So sánh cấu hình truy xuất</h3>
            <div
              className="table-scroll"
              role="region"
              tabIndex={0}
              aria-label="So sánh cấu hình truy xuất"
            >
              <table>
                <caption className="sr-only">
                  Các cấu hình và chỉ số truy xuất thực đo
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Hạng</th>
                    <th scope="col">Cấu hình</th>
                    <th scope="col">Đoạn / chồng lấn / K</th>
                    <th scope="col">Đã chấm / tổng số câu</th>
                    <th scope="col">Hit@1</th>
                    <th scope="col">Hit@3</th>
                    <th scope="col">Hit@5</th>
                    <th scope="col">MRR</th>
                    <th scope="col">Thời gian (ms)</th>
                  </tr>
                </thead>
                <tbody>
                  {retrieval.map((row) => (
                    <tr key={row.experiment_id}>
                      <td>
                        {"rank" in row && typeof row.rank === "number"
                          ? row.rank
                          : "Chưa xếp hạng"}
                      </td>
                      <td>{row.experiment_id}</td>
                      <td>
                        {row.chunk_size} / {row.chunk_overlap} / {row.top_k}
                      </td>
                      <td>
                        {row.scored_questions ?? "—"} / {row.total_questions}
                      </td>
                      <td>{measured(row.hit_at_1, true)}</td>
                      <td>{measured(row.hit_at_3, true)}</td>
                      <td>
                        {row.top_k < 5
                          ? "Chưa đo"
                          : measured(row.hit_at_5, true)}
                      </td>
                      <td>{measured(row.mrr)}</td>
                      <td>{measured(row.average_latency_ms)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="muted text-xs mt-2">
              Hạng dựa trên Hit@5, MRR, Hit@1 và thời gian. Cấu hình thiếu chỉ
              số không được tự xếp hạng hay áp dụng vào hệ thống.
            </p>
            <p className="muted text-xs mt-2 research-scroll-hint">
              Cuộn ngang bảng để xem đủ chỉ số. Khi dùng bàn phím, chọn bảng rồi
              dùng phím mũi tên.
            </p>
          </section>
        )}
        <ManualScoring
          key={`manual-scoring:${results.run.id}`}
          results={results}
          onSave={onSaveScore}
        />
        {!!results.generation.length && !results.manual_scores?.rows.length && (
          <section>
            <h3 className="mb-3">Câu trả lời thực tế</h3>
            {results.generation.map((answer) => (
              <details
                className="research-answer-detail"
                key={answer.question_id}
              >
                <summary>
                  {answer.question_id} · {answer.question}
                </summary>
                <ResearchAnswer
                  runId={results.run.id}
                  content={answer.system_answer}
                  sources={answer.sources}
                />
                <ResearchSourceEvidence
                  runId={results.run.id}
                  sources={answer.sources}
                />
              </details>
            ))}
          </section>
        )}
        {!!results.out_of_scope_results.length && (
          <section>
            <h3 className="mb-3">Câu hỏi ngoài phạm vi</h3>
            <div
              className="table-scroll"
              role="region"
              tabIndex={0}
              aria-label="Kết quả câu hỏi ngoài phạm vi"
            >
              <table>
                <thead>
                  <tr>
                    <th scope="col">Câu hỏi</th>
                    <th scope="col">Từ chối đúng</th>
                    <th scope="col">Số nguồn</th>
                    <th scope="col">Điểm cao nhất</th>
                    <th scope="col">Thời gian (ms)</th>
                  </tr>
                </thead>
                <tbody>
                  {results.out_of_scope_results.map((answer) => (
                    <tr key={answer.question_id}>
                      <td>
                        {answer.question_id} · {answer.question}
                      </td>
                      <td>{answer.rejected_correctly ? "Có" : "Không"}</td>
                      <td>{answer.retrieved_count}</td>
                      <td>{measured(answer.max_similarity_score)}</td>
                      <td>{measured(answer.latency_ms)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {results.out_of_scope_results.map((answer) => (
              <details
                className="research-answer-detail"
                key={answer.question_id}
              >
                <summary>Câu trả lời & nguồn: {answer.question_id}</summary>
                <ResearchAnswer
                  runId={results.run.id}
                  content={answer.system_answer}
                  sources={answer.sources}
                />
                <ResearchSourceEvidence
                  runId={results.run.id}
                  sources={answer.sources}
                />
              </details>
            ))}
          </section>
        )}
        {results.run.status === "COMPLETED" &&
          (results.run.kind === "GENERATION" ||
            results.run.kind === "OUT_OF_SCOPE") && (
            <AnswerQualityPanel
              key={`answer-quality:${results.run.id}`}
              runId={results.run.id}
            />
          )}
        <div className="research-summary-grid">
          <SummaryTable
            title="Chấm điểm thủ công · mẫu số từng tiêu chí"
            data={results.manual_scores?.summary ?? null}
            emptyDescription="Lượt này chưa có điểm chấm thủ công được lưu."
          />
          <SummaryTable
            title="Khớp tài liệu / trang trong nguồn trả về"
            data={results.citation}
            emptyDescription="Lượt này chưa có kết quả đối chiếu tài liệu và trang trích dẫn."
          />
          <SummaryTable
            title="Từ chối ngoài phạm vi"
            data={results.out_of_scope}
            emptyDescription="Lượt này chưa có số đo tổng hợp cho câu hỏi ngoài phạm vi."
          />
          <SummaryTable
            title="Hiệu năng"
            data={results.performance}
            emptyDescription="Lượt này chưa có số đo hiệu năng được lưu."
          />
        </div>
        <p className="muted text-xs">
          Độ đúng trích dẫn đối chiếu ID tài liệu và trang; mức bám sát nội dung
          nguồn được chấm thủ công.
        </p>
        <details>
          <summary className="text-link cursor-pointer text-sm">
            Thông tin mô hình và khả năng tái lập
          </summary>
          <div className="mt-3">
            <SummaryTable
              title="Mô hình đã dùng"
              data={modelInformationSummary(results.model_information)}
              emptyDescription="Lượt này chưa lưu thông tin mô hình."
            />
          </div>
        </details>
        <section>
          <h3 className="mb-3">Biểu đồ từ kết quả đã lưu</h3>
          <ResearchCharts
            runId={results.run.id}
            artifacts={results.artifacts}
            revision={results.manual_scores?.revision ?? 0}
          />
        </section>
        <section>
          <h3 className="mb-3">Tải dữ liệu và biểu đồ</h3>
          {error && <ErrorNotice message={error} />}
          {results.artifacts.length ? (
            <ul className="research-artifacts">
              {results.artifacts.map((name) => (
                <li key={name}>
                  <span className="break-all text-sm">{name}</span>
                  <Button
                    variant="outline"
                    disabled={!!download}
                    onClick={() => void artifact(name)}
                    aria-label={`Tải ${name}`}
                  >
                    {download === name ? "Đang tải…" : "Tải xuống"}
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted text-sm">Chưa có tệp kết quả.</p>
          )}
        </section>
      </div>
    </section>
  );
}
