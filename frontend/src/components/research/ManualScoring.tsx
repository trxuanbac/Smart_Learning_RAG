import { useEffect, useRef, useState } from "react";
import type {
  ManualScoreRow,
  ResearchResults,
  RubricScore,
  ScoreInput,
} from "../../api/researchApi";
import { Button } from "../ui/Button";
import { ErrorNotice } from "../ui/Feedback";
import { ResearchSourceEvidence } from "./ResearchSourceEvidence";
import { ResearchAnswer } from "./ResearchAnswer";
import { PaperSelect } from "../ui/PaperSelect";
const rubric = [
  {
    key: "correctness_score",
    label: "Độ đúng",
    detail: "Đánh giá mức chính xác và đầy đủ so với tham chiếu.",
  },
  {
    key: "faithfulness_score",
    label: "Bám sát nguồn",
    detail: "Đánh giá câu trả lời có được nguồn hỗ trợ hay không.",
  },
  {
    key: "citation_score",
    label: "Trích dẫn",
    detail: "Đánh giá trích dẫn có đúng và đủ cho nội dung trả lời hay không.",
  },
] as const;
function draftFor(row: ManualScoreRow): Omit<ScoreInput, "expected_revision"> {
  return {
    correctness_score: row.correctness_score,
    faithfulness_score: row.faithfulness_score,
    citation_score: row.citation_score,
    notes: row.notes,
  };
}
export function ManualScoring({
  results,
  onSave,
}: {
  results: ResearchResults;
  onSave: (questionId: string, input: ScoreInput) => Promise<ResearchResults>;
}) {
  const rows = results.manual_scores?.rows ?? [];
  const [index, setIndex] = useState(0);
  const row = rows[index];
  const [draft, setDraft] = useState<Omit<
    ScoreInput,
    "expected_revision"
  > | null>(row ? draftFor(row) : null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const guard = useRef(false);
  useEffect(() => {
    setDraft(row ? draftFor(row) : null);
    setError("");
    setSaved(false);
  }, [row, results.run.id, results.manual_scores?.revision]);
  const generation = results.generation.find(
    (answer) => answer.question_id === row?.question_id,
  );
  if (!row || !draft || !results.manual_scores) return null;
  const dirty = JSON.stringify(draft) !== JSON.stringify(draftFor(row));
  async function save() {
    if (guard.current || !row || !draft || !results.manual_scores) return;
    guard.current = true;
    setPending(true);
    setError("");
    setSaved(false);
    try {
      await onSave(row.question_id, {
        ...draft,
        expected_revision: results.manual_scores.revision,
      });
      setSaved(true);
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : "Không lưu được điểm.",
      );
    } finally {
      guard.current = false;
      setPending(false);
    }
  }
  return (
    <section aria-labelledby="scoring-title" className="research-scoring">
      <div className="row-actions justify-between">
        <h3 id="scoring-title">Chấm điểm thủ công</h3>
        <span className="muted text-xs">
          Câu {index + 1}/{rows.length} · Phiên bản điểm{" "}
          {results.manual_scores.revision}
        </span>
      </div>
      <p className="muted text-sm">
        0 = không đạt · 1 = một phần · 2 = đạt. Ô trống = chưa chấm; mỗi tiêu
        chí có mẫu số riêng.
      </p>
      <div className="research-score-counts">
        {rubric.map(({ key, label }) => (
          <span key={key} className="badge">
            {label}: {rows.filter((item) => item[key] !== null).length}/
            {rows.length} đã chấm
          </span>
        ))}
      </div>
      <div className="row-actions">
        <Button
          variant="outline"
          disabled={pending || dirty || index === 0}
          onClick={() => setIndex(index - 1)}
        >
          Câu trước
        </Button>
        <Button
          variant="outline"
          disabled={pending || dirty || index === rows.length - 1}
          onClick={() => setIndex(index + 1)}
        >
          Câu tiếp
        </Button>
        <span className="muted text-xs">
          {row.question_id}
          {dirty ? " · Lưu điểm trước khi chuyển câu" : ""}
        </span>
      </div>
      {generation?.question && (
        <p className="font-medium text-sm break-words">{generation.question}</p>
      )}
      <div className="form-grid">
        <div>
          <h4 className="text-sm font-medium mb-2">Câu trả lời tham chiếu</h4>
          <p className="research-answer">{row.reference_answer}</p>
        </div>
        <div>
          <h4 className="text-sm font-medium mb-2">Câu trả lời thực tế</h4>
          <ResearchAnswer
            runId={results.run.id}
            content={row.system_answer}
            sources={generation?.sources ?? []}
          />
        </div>
      </div>
      {generation && (
        <ResearchSourceEvidence
          runId={results.run.id}
          sources={generation.sources}
        />
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <fieldset disabled={pending}>
          <div className="research-rubric">
            {rubric.map(({ key, label, detail }) => (
              <label key={key}>
                {label}
                <PaperSelect
                  aria-label={label}
                  value={draft[key] ?? ""}
                  onChange={(event) =>
                    setDraft({
                      ...draft,
                      [key]:
                        event.target.value === ""
                          ? null
                          : (Number(event.target.value) as RubricScore),
                    })
                  }
                >
                  <option value="">Chưa chấm</option>
                  <option value="0">0 — Không đạt</option>
                  <option value="1">1 — Một phần</option>
                  <option value="2">2 — Đạt</option>
                </PaperSelect>
                <span className="muted text-xs">{detail}</span>
              </label>
            ))}
          </div>
          <label>
            Ghi chú chấm điểm
            <textarea
              rows={3}
              value={draft.notes}
              onChange={(event) =>
                setDraft({ ...draft, notes: event.target.value })
              }
            />
          </label>
          {error && <ErrorNotice message={error} />}
          {saved && (
            <p role="status" className="success-notice">
              Đã lưu điểm.
            </p>
          )}
          <div>
            <Button type="submit" disabled={pending || !dirty}>
              {pending ? "Đang lưu…" : "Lưu điểm"}
            </Button>
          </div>
        </fieldset>
      </form>
    </section>
  );
}
