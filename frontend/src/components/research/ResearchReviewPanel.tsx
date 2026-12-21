import { useEffect, useRef, useState } from "react";
import type { ResearchDataset } from "../../api/researchApi";
import {
  researchReviewApi,
  type ResearchReview,
  type ReviewDecision,
} from "../../api/researchReviewApi";
import { useSourcePreview } from "../../hooks/useSourcePreview";
import { SourcePreview } from "../SourcePreview";
import { Button } from "../ui/Button";
import { EmptyState, ErrorNotice, Loading } from "../ui/Feedback";
import "./research-review.css";
import { PaperSelect } from "../ui/PaperSelect";

const statusLabels: Record<ResearchReview["status"], string> = {
  UNREVIEWED: "Chưa được người dùng duyệt",
  IN_REVIEW: "Đang đối chiếu",
  NEEDS_REVISION: "Có câu hỏi cần sửa",
  APPROVED: "Đã được người dùng duyệt",
  BLOCKED: "Chưa đủ điều kiện duyệt",
};
const decisionLabels = { ACCEPTED: "Đã xác nhận", NEEDS_REVISION: "Cần sửa" };
const failureMessage = (failure: unknown) =>
  failure instanceof Error
    ? failure.message
    : "Không lưu được kết quả đối chiếu.";

