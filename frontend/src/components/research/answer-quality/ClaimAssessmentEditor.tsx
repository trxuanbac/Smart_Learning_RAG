import { Plus, Trash2 } from "lucide-react";
import type {
  ClaimAssessment,
  ClaimSupport,
} from "../../../api/answerQualityApi";
import type { ResearchSource } from "../../../api/researchApi";
import { Button } from "../../ui/Button";
import { supportLabels } from "./qualityForm";
import { PaperSelect } from "../../ui/PaperSelect";

/** Human evidence annotations always select from the frozen response's source list. */
export function ClaimAssessmentEditor({
  claim,
  index,
  sources,
  disabled,
  onChange,
  onRemove,
}: {
  claim: ClaimAssessment;
  index: number;
  sources: ResearchSource[];
  disabled: boolean;
  onChange: (next: ClaimAssessment) => void;
  onRemove: () => void;
}) {
  const prefix = `Luận điểm ${index + 1}`;
  return (
    <fieldset className="quality-claim-editor" disabled={disabled}>
      <legend>{prefix}</legend>
      <div className="quality-claim-heading">
        <span>Mã: {claim.claim_id}</span>
        <Button
          variant="ghost"
          aria-label={`Xóa ${prefix.toLowerCase()}`}
          onClick={onRemove}
        >
          <Trash2 size={15} aria-hidden="true" />
        </Button>
      </div>
      <label>
        Nội dung luận điểm
        <textarea
          aria-label={`${prefix}: nội dung`}
          value={claim.claim}
          maxLength={10000}
          onChange={(event) =>
            onChange({ ...claim, claim: event.target.value })
          }
        />
      </label>
      <label>
        Trích nguyên văn từ câu trả lời
        <textarea
          aria-label={`${prefix}: đoạn trả lời`}
          value={claim.answer_quote}
          maxLength={10000}
          onChange={(event) =>
            onChange({ ...claim, answer_quote: event.target.value })
          }
        />
      </label>
      <details className="quality-offsets">
        <summary>Vị trí đoạn lặp lại trong câu trả lời</summary>
        <p className="muted text-xs">
          Chỉ cần điền khi đoạn nguyên văn xuất hiện nhiều lần; vị trí tính từ
          ký tự 0 trong câu trả lời gốc.
        </p>
        <div className="quality-criteria-grid">
          <label>
            Bắt đầu
            <input
              type="number"
              aria-label={`${prefix}: vị trí bắt đầu`}
              min={0}
              value={claim.answer_start ?? ""}
              onChange={(event) =>
                onChange({
                  ...claim,
                  answer_start: event.currentTarget.value
                    ? event.currentTarget.valueAsNumber
                    : null,
                })
              }
            />
          </label>
          <label>
            Kết thúc
            <input
              type="number"
              aria-label={`${prefix}: vị trí kết thúc`}
              min={1}
              value={claim.answer_end ?? ""}
              onChange={(event) =>
                onChange({
                  ...claim,
                  answer_end: event.currentTarget.value
                    ? event.currentTarget.valueAsNumber
                    : null,
                })
              }
            />
          </label>
        </div>
      </details>
      <label>
        Lý do đánh giá luận điểm
        <textarea
          aria-label={`${prefix}: lý do`}
          value={claim.reason}
          maxLength={3000}
          onChange={(event) =>
            onChange({ ...claim, reason: event.target.value })
          }
        />
      </label>
      <label>
        Mức hỗ trợ
        <PaperSelect
          aria-label={`${prefix}: mức hỗ trợ`}
          value={claim.support_status}
          onChange={(event) =>
            onChange({
              ...claim,
              support_status: event.target.value as ClaimSupport,
            })
          }
        >
          {Object.entries(supportLabels).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </PaperSelect>
      </label>
      <label className="quality-check">
        <input
          type="checkbox"
          checked={claim.requires_citation}
          onChange={(event) =>
            onChange({ ...claim, requires_citation: event.target.checked })
          }
        />
        Luận điểm cần trích dẫn
      </label>
      <div className="quality-inline-heading">
        <h5>Bằng chứng nguyên văn</h5>
        <Button
          variant="ghost"
          disabled={!sources.length}
          onClick={() =>
            onChange({
              ...claim,
              evidence_quotes: [
                ...claim.evidence_quotes,
                { chunk_id: sources[0].chunk_id, quote: "" },
              ],
            })
          }
        >
          <Plus size={15} aria-hidden="true" />
          Thêm bằng chứng
        </Button>
      </div>
      {claim.evidence_quotes.map((evidence, evidenceIndex) => (
        <div className="quality-evidence-entry" key={evidenceIndex}>
          <label>
            Nguồn
            <PaperSelect
              aria-label={`${prefix}: nguồn bằng chứng ${evidenceIndex + 1}`}
              value={evidence.chunk_id}
              onChange={(event) =>
                onChange({
                  ...claim,
                  evidence_quotes: claim.evidence_quotes.map((item, at) =>
                    at === evidenceIndex
                      ? { chunk_id: event.target.value, quote: "" }
                      : item,
                  ),
                })
              }
            >
              {sources.map((source) => (
                <option key={source.chunk_id} value={source.chunk_id}>
                  {source.document_name} · Vị trí {source.page_number} ·{" "}
                  {source.chunk_id}
                </option>
              ))}
            </PaperSelect>
          </label>
          <label>
            Trích nguyên văn từ nguồn
            <textarea
              aria-label={`${prefix}: trích bằng chứng ${evidenceIndex + 1}`}
              value={evidence.quote}
              maxLength={20000}
              onChange={(event) =>
                onChange({
                  ...claim,
                  evidence_quotes: claim.evidence_quotes.map((item, at) =>
                    at === evidenceIndex
                      ? { ...item, quote: event.target.value }
                      : item,
                  ),
                })
              }
            />
          </label>
          <Button
            variant="ghost"
            onClick={() =>
              onChange({
                ...claim,
                evidence_quotes: claim.evidence_quotes.filter(
                  (_, at) => at !== evidenceIndex,
                ),
              })
            }
          >
            Bỏ bằng chứng {evidenceIndex + 1}
          </Button>
        </div>
      ))}
      <div className="quality-inline-heading">
        <h5>Kiểm tra trích dẫn</h5>
        <Button
          variant="ghost"
          disabled={!sources.length}
          onClick={() =>
            onChange({
              ...claim,
              citations: [
                ...claim.citations,
                {
                  chunk_id: sources[0].chunk_id,
                  supports_claim: null,
                  reason: "",
                  quote: null,
                },
              ],
            })
          }
        >
          <Plus size={15} aria-hidden="true" />
          Thêm trích dẫn
        </Button>
      </div>
      {claim.citations.map((citation, citationIndex) => (
        <div className="quality-evidence-entry" key={citationIndex}>
          <label>
            Nguồn trích dẫn
            <PaperSelect
              aria-label={`${prefix}: nguồn trích dẫn ${citationIndex + 1}`}
              value={citation.chunk_id}
              onChange={(event) =>
                onChange({
                  ...claim,
                  citations: claim.citations.map((item, at) =>
                    at === citationIndex
                      ? {
                          ...item,
                          chunk_id: event.target.value,
                          quote: null,
                          supports_claim: null,
                        }
                      : item,
                  ),
                })
              }
            >
              {sources.map((source) => (
                <option key={source.chunk_id} value={source.chunk_id}>
                  {source.document_name} · Vị trí {source.page_number} ·{" "}
                  {source.chunk_id}
                </option>
              ))}
            </PaperSelect>
          </label>
          <label>
            Hỗ trợ luận điểm
            <PaperSelect
              aria-label={`${prefix}: kết luận trích dẫn ${citationIndex + 1}`}
              value={
                citation.supports_claim === null
                  ? ""
                  : String(citation.supports_claim)
              }
              onChange={(event) =>
                onChange({
                  ...claim,
                  citations: claim.citations.map((item, at) =>
                    at === citationIndex
                      ? {
                          ...item,
                          supports_claim:
                            event.target.value === ""
                              ? null
                              : event.target.value === "true",
                        }
                      : item,
                  ),
                })
              }
            >
              <option value="">Chưa kiểm tra</option>
              <option value="true">Có hỗ trợ</option>
              <option value="false">Không hỗ trợ</option>
            </PaperSelect>
          </label>
          <label>
            Lý do
            <textarea
              aria-label={`${prefix}: lý do trích dẫn ${citationIndex + 1}`}
              value={citation.reason}
              maxLength={3000}
              onChange={(event) =>
                onChange({
                  ...claim,
                  citations: claim.citations.map((item, at) =>
                    at === citationIndex
                      ? { ...item, reason: event.target.value }
                      : item,
                  ),
                })
              }
            />
          </label>
          <label>
            Đoạn hỗ trợ trong nguồn (nếu có)
            <textarea
              aria-label={`${prefix}: đoạn hỗ trợ trích dẫn ${citationIndex + 1}`}
              value={citation.quote ?? ""}
              maxLength={20000}
              onChange={(event) =>
                onChange({
                  ...claim,
                  citations: claim.citations.map((item, at) =>
                    at === citationIndex
                      ? { ...item, quote: event.target.value || null }
                      : item,
                  ),
                })
              }
            />
          </label>
          <Button
            variant="ghost"
            onClick={() =>
              onChange({
                ...claim,
                citations: claim.citations.filter(
                  (_, at) => at !== citationIndex,
                ),
              })
            }
          >
            Bỏ trích dẫn {citationIndex + 1}
          </Button>
        </div>
      ))}
      <label className="quality-check">
        <input
          type="checkbox"
          checked={claim.citation_reviewed}
          onChange={(event) =>
            onChange({ ...claim, citation_reviewed: event.target.checked })
          }
        />
        Đã kiểm tra đầy đủ trích dẫn của luận điểm
      </label>
    </fieldset>
  );
}
