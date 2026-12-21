import { Download, RefreshCw, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  answerQualityApi,
  type AnswerQualityState,
  type QualityReviewInput,
} from "../../api/answerQualityApi";
import { saveBlob } from "../../utils/format";
import { Button } from "../ui/Button";
import { EmptyState, ErrorNotice, Loading } from "../ui/Feedback";
import { ResearchAnswer } from "./ResearchAnswer";
import { ResearchSourceEvidence } from "./ResearchSourceEvidence";
import { QualityHistory } from "./answer-quality/QualityHistory";
import { QualityReviewForm } from "./answer-quality/QualityReviewForm";
import { QualitySummaryView } from "./answer-quality/QualitySummaryView";
import "./answer-quality/answer-quality.css";
import { PaperSelect } from "../ui/PaperSelect";

function validState(value: AnswerQualityState): boolean {
  return (
    !!value &&
    typeof value.revision === "number" &&
    Array.isArray(value.questions) &&
    typeof value.current_reviewer_id === "string" &&
    typeof value.judge_enabled === "boolean" &&
    typeof value.judge_model?.prompt_version === "string" &&
    Array.isArray(value.events) &&
    Array.isArray(value.agreement) &&
    value.questions.every(
      (question) =>
        typeof question.question_id === "string" &&
        Array.isArray(question.sources) &&
        Array.isArray(question.reviews) &&
        Array.isArray(question.ai_assessments),
    ) &&
    !!value.summary
  );
}

