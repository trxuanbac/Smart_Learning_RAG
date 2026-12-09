import type {
  AnswerQualityState,
  QualityQuestion,
  QualityAssessment,
} from "../../../api/answerQualityApi";
import { criterionLabels, decisionLabels, supportLabels } from "./qualityForm";

function displayTime(value: string | undefined) {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime())
    ? date.toLocaleString("vi-VN")
    : "Chưa ghi nhận";
}
function AssessmentSnapshot({ assessment }: { assessment: QualityAssessment }) {
  return (
    <div className="quality-snapshot">
      <dl className="quality-rubric-snapshot">
        {Object.entries(criterionLabels).map(([key, label]) => (
          <div key={key}>
            <dt>{label}</dt>
            <dd>
              {assessment.criteria[key as keyof typeof criterionLabels] ??
                "Chưa chấm"}
            </dd>
          </div>
        ))}
      </dl>
      <p className="muted text-xs">
        Thang tiêu chí 0–2 · Hành vi:{" "}
        {assessment.behavior === "REFUSAL"
          ? "Từ chối"
          : assessment.behavior === "ANSWERED"
            ? "Trả lời đầy đủ"
            : assessment.behavior === "PARTIAL_ANSWER"
              ? "Trả lời một phần"
              : "Chưa xác định"}
      </p>
      {assessment.notes && (
        <p className="quality-preserve-text">{assessment.notes}</p>
      )}
      {assessment.claims.map((claim, index) => (
        <details key={claim.claim_id} className="quality-machine-claim">
          <summary>
            Luận điểm {index + 1}: {claim.claim}
          </summary>
          <blockquote>{claim.answer_quote}</blockquote>
          <span className="badge">{supportLabels[claim.support_status]}</span>
          {claim.reason && (
            <p className="quality-preserve-text">{claim.reason}</p>
          )}
          <p className="muted text-xs">
            {claim.citation_reviewed
              ? "Đã kiểm tra đầy đủ trích dẫn"
              : "Chưa xác nhận đầy đủ trích dẫn"}{" "}
            ·{" "}
            {claim.requires_citation
              ? "Cần trích dẫn"
              : "Không yêu cầu trích dẫn"}
          </p>
          {claim.evidence_quotes.map((quote, at) => (
            <blockquote key={`${quote.chunk_id}:${at}`}>
              <p>{quote.quote}</p>
              <cite>{quote.chunk_id}</cite>
            </blockquote>
          ))}
          {claim.citations.map((citation) => (
            <div key={citation.chunk_id} className="quality-citation-snapshot">
              <code>{citation.chunk_id}</code>
              <p>
                {citation.supports_claim === true
                  ? "Có hỗ trợ"
                  : citation.supports_claim === false
                    ? "Không hỗ trợ"
                    : "Chưa chấm hỗ trợ"}{" "}
                · {citation.reason}
              </p>
              {citation.quote && <blockquote>{citation.quote}</blockquote>}
            </div>
          ))}
        </details>
      ))}
    </div>
  );
}
export function QualityHistory({
  question,
  state,
}: {
  question: QualityQuestion;
  state: AnswerQualityState;
}) {
  const history = state.events.filter(
    (event) => event.question_id === question.question_id,
  );
  const reviewerNames = new Map(
    state.questions.flatMap((item) =>
      item.reviews.map(
        (review) => [review.reviewer_id, review.reviewer_name] as const,
      ),
    ),
  );
  return (
    <>
      <details className="quality-details">
        <summary>
          Bản chấm đã lưu · {question.reviews.length} người đánh giá
        </summary>
        {!question.reviews.length ? (
          <p className="muted text-sm">Chưa có bản chấm của người đánh giá.</p>
        ) : (
          question.reviews.map((review) => (
            <article key={review.reviewer_id} className="quality-history-entry">
              <strong>{review.reviewer_name}</strong>
              <p className="muted text-xs">
                {decisionLabels[review.decision]} ·{" "}
                {displayTime(review.reviewed_at)}
              </p>
              <p className="quality-preserve-text">
                {review.notes || "Không có nhận xét bổ sung."}
              </p>
              <AssessmentSnapshot assessment={review.assessment} />
              <p className="muted text-xs">
                {review.assessment.claims.length} luận điểm ·{" "}
                {review.assessment.claims_complete
                  ? "Đã khai báo đầy đủ luận điểm"
                  : "Chưa xác nhận đủ luận điểm"}
              </p>
            </article>
          ))
        )}
        {!!history.length && (
          <ol className="quality-event-list">
            {history.map((event, index) => (
              <li key={`${event.revision}:${index}`}>
                Phiên bản {event.revision} ·{" "}
                {event.kind === "AI_JUDGE"
                  ? "AI hỗ trợ"
                  : (event.reviewer_name ?? "Người đánh giá")}{" "}
                · {event.decision ? decisionLabels[event.decision] : "Cập nhật"}{" "}
                · {displayTime(event.reviewed_at ?? event.created_at)}
                {event.status && ` · ${event.status}`}
                {event.assessment && (
                  <details>
                    <summary>
                      Xem bản chấm tại phiên bản {event.revision}
                    </summary>
                    {event.notes && <p>{event.notes}</p>}
                    <AssessmentSnapshot assessment={event.assessment} />
                  </details>
                )}
              </li>
            ))}
          </ol>
        )}
      </details>
      <details className="quality-details">
        <summary>
          Đánh giá hỗ trợ bởi AI · {question.ai_assessments.length} lượt
        </summary>
        <p className="muted text-sm">
          Kết quả máy hỗ trợ kiểm tra, chưa được con người phê duyệt. Không tự
          ghi vào điểm chấm của bạn.
        </p>
        {!question.ai_assessments.length && (
          <p className="muted text-sm">Chưa chạy đánh giá AI cho câu này.</p>
        )}
        {question.ai_assessments.map((attempt) => (
          <article key={attempt.id} className="quality-history-entry">
            <strong>
              {attempt.status === "FAILED"
                ? "Đánh giá AI chưa thành công"
                : attempt.status === "PROCESSING"
                  ? "Đánh giá AI đang xử lý"
                  : "Kết quả AI chưa được duyệt"}
            </strong>
            <p className="muted text-xs">{displayTime(attempt.created_at)}</p>
            {attempt.status === "FAILED" && (
              <p role="status">
                Lỗi đánh giá: {attempt.error_type ?? "Chưa ghi nhận loại lỗi"}.
                Không có điểm được suy ra từ lượt thất bại.
              </p>
            )}
            {attempt.result && (
              <>
                <p className="muted text-xs">
                  {attempt.result.provenance.provider ??
                    attempt.result.provenance.provider_name}{" "}
                  ·{" "}
                  {attempt.result.provenance.model ??
                    attempt.result.provenance.model_name}{" "}
                  · Prompt{" "}
                  {attempt.result.provenance.prompt_version ?? "Chưa ghi nhận"}
                  {attempt.result.provenance.latency_ms !== undefined
                    ? ` · ${Math.round(attempt.result.provenance.latency_ms)} ms`
                    : ""}
                </p>
                <AssessmentSnapshot assessment={attempt.result.assessment} />
                <details>
                  <summary>Dấu vết đầu vào và mô hình</summary>
                  <dl className="quality-provenance">
                    <dt>Thời điểm</dt>
                    <dd>
                      {displayTime(attempt.result.provenance.generated_at)}
                    </dd>
                    <dt>Số lần gọi</dt>
                    <dd>
                      {attempt.result.provenance.attempts ?? "Chưa ghi nhận"}
                    </dd>
                    <dt>Chính sách timeout</dt>
                    <dd>
                      {attempt.result.provenance.timeout_policy ??
                        "Chưa ghi nhận"}
                    </dd>
                    <dt>SHA-256 prompt</dt>
                    <dd>
                      <code>
                        {attempt.result.provenance.prompt_sha256 ??
                          "Chưa ghi nhận"}
                      </code>
                    </dd>
                    <dt>SHA-256 đầu vào</dt>
                    <dd>
                      <code>
                        {attempt.result.provenance.input_sha256 ??
                          "Chưa ghi nhận"}
                      </code>
                    </dd>
                  </dl>
                </details>
              </>
            )}
          </article>
        ))}
      </details>
      <details className="quality-details">
        <summary>Mức đồng thuận trong toàn bộ lượt đánh giá</summary>
        {!state.agreement.length ? (
          <p className="muted text-sm">
            Chưa đủ bản chấm trùng câu hỏi để đo đồng thuận.
          </p>
        ) : (
          <ul className="quality-event-list">
            {state.agreement.map((item, index) => (
              <li key={index}>
                {reviewerNames.get(item.reviewer_a ?? "") ??
                  item.reviewer_a ??
                  "Người đánh giá A"}{" "}
                /{" "}
                {reviewerNames.get(item.reviewer_b ?? "") ??
                  item.reviewer_b ??
                  "Người đánh giá B"}{" "}
                ·{" "}
                {criterionLabels[
                  item.criterion as keyof typeof criterionLabels
                ] ??
                  item.criterion ??
                  "Tiêu chí"}{" "}
                · {item.paired_count ?? 0} câu cùng chấm · Kappa:{" "}
                {item.value === null || item.value === undefined
                  ? "Chưa xác định"
                  : item.value.toLocaleString("vi-VN", {
                      maximumFractionDigits: 3,
                    })}
              </li>
            ))}
          </ul>
        )}
      </details>
    </>
  );
}