/** Record human source checks separately from labels, generated answers and metrics. */
export function ResearchReviewPanel({
  dataset,
  dirty,
  onReloadDataset,
}: {
  dataset: ResearchDataset;
  dirty: boolean;
  onReloadDataset?: () => void;
}) {
  const [review, setReview] = useState<ResearchReview | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [selected, setSelected] = useState(0);
  const [notes, setNotes] = useState("");
  const [verified, setVerified] = useState(false);
  const [notice, setNotice] = useState("");
  const preview = useSourcePreview();
  const currentBinding = useRef({ id: dataset.id, revision: dataset.revision });
  currentBinding.current = { id: dataset.id, revision: dataset.revision };
  const mounted = useRef(true);
  const question = dataset.questions[selected];
  const decision = review?.questions.find(
    (row) => row.question_id === question?.question_id.trim(),
  );
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let alive = true;
    setReview(null);
    setLoading(true);
    setError("");
    setNotice("");
    setVerified(false);
    setSaving(false);
    void researchReviewApi
      .get(dataset.id, controller.signal)
      .then((next) => {
        if (!alive) return;
        if (next.dataset_revision !== dataset.revision)
          throw new Error(
            "Phiên bản bộ câu hỏi đã thay đổi. Hãy tải lại bộ dữ liệu trước khi duyệt.",
          );
        setReview(next);
        setSelected((index) =>
          Math.min(index, Math.max(0, dataset.questions.length - 1)),
        );
      })
      .catch((failure: unknown) => {
        if (alive) setError(failureMessage(failure));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
      controller.abort();
    };
  }, [dataset.id, dataset.revision, dataset.questions.length, retry]);

  useEffect(() => {
    setNotes(decision?.notes ?? "");
    setVerified(false);
  }, [question?.question_id, decision?.reviewed_at, dataset.id]);

  useEffect(() => {
    setNotice("");
  }, [question?.question_id, dataset.id]);

  async function save(nextDecision: ReviewDecision) {
    if (!review || !question || saving || dirty || !review.validation_valid)
      return;
    setSaving(true);
    setError("");
    setNotice("");
    const binding = currentBinding.current;
    const isCurrent = () =>
      mounted.current &&
      currentBinding.current.id === binding.id &&
      currentBinding.current.revision === binding.revision;
    try {
      const next = await researchReviewApi.update(dataset.id, {
        expected_dataset_revision: review.dataset_revision,
        dataset_sha256: review.dataset_sha256,
        source_fingerprint: review.source_fingerprint,
        expected_review_revision: review.revision,
        question_id: question.question_id,
        decision: nextDecision,
        verified_against_sources: nextDecision === "ACCEPTED" && verified,
        notes: notes.trim(),
      });
      if (isCurrent()) {
        setReview(next);
        setVerified(false);
        setNotice("Đã lưu quyết định đối chiếu của tài khoản hiện tại.");
      }
    } catch (failure) {
      if (isCurrent()) setError(failureMessage(failure));
    } finally {
      if (isCurrent()) setSaving(false);
    }
  }

  return (
    <section
      className="research-section research-review"
      aria-labelledby="research-review-title"
    >
      <div className="research-review-heading">
        <div>
          <h2 id="research-review-title">Duyệt nhãn và nguồn tham chiếu</h2>
          <p className="muted text-sm">
            Đối chiếu từng câu với tài liệu trước khi dùng làm nhãn nghiên cứu.
            Thao tác này ghi nhận người dùng đã duyệt; không chứng nhận trình độ
            chuyên môn hay tạo điểm đánh giá.
          </p>
        </div>
        <Button
          variant="outline"
          disabled={loading || saving || dirty}
          onClick={() => {
            setRetry((value) => value + 1);
            onReloadDataset?.();
          }}
        >
          Tải lại trạng thái duyệt
        </Button>
      </div>
      {loading ? (
        <Loading label="Đang kiểm tra phiên bản câu hỏi và PDF nguồn…" />
      ) : (
        <>
          {error && (
            <ErrorNotice
              message={error}
              retry={() => {
                setRetry((value) => value + 1);
                onReloadDataset?.();
              }}
            />
          )}
          {review && (
            <>
              <div className="research-review-progress">
                <strong>{statusLabels[review.status]}</strong>
                <span>
                  {review.accepted_questions}/{review.total_questions} câu đã
                  xác nhận · Phiên bản dữ liệu {review.dataset_revision} · Lần
                  lưu duyệt {review.revision}
                </span>
              </div>
              <p className="muted text-sm">
                Thay câu hỏi, đáp án, trang nguồn hoặc nội dung PDF sẽ yêu cầu
                duyệt lại phiên bản tương ứng. Dữ liệu do trợ lý soạn không tự
                động được chấp nhận.
              </p>
              {dirty && (
                <p className="research-review-warning">
                  Lưu các thay đổi câu hỏi trước khi đối chiếu và xác nhận.
                </p>
              )}
              {!review.validation_valid && (
                <div role="alert" className="research-review-warning">
                  Bộ câu hỏi hoặc PDF nguồn chưa hợp lệ. Kiểm tra và sửa trong
                  trình biên soạn trước khi duyệt.
                  {review.validation_errors.map((issue, index) => (
                    <p key={index}>{issue.message}</p>
                  ))}
                </div>
              )}
              {!question ? (
                <EmptyState
                  title="Chưa có câu hỏi để duyệt"
                  description="Nhập hoặc thêm câu hỏi, gắn nguồn và kiểm tra dữ liệu trước."
                />
              ) : (
                <>
                  <label className="research-review-question-select">
                    Câu hỏi cần đối chiếu
                    <PaperSelect
                      value={selected}
                      disabled={saving}
                      onChange={(event) =>
                        setSelected(Number(event.target.value))
                      }
                    >
                      {dataset.questions.map((row, index) => {
                        const item = review.questions.find(
                          (record) =>
                            record.question_id === row.question_id.trim(),
                        );
                        return (
                          <option
                            key={`${row.question_id}-${index}`}
                            value={index}
                          >
                            {index + 1}. {row.question_id} ·{" "}
                            {item?.decision
                              ? decisionLabels[item.decision]
                              : "Chưa duyệt"}
                          </option>
                        );
                      })}
                    </PaperSelect>
                  </label>
                  <div className="research-review-evidence">
                    <div>
                      <span className="muted text-sm">
                        {question.question_type} · {question.question_id}
                      </span>
                      <h3>{question.question}</h3>
                      <h4>Đáp án tham chiếu</h4>
                      <p className="research-review-answer">
                        {question.reference_answer ||
                          "Chưa có đáp án tham chiếu."}
                      </p>
                    </div>
                    <div>
                      <h4>Nguồn cần kiểm chứng</h4>
                      {question.question_type === "OUT_OF_SCOPE" ? (
                        <>
                          <p>
                            Câu hỏi ngoài phạm vi: kiểm tra toàn bộ các PDF đã
                            chọn và giải thích trong ghi chú vì sao tài liệu
                            không đủ thông tin.
                          </p>
                          <div className="research-review-source-list">
                            {review.sources.map((source) => (
                              <Button
                                key={source.document_id}
                                variant="outline"
                                disabled={preview.pending || saving}
                                onClick={() =>
                                  void preview.open({
                                    document_id: source.document_id,
                                    document_name: source.document_name,
                                    page_number: 1,
                                  })
                                }
                              >
                                Mở {source.document_name}
                              </Button>
                            ))}
                          </div>
                        </>
                      ) : (
                        <>
                          <p>
                            {question.expected_document_name || "Chưa có nguồn"}{" "}
                            · Trang {question.expected_page_number ?? "—"}
                          </p>
                          <p className="muted text-sm research-review-id">
                            ID: {question.expected_document_id || "—"}
                          </p>
                          {question.expected_document_id &&
                            question.expected_page_number && (
                              <Button
                                variant="outline"
                                disabled={preview.pending || saving}
                                onClick={() =>
                                  void preview.open({
                                    document_id: question.expected_document_id!,
                                    document_name:
                                      question.expected_document_name ||
                                      "Tài liệu.pdf",
                                    page_number: Number(
                                      question.expected_page_number,
                                    ),
                                  })
                                }
                              >
                                {preview.pending
                                  ? "Đang mở nguồn…"
                                  : "Mở đúng trang nguồn"}
                              </Button>
                            )}
                        </>
                      )}
                      {decision?.reviewed_at && (
                        <p className="muted text-sm">
                          {decision.decision
                            ? decisionLabels[decision.decision]
                            : "Chưa duyệt"}{" "}
                          bởi {decision.reviewer_name} ·{" "}
                          {new Date(decision.reviewed_at).toLocaleString(
                            "vi-VN",
                          )}
                        </p>
                      )}
                    </div>
                  </div>
                  {preview.error && (
                    <ErrorNotice
                      message={preview.error}
                      retry={() => void preview.retry()}
                    />
                  )}
                  <label className="research-review-notes">
                    Ghi chú đối chiếu
                    <textarea
                      rows={3}
                      maxLength={5000}
                      value={notes}
                      disabled={saving}
                      onChange={(event) => setNotes(event.target.value)}
                      placeholder="Ghi rõ điểm cần sửa hoặc nhận xét sau khi đọc tài liệu."
                    />
                  </label>
                  <label className="research-review-attestation">
                    <input
                      type="checkbox"
                      checked={verified}
                      disabled={saving || dirty || !review.validation_valid}
                      onChange={(event) => setVerified(event.target.checked)}
                    />
                    <span>
                      {question.question_type === "OUT_OF_SCOPE"
                        ? "Tôi đã kiểm tra các tài liệu đã chọn và xác nhận câu hỏi nằm ngoài phạm vi nguồn."
                        : "Tôi đã đọc trang nguồn, đối chiếu câu hỏi và đáp án tham chiếu, và xác nhận chúng phù hợp."}
                    </span>
                  </label>
                  <div className="research-review-actions">
                    <Button
                      disabled={
                        !verified ||
                        saving ||
                        dirty ||
                        !review.validation_valid ||
                        (question.question_type === "OUT_OF_SCOPE" &&
                          !notes.trim())
                      }
                      onClick={() => void save("ACCEPTED")}
                    >
                      {saving ? "Đang lưu…" : "Xác nhận câu hỏi"}
                    </Button>
                    <Button
                      variant="outline"
                      disabled={
                        !notes.trim() ||
                        saving ||
                        dirty ||
                        !review.validation_valid
                      }
                      onClick={() => void save("NEEDS_REVISION")}
                    >
                      Yêu cầu sửa
                    </Button>
                  </div>
                  {notice && (
                    <p role="status" className="text-sm">
                      {notice}
                    </p>
                  )}
                </>
              )}
              <details className="research-review-binding">
                <summary>Thông tin ràng buộc phiên bản</summary>
                <p>
                  SHA256 CSV: <code>{review.dataset_sha256}</code>
                </p>
                {review.sources.map((source) => (
                  <p key={source.document_id}>
                    {source.document_name} · {source.page_count} trang
                    <br />
                    <code>{source.sha256}</code>
                  </p>
                ))}
              </details>
            </>
          )}
        </>
      )}
      {preview.url && preview.source && (
        <SourcePreview
          url={preview.url}
          source={preview.source}
          onClose={preview.close}
          onReturnFocus={preview.restoreFocus}
          enhanced
        />
      )}
    </section>
  );
}
