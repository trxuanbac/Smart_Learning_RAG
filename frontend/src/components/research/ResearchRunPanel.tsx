import { useRef, useState } from "react";
import type {
  ExperimentConfig,
  ResearchDataset,
  ResearchRun,
  RunKind,
  StartResearchRun,
} from "../../api/researchApi";
import { Button } from "../ui/Button";
import { formatDate } from "../../utils/format";
import { PaperSelect } from "../ui/PaperSelect";
export const runKindLabel: Record<RunKind, string> = {
  RETRIEVAL: "Truy xuất",
  GENERATION: "Sinh câu trả lời",
  OUT_OF_SCOPE: "Ngoài phạm vi",
};
export const runStatusLabel: Record<ResearchRun["status"], string> = {
  PENDING: "Đang chờ",
  RUNNING: "Đang chạy",
  COMPLETED: "Hoàn thành",
  FAILED: "Thất bại",
};
export function ResearchRunPanel({
  dataset,
  configs,
  runs,
  selectedRun,
  busy,
  dirty,
  onStart,
  onSelect,
}: {
  dataset: ResearchDataset;
  configs: ExperimentConfig[];
  runs: ResearchRun[];
  selectedRun: ResearchRun | null;
  busy: boolean;
  dirty: boolean;
  onStart: (input: StartResearchRun) => Promise<ResearchRun | void>;
  onSelect: (id: string) => void;
}) {
  const [kind, setKind] = useState<RunKind>("RETRIEVAL");
  const [configIds, setConfigIds] = useState<string[]>([]);
  const [sourceId, setSourceId] = useState("");
  const [configId, setConfigId] = useState("");
  const [threshold, setThreshold] = useState("");
  const [pending, setPending] = useState(false);
  const guard = useRef(false);
  const [error, setError] = useState("");
  const sources = runs.filter(
    (run) =>
      run.kind === "RETRIEVAL" &&
      run.status === "COMPLETED" &&
      run.dataset_revision === dataset.revision,
  );
  const source = sources.find((run) => run.id === sourceId);
  const active = runs.some(
    (run) => run.status === "PENDING" || run.status === "RUNNING",
  );
  const thresholdValid =
    threshold === "" ||
    (Number.isFinite(Number(threshold)) &&
      Number(threshold) >= -1 &&
      Number(threshold) <= 1);
  const canStart =
    !busy &&
    !pending &&
    !active &&
    (kind === "RETRIEVAL"
      ? dataset.validation.valid && !dirty && configIds.length > 0
      : !!source &&
        !dirty &&
        source.experiment_ids.includes(configId) &&
        thresholdValid);
  async function submit() {
    if (guard.current || !canStart) return;
    guard.current = true;
    setPending(true);
    setError("");
    try {
      await onStart(
        kind === "RETRIEVAL"
          ? { dataset_id: dataset.id, kind, experiment_ids: configIds }
          : {
              dataset_id: dataset.id,
              kind,
              source_run_id: sourceId,
              experiment_id: configId,
              ...(threshold === ""
                ? {}
                : { score_threshold: Number(threshold) }),
            },
      );
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Không tạo được lượt đánh giá.",
      );
    } finally {
      guard.current = false;
      setPending(false);
    }
  }
  return (
    <section className="panel research-section" aria-labelledby="runs-title">
      <div className="section-header">
        <h2 id="runs-title">3. Chạy đánh giá</h2>
        <span className="muted text-xs">
          Chỉ mục và dữ liệu được chụp riêng cho từng lượt
        </span>
      </div>
      <div className="research-content">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <fieldset disabled={busy || pending}>
            <label>
              Loại đánh giá
              <PaperSelect
                value={kind}
                onChange={(event) => setKind(event.target.value as RunKind)}
              >
                {Object.entries(runKindLabel).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </PaperSelect>
            </label>
            {kind === "RETRIEVAL" ? (
              <div>
                <p className="text-sm font-medium mb-2">
                  Chọn cấu hình thử nghiệm
                </p>
                <div
                  className="table-scroll"
                  role="region"
                  tabIndex={0}
                  aria-label="Cấu hình thử nghiệm"
                >
                  <table>
                    <thead>
                      <tr>
                        <th>Chọn</th>
                        <th>Cấu hình</th>
                        <th>Kích thước đoạn</th>
                        <th>Chồng lấn</th>
                        <th>Top K</th>
                      </tr>
                    </thead>
                    <tbody>
                      {configs.map((config) => (
                        <tr key={config.experiment_id}>
                          <td>
                            <input
                              type="checkbox"
                              aria-label={`Chọn ${config.experiment_id}`}
                              checked={configIds.includes(config.experiment_id)}
                              onChange={(event) =>
                                setConfigIds(
                                  event.target.checked
                                    ? [...configIds, config.experiment_id]
                                    : configIds.filter(
                                        (id) => id !== config.experiment_id,
                                      ),
                                )
                              }
                            />
                          </td>
                          <td>{config.experiment_id}</td>
                          <td>{config.chunk_size}</td>
                          <td>{config.chunk_overlap}</td>
                          <td>
                            {config.top_k}
                            {config.top_k < 5 ? " · Không đo Hit@5" : ""}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {!configs.length && (
                  <p className="muted text-sm mt-2">
                    Chưa có cấu hình thử nghiệm trên máy chủ.
                  </p>
                )}
              </div>
            ) : (
              <>
                <div className="form-grid">
                  <label>
                    Lượt truy xuất nguồn
                    <PaperSelect
                      value={sourceId}
                      onChange={(event) => {
                        setSourceId(event.target.value);
                        setConfigId("");
                      }}
                    >
                      <option value="">
                        Chọn lượt truy xuất đã hoàn thành cùng phiên bản
                      </option>
                      {sources.map((run) => (
                        <option key={run.id} value={run.id}>
                          {run.id.slice(0, 8)} · phiên bản{" "}
                          {run.dataset_revision} · {formatDate(run.created_at)}
                        </option>
                      ))}
                    </PaperSelect>
                  </label>
                  <label>
                    Cấu hình đã đo
                    <PaperSelect
                      value={configId}
                      disabled={!source}
                      onChange={(event) => setConfigId(event.target.value)}
                    >
                      <option value="">Chọn cấu hình từ lượt nguồn</option>
                      {source?.experiment_ids.map((id) => (
                        <option key={id} value={id}>
                          {id}
                        </option>
                      ))}
                    </PaperSelect>
                  </label>
                </div>
                <label>
                  Ngưỡng điểm tương đồng (tùy chọn)
                  <input
                    type="number"
                    min={-1}
                    max={1}
                    step="any"
                    value={threshold}
                    onChange={(event) => setThreshold(event.target.value)}
                  />
                  <span className="muted text-xs">
                    Để trống để dùng ngưỡng mặc định trên máy chủ.
                  </span>
                </label>
                <p className="muted text-sm">
                  Dùng bản chụp bất biến của lượt nguồn
                  {source ? `, phiên bản ${source.dataset_revision}` : ""}. Sinh
                  câu trả lời sử dụng mô hình LLM đã cấu hình và có thể phát
                  sinh chi phí. Hệ thống không tự chọn cấu hình tốt nhất.
                </p>
              </>
            )}
            {kind === "RETRIEVAL" && (!dataset.validation.valid || dirty) && (
              <p className="muted text-sm">
                Lưu và kiểm tra dữ liệu hợp lệ trước khi chạy truy xuất.
              </p>
            )}
            {active && (
              <p role="status" className="muted text-sm">
                Có lượt đang chờ hoặc đang chạy. Theo dõi bên dưới trước khi tạo
                lượt tiếp theo.
              </p>
            )}
            <div>
              <Button type="submit" disabled={!canStart}>
                {pending ? "Đang tạo lượt…" : "Bắt đầu đánh giá"}
              </Button>
            </div>
          </fieldset>
        </form>
        {error && (
          <p role="alert" className="error-notice">
            {error}
          </p>
        )}
        <label>
          Lịch sử đánh giá
          <PaperSelect
            value={selectedRun?.id ?? ""}
            disabled={!runs.length}
            onChange={(event) => onSelect(event.target.value)}
          >
            <option value="">
              {runs.length
                ? "Chọn lượt để xem kết quả"
                : "Chưa có lượt đánh giá"}
            </option>
            {runs.map((run) => (
              <option key={run.id} value={run.id}>
                {runKindLabel[run.kind]} · {runStatusLabel[run.status]} · v
                {run.dataset_revision} · {run.id.slice(0, 8)}
              </option>
            ))}
          </PaperSelect>
          <span className="muted text-xs font-normal">
            {runs.length
              ? "Mở lại kết quả đã lưu mà không tạo lượt đánh giá mới."
              : "Các lượt đánh giá sẽ xuất hiện ở đây sau khi được tạo."}
          </span>
        </label>
        {selectedRun && (
          <div className="research-run-status" aria-live="polite">
            <div className="row-actions">
              <span
                className={`badge ${selectedRun.status === "COMPLETED" ? "status-ready" : selectedRun.status === "FAILED" ? "status-failed" : "status-processing"}`}
              >
                {runStatusLabel[selectedRun.status]}
              </span>
              <span className="muted text-xs">
                Phiên bản {selectedRun.dataset_revision} ·{" "}
                {runKindLabel[selectedRun.kind]}
              </span>
            </div>
            <p className="muted text-xs mt-2 break-all">
              Mã lượt: {selectedRun.id}
            </p>
            <p className="muted text-xs mt-2">
              Cấu hình:{" "}
              {selectedRun.experiment_id ??
                selectedRun.experiment_ids.join(", ")}
            </p>
            {selectedRun.source_run_id && (
              <p className="muted text-xs mt-2 break-all">
                Lượt nguồn: {selectedRun.source_run_id}
              </p>
            )}
            {selectedRun.stage && (
              <p className="muted text-sm mt-2">Tiến độ: {selectedRun.stage}</p>
            )}
            {selectedRun.error && (
              <p role="alert" className="text-destructive mt-2">
                {selectedRun.error}
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
