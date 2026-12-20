import { Plus, Save } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import type {
  AnswerBehavior,
  QualityAssessment,
  QualityQuestion,
  QualityReviewInput,
  QualityScore,
  ReviewDecision,
} from "../../../api/answerQualityApi";
import { Button } from "../../ui/Button";
import { ErrorNotice } from "../../ui/Feedback";
import { ClaimAssessmentEditor } from "./ClaimAssessmentEditor";
import {
  assessmentError,
  blankAssessment,
  blankClaim,
  criterionLabels,
} from "./qualityForm";
import { PaperSelect } from "../../ui/PaperSelect";

type Draft = Omit<QualityReviewInput, "expected_revision">;
function initialDraft(question: QualityQuestion, reviewerId: string): Draft {
  const own = question.reviews.find(
    (review) => review.reviewer_id === reviewerId,
  );
  return {
    assessment: own ? structuredClone(own.assessment) : blankAssessment(),
    decision: own?.decision ?? "DRAFT",
    verified_against_sources: own?.verified_against_sources ?? false,
    notes: own?.notes ?? "",
  };
}

/** Review ownership and provenance are assigned by the server, never edited here. */
export function QualityReviewForm({
  question,
  reviewerId,
  busy,
  onSave,
  onDirtyChange,
}: {
  question: QualityQuestion;
  reviewerId: string;
  busy: boolean;
  onSave: (input: Draft) => Promise<void>;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const [original] = useState(() => initialDraft(question, reviewerId));
  const [draft, setDraft] = useState<Draft>(() => structuredClone(original));
  const [error, setError] = useState("");
  const sequence = useRef(
    Math.max(0, ...draft.assessment.claims.map((_, index) => index + 1)),
  );
  function change(next: Draft) {
    setDraft(next);
    setError("");
    onDirtyChange(JSON.stringify(next) !== JSON.stringify(original));
  }
  function assessment(next: QualityAssessment) {
    change({ ...draft, assessment: next });
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const invalid = assessmentError(question, draft.assessment);
    if (invalid) {
      setError(invalid);
      return;
    }
    if (draft.decision === "APPROVED" && !draft.verified_against_sources) {
      setError("Hãy đối chiếu tài liệu nguồn trước khi duyệt bản chấm.");
      return;
    }
    if (draft.decision === "NEEDS_REVISION" && !draft.notes.trim()) {
      setError("Hãy ghi rõ nội dung cần sửa.");
      return;
    }
    if (
      draft.decision === "APPROVED" &&
      !draft.assessment.claims.length &&
      !Object.values(draft.assessment.criteria).some((value) => value !== null)
    ) {
      setError(
        "Bản chấm được duyệt cần ít nhất một luận điểm hoặc tiêu chí đã chấm.",
      );
      return;
    }
    const prepared = {
      ...draft,
      assessment: {
        ...draft.assessment,
        claims: draft.assessment.claims.map((claim) => ({
          ...claim,
          evidence_ids: [
            ...new Set(claim.evidence_quotes.map((quote) => quote.chunk_id)),
          ],
        })),
      },
    };
    try {
      await onSave(prepared);
      onDirtyChange(false);
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : "Không lưu được bản chấm.",
      );
    }
  }
  return (
    <form
      className="quality-review-form"
      onSubmit={(event) => void submit(event)}
    >
      <h4>Bản chấm của bạn</h4>
      <p className="muted text-xs">
        0 = không đạt · 1 = một phần · 2 = đạt. Để trống khi chưa đánh giá.
        Duyệt bản chấm không có nghĩa câu trả lời được chấm là đúng.
      </p>
      <fieldset disabled={busy}>
        <legend className="sr-only">Tiêu chí đánh giá</legend>
        <div className="quality-criteria-grid">
          {Object.entries(criterionLabels).map(([key, label]) => (
            <label key={key}>
              {label}
              <PaperSelect
                aria-label={`Chất lượng: ${label}`}
                value={
                  draft.assessment.criteria[
                    key as keyof typeof criterionLabels
                  ] ?? ""
                }
                onChange={(event) =>
                  assessment({
                    ...draft.assessment,
                    criteria: {
                      ...draft.assessment.criteria,
                      [key]:
                        event.target.value === ""
                          ? null
                          : (Number(event.target.value) as QualityScore),
                    },
                  })
                }
              >
                <option value="">Chưa chấm</option>
                <option value="0">0 — Không đạt</option>
                <option value="1">1 — Một phần</option>
                <option value="2">2 — Đạt</option>
              </PaperSelect>
            </label>
          ))}
        </div>
        <label>
          Kết quả trả lời
          <PaperSelect
            aria-label="Kết quả trả lời"
            value={draft.assessment.behavior ?? ""}
            onChange={(event) =>
              assessment({
                ...draft.assessment,
                behavior: (event.target.value || null) as AnswerBehavior | null,
              })
            }
          >
            <option value="">Chưa xác định</option>
            <option value="ANSWERED">Trả lời đầy đủ</option>
            <option value="PARTIAL_ANSWER">Trả lời một phần</option>
            <option value="REFUSAL">Từ chối</option>
          </PaperSelect>
        </label>
        <div className="quality-inline-heading">
          <h4>Luận điểm và bằng chứng</h4>
          <Button
            variant="outline"
            onClick={() => {
              do {
                sequence.current += 1;
              } while (
                draft.assessment.claims.some(
                  (claim) => claim.claim_id === `claim-${sequence.current}`,
                )
              );
              assessment({
                ...draft.assessment,
                claims: [
                  ...draft.assessment.claims,
                  blankClaim(sequence.current),
                ],
              });
            }}
          >
            <Plus size={16} aria-hidden="true" />
            Thêm luận điểm
          </Button>
        </div>
        {!draft.assessment.claims.length && (
          <p className="muted text-sm">
            Chưa có luận điểm được đánh giá. Điểm trích dẫn không được suy ra từ
            số nguồn trả về.
          </p>
        )}
        {draft.assessment.claims.map((claim, index) => (
          <ClaimAssessmentEditor
            key={claim.claim_id}
            claim={claim}
            index={index}
            sources={question.sources}
            disabled={busy}
            onChange={(next) =>
              assessment({
                ...draft.assessment,
                claims: draft.assessment.claims.map((item, at) =>
                  at === index ? next : item,
                ),
              })
            }
            onRemove={() =>
              assessment({
                ...draft.assessment,
                claims: draft.assessment.claims.filter((_, at) => at !== index),
              })
            }
          />
        ))}
        <label className="quality-check">
          <input
            type="checkbox"
            checked={draft.assessment.claims_complete}
            onChange={(event) =>
              assessment({
                ...draft.assessment,
                claims_complete: event.target.checked,
              })
            }
          />
          Đã liệt kê đủ luận điểm cần đánh giá
        </label>
        <label>
          Nhận xét
          <textarea
            aria-label="Nhận xét bản chấm"
            value={draft.notes}
            maxLength={5000}
            onChange={(event) =>
              change({ ...draft, notes: event.target.value })
            }
          />
        </label>
        <label>
          Trạng thái bản chấm
          <PaperSelect
            aria-label="Trạng thái bản chấm"
            value={draft.decision}
            onChange={(event) =>
              change({
                ...draft,
                decision: event.target.value as ReviewDecision,
              })
            }
          >
            <option value="DRAFT">Bản nháp</option>
            <option value="APPROVED">Duyệt bản chấm</option>
            <option value="NEEDS_REVISION">Cần sửa bản chấm</option>
          </PaperSelect>
        </label>
        <label className="quality-check">
          <input
            type="checkbox"
            checked={draft.verified_against_sources}
            onChange={(event) =>
              change({
                ...draft,
                verified_against_sources: event.target.checked,
              })
            }
          />
          Tôi đã đối chiếu câu trả lời, luận điểm và bằng chứng với tài liệu
          nguồn
        </label>
      </fieldset>
      {error && <ErrorNotice message={error} />}
      <div className="row-actions">
        <Button type="submit" disabled={busy}>
          <Save size={16} aria-hidden="true" />
          {busy ? "Đang lưu…" : "Lưu bản chấm chất lượng"}
        </Button>
        <Button
          variant="ghost"
          disabled={busy}
          onClick={() => change(structuredClone(original))}
        >
          Bỏ thay đổi
        </Button>
      </div>
    </form>
  );
}