/** Independent claim and human review workflow linked to an immutable research run. */
export function AnswerQualityPanel({ runId }: { runId: string }) {
  const [state, setState] = useState<AnswerQualityState | null>(null);
  const [selected, setSelected] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [sharingConfirmed, setSharingConfirmed] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const guard = useRef(false);
  const currentRun = useRef(runId);
  currentRun.current = runId;

  useEffect(() => {
    const controller = new AbortController();
    setState(null);
    setLoading(true);
    setError("");
    setNotice("");
    setDirty(false);
    setSharingConfirmed(false);
    void answerQualityApi
      .get(runId, controller.signal)
      .then((value) => {
        if (controller.signal.aborted) return;
        if (!validState(value))
          throw new Error("Chưa nhận được dữ liệu đánh giá chất lượng hợp lệ.");
        setState(value);
        setSelected(value.questions[0]?.question_id ?? "");
      })
      .catch((failure) => {
        if (!controller.signal.aborted)
          setError(
            failure instanceof Error
              ? failure.message
              : "Không tải được đánh giá chất lượng.",
          );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [runId, refresh]);

  const question = state?.questions.find(
    (item) => item.question_id === selected,
  );
  const judgePending = !!question?.ai_assessments.some(
    (attempt) => attempt.status === "PROCESSING",
  );
  async function save(input: Omit<QualityReviewInput, "expected_revision">) {
    if (!state || !question || guard.current) return;
    const owner = runId;
    guard.current = true;
    setBusy(true);
    setNotice("");
    setError("");
    try {
      const updated = await answerQualityApi.review(
        owner,
        question.question_id,
        { ...input, expected_revision: state.revision },
      );
      if (currentRun.current !== owner) return;
      if (!validState(updated))
        throw new Error("Chưa nhận được bản chấm đã lưu hợp lệ.");
      setState(updated);
      setDirty(false);
      setNotice(
        "Đã lưu bản chấm của bạn. Câu trả lời và điểm cũ được giữ nguyên.",
      );
    } finally {
      guard.current = false;
      if (currentRun.current === owner) setBusy(false);
    }
  }
  async function judge() {
    if (
      !state ||
      !question ||
      !state.judge_enabled ||
      !sharingConfirmed ||
      judgePending ||
      guard.current ||
      dirty
    )
      return;
    const owner = runId;
    guard.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const updated = await answerQualityApi.judge(
        owner,
        question.question_id,
        state.revision,
      );
      if (currentRun.current !== owner) return;
      if (!validState(updated))
        throw new Error("Chưa nhận được kết quả đánh giá AI hợp lệ.");
      setState(updated);
      setSharingConfirmed(false);
      setNotice(
        "Đã nhận kết quả hỗ trợ từ AI; kết quả này chưa được con người phê duyệt.",
      );
    } catch (failure) {
      if (currentRun.current === owner) {
        setError(
          failure instanceof Error
            ? failure.message
            : "Đánh giá AI chưa thành công.",
        );
        setSharingConfirmed(false);
        // A failed judge attempt can still reserve a server revision and history entry.
        try {
          const updated = await answerQualityApi.get(owner);
          if (currentRun.current === owner && validState(updated))
            setState(updated);
        } catch {
          /* Keep the original failure and allow an explicit reload. */
        }
      }
    } finally {
      guard.current = false;
      if (currentRun.current === owner) setBusy(false);
    }
  }
  async function download(format: "csv" | "json") {
    if (guard.current) return;
    const owner = runId;
    guard.current = true;
    setBusy(true);
    setError("");
    try {
      const blob = await answerQualityApi.export(owner, format);
      if (currentRun.current === owner)
        saveBlob(blob, `answer-quality-${owner}.${format}`);
    } catch (failure) {
      if (currentRun.current === owner)
        setError(
          failure instanceof Error
            ? failure.message
            : "Không tải được báo cáo đánh giá.",
        );
    } finally {
      guard.current = false;
      if (currentRun.current === owner) setBusy(false);
    }
  }

  return (
    <section
      className="answer-quality-panel"
      aria-labelledby="answer-quality-title"
    >
      <div className="quality-panel-heading">
        <div>
          <h3 id="answer-quality-title">Đánh giá chất lượng câu trả lời</h3>
          <p className="muted text-sm">
            Chấm riêng từng tiêu chí và luận điểm từ câu trả lời đã lưu. Ô trống
            là chưa đánh giá.
          </p>
        </div>
        {state && (
          <div className="row-actions">
            <Button
              variant="outline"
              disabled={busy || dirty}
              onClick={() => void download("csv")}
            >
              <Download size={15} aria-hidden="true" />
              Xuất chất lượng CSV
            </Button>
            <Button
              variant="ghost"
              disabled={busy || dirty}
              onClick={() => void download("json")}
            >
              Xuất chất lượng JSON
            </Button>
            <Button
              variant="ghost"
              aria-label="Tải lại đánh giá chất lượng"
              disabled={busy || dirty}
              onClick={() => setRefresh((value) => value + 1)}
            >
              <RefreshCw size={16} aria-hidden="true" />
            </Button>
          </div>
        )}
      </div>
      {loading && <Loading label="Đang tải đánh giá chất lượng…" />}
      {error && (
        <ErrorNotice
          message={error}
          retry={!state ? () => setRefresh((value) => value + 1) : undefined}
        />
      )}
      {notice && (
        <p className="success-notice" role="status">
          {notice}
        </p>
      )}
      {state && !state.questions.length && (
        <EmptyState
          title="Chưa có câu trả lời để đánh giá trong lượt này."
          description="Chỉ đánh giá kết quả thực tế đã lưu; hệ thống không tạo câu trả lời hoặc điểm thay thế."
        />
      )}
      {state && !!state.questions.length && (
        <>
          <div className="quality-selector-row">
            <label>
              Câu hỏi cần đánh giá
              <PaperSelect
                aria-label="Câu hỏi đánh giá chất lượng"
                disabled={busy || dirty}
                value={selected}
                onChange={(event) => {
                  setSelected(event.target.value);
                  setError("");
                  setNotice("");
                  setSharingConfirmed(false);
                }}
              >
                {state.questions.map((item) => (
                  <option key={item.question_id} value={item.question_id}>
                    {item.question_id} · {item.question}
                  </option>
                ))}
              </PaperSelect>
            </label>
            <p className="muted text-xs">
              Phiên bản đánh giá {state.revision}
              {dirty
                ? " · Lưu bản nháp hoặc bỏ thay đổi trước khi chuyển câu."
                : ""}
            </p>
          </div>
          <div className="quality-summary-grid">
            <QualitySummaryView
              title="Người đánh giá · bản chấm đã duyệt"
              metrics={state.summary.human ?? {}}
            />
            <QualitySummaryView
              title="AI hỗ trợ · chưa duyệt độc lập"
              metrics={state.summary.ai ?? {}}
            />
          </div>
          {question && (
            <div className="quality-workspace">
              <div className="quality-question-content">
                <h4>
                  {question.question_id} · {question.question}
                </h4>
                <p className="muted text-xs">
                  {question.question_type} · Hành vi kỳ vọng:{" "}
                  {question.expected_behavior === "REFUSAL"
                    ? "Từ chối"
                    : question.expected_behavior === "ANSWERED"
                      ? "Trả lời đầy đủ"
                      : question.expected_behavior === "PARTIAL_ANSWER"
                        ? "Trả lời một phần"
                        : "Chưa gán nhãn"}
                </p>
                <section>
                  <h5>Đáp án tham chiếu</h5>
                  <p className="quality-preserve-text">
                    {question.reference_answer}
                  </p>
                </section>
                <section>
                  <h5>Câu trả lời thực tế</h5>
                  <ResearchAnswer
                    runId={runId}
                    content={question.system_answer}
                    sources={question.sources}
                  />
                  <details className="quality-details">
                    <summary>Văn bản gốc để trích nguyên văn</summary>
                    <pre className="quality-answer-raw">
                      {question.system_answer}
                    </pre>
                  </details>
                </section>
                <ResearchSourceEvidence
                  runId={runId}
                  sources={question.sources}
                />
                <QualityHistory question={question} state={state} />
              </div>
              <div className="quality-review-content">
                <QualityReviewForm
                  key={`${runId}:${question.question_id}:${state.revision}`}
                  question={question}
                  reviewerId={state.current_reviewer_id}
                  busy={busy}
                  onSave={save}
                  onDirtyChange={setDirty}
                />
                <section className="quality-judge-actions">
                  <h4>AI hỗ trợ đánh giá</h4>
                  <p className="muted text-xs">
                    {state.judge_model.provider} · {state.judge_model.model} ·
                    Prompt {state.judge_model.prompt_version}
                  </p>
                  {judgePending && (
                    <p role="status" className="muted text-sm">
                      Một lượt đánh giá AI đang được xử lý. Tải lại để cập nhật
                      trạng thái.
                    </p>
                  )}
                  {!state.judge_enabled ? (
                    <p className="muted text-sm">
                      Đánh giá AI chưa được bật. Bạn vẫn có thể chấm thủ công
                      bằng tài liệu gốc.
                    </p>
                  ) : (
                    <label className="quality-check">
                      <input
                        type="checkbox"
                        checked={sharingConfirmed}
                        disabled={busy || dirty || judgePending}
                        onChange={(event) =>
                          setSharingConfirmed(event.target.checked)
                        }
                      />
                      Tôi đồng ý gửi câu hỏi, đáp án tham chiếu, câu trả lời và
                      bằng chứng của câu này tới nhà cung cấp AI đã cấu hình.
                    </label>
                  )}
                  <Button
                    variant="outline"
                    disabled={
                      busy ||
                      dirty ||
                      judgePending ||
                      !state.judge_enabled ||
                      !sharingConfirmed
                    }
                    onClick={() => void judge()}
                  >
                    <Sparkles size={16} aria-hidden="true" />
                    Đánh giá AI cho câu này
                  </Button>
                </section>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
