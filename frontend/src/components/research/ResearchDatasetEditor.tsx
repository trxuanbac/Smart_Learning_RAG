import { useEffect, useState } from "react";
import type {
  ResearchDataset,
  ResearchDocument,
  ResearchQuestion,
} from "../../api/researchApi";
import { Button } from "../ui/Button";
import { EmptyState } from "../ui/Feedback";
import { PaperSelect } from "../ui/PaperSelect";

const questionTypes = [
  "FACTUAL",
  "DEFINITION",
  "COMPARISON",
  "SYNTHESIS",
  "OUT_OF_SCOPE",
];
const typeLabels: Record<string, string> = {
  FACTUAL: "Sự kiện",
  DEFINITION: "Định nghĩa",
  COMPARISON: "So sánh",
  SYNTHESIS: "Tổng hợp",
  OUT_OF_SCOPE: "Ngoài phạm vi",
};
export function documentLabel(document: ResearchDocument) {
  return `${document.file_name} · ${document.subject_name ?? "Không gắn môn"} · ${document.visibility} · ${document.id.slice(0, 8)}`;
}
interface Props {
  dataset: ResearchDataset;
  documents: ResearchDocument[];
  busy: boolean;
  onSave: (questions: ResearchQuestion[], revision: number) => Promise<void>;
  onImport: (file: File, revision: number) => Promise<void>;
  onValidate: () => Promise<void>;
  onDownload: () => Promise<void>;
  onDownloadXlsx?: () => Promise<void>;
  onDirtyChange?: (dirty: boolean) => void;
}
export function ResearchDatasetEditor({
  dataset,
  documents,
  busy,
  onSave,
  onImport,
  onValidate,
  onDownload,
  onDownloadXlsx,
  onDirtyChange,
}: Props) {
  const [questions, setQuestions] = useState(dataset.questions);
  const [index, setIndex] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [localError, setLocalError] = useState("");
  const dirty = JSON.stringify(questions) !== JSON.stringify(dataset.questions);
  const disabled = busy || saving;
  useEffect(() => {
    setQuestions(dataset.questions);
    setIndex(0);
    setLocalError("");
  }, [dataset.id, dataset.revision, dataset.questions]);
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);
  const selected = questions[index];
  function update(input: Partial<ResearchQuestion>) {
    setQuestions((current) =>
      current.map((question, row) =>
        row === index ? { ...question, ...input } : question,
      ),
    );
  }
  async function act(action: () => Promise<void>) {
    if (saving) return;
    setSaving(true);
    setLocalError("");
    try {
      await action();
    } catch (failure) {
      setLocalError(
        failure instanceof Error ? failure.message : "Không lưu được dữ liệu.",
      );
    } finally {
      setSaving(false);
    }
  }
  return (
    <section
      className="panel research-section"
      aria-labelledby="questions-title"
    >
      <div className="section-header flex-wrap">
        <div>
          <h2 id="questions-title">2. Câu hỏi & kiểm tra dữ liệu</h2>
          <p className="muted text-xs mt-1">
            Phiên bản {dataset.revision} · {questions.length} câu hỏi
            {dirty ? " · Có thay đổi chưa lưu" : ""}
          </p>
        </div>
        <div className="row-actions">
          <Button
            variant="outline"
            disabled={disabled}
            onClick={() => void act(onDownload)}
          >
            Tải CSV chuẩn
          </Button>
          {onDownloadXlsx && (
            <Button
              variant="outline"
              disabled={disabled}
              onClick={() => void act(onDownloadXlsx)}
            >
              Tải XLSX chuẩn
            </Button>
          )}
        </div>
      </div>
      <div className="research-content">
        <form
          className="research-import"
          onSubmit={(event) => {
            event.preventDefault();
            if (file) void act(() => onImport(file, dataset.revision));
          }}
        >
          <label>
            Nhập CSV/XLSX tám cột
            <input
              type="file"
              accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              disabled={disabled}
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            />
          </label>
          <Button
            type="submit"
            variant="outline"
            disabled={disabled || !file || dirty}
          >
            Nhập câu hỏi
          </Button>
          <p className="muted text-xs">
            CSV/XLSX thay thế các câu hỏi đã lưu. Lưu thay đổi trước khi nhập;
            các dòng sai được giữ lại để sửa. XLSX dùng một worksheet, tám cột
            chính thức và không chứa công thức.
          </p>
        </form>
        {localError && (
          <p role="alert" className="error-notice">
            {localError}
          </p>
        )}
        {questions.length ? (
          <>
            <label>
              Chọn câu hỏi
              <PaperSelect
                value={index}
                disabled={disabled}
                onChange={(event) => setIndex(Number(event.target.value))}
              >
                {questions.map((question, row) => (
                  <option key={row} value={row}>
                    {row + 1}. {question.question_id || "Chưa có mã"} —{" "}
                    {question.question.slice(0, 90)}
                  </option>
                ))}
              </PaperSelect>
            </label>
            {selected && (
              <fieldset disabled={disabled} className="research-editor">
                <label>
                  Mã câu hỏi {index + 1}
                  <input
                    value={selected.question_id}
                    onChange={(event) =>
                      update({ question_id: event.target.value })
                    }
                  />
                </label>
                <label>
                  Loại câu hỏi {index + 1}
                  <PaperSelect
                    value={selected.question_type}
                    onChange={(event) =>
                      update({ question_type: event.target.value })
                    }
                  >
                    {!questionTypes.includes(selected.question_type) && (
                      <option value={selected.question_type}>
                        {selected.question_type || "Chọn loại"}
                      </option>
                    )}
                    {questionTypes.map((type) => (
                      <option key={type} value={type}>
                        {typeLabels[type]} ({type})
                      </option>
                    ))}
                  </PaperSelect>
                </label>
                <label className="research-wide">
                  Câu hỏi {index + 1}
                  <textarea
                    rows={3}
                    value={selected.question}
                    onChange={(event) =>
                      update({ question: event.target.value })
                    }
                  />
                </label>
                <label className="research-wide">
                  Câu trả lời tham chiếu {index + 1}
                  <textarea
                    rows={4}
                    value={selected.reference_answer}
                    onChange={(event) =>
                      update({ reference_answer: event.target.value })
                    }
                  />
                </label>
                <label className="research-wide">
                  Nguồn câu hỏi {index + 1}
                  <PaperSelect
                    value={selected.expected_document_id ?? ""}
                    onChange={(event) => {
                      const source = documents.find(
                        (document) => document.id === event.target.value,
                      );
                      update({
                        expected_document_id: source?.id ?? "",
                        expected_document_name: source?.file_name ?? "",
                      });
                    }}
                  >
                    <option value="">Không có nguồn (câu ngoài phạm vi)</option>
                    {selected.expected_document_id &&
                      !documents.some(
                        (document) =>
                          document.id === selected.expected_document_id,
                      ) && (
                        <option value={selected.expected_document_id}>
                          Nguồn không còn sẵn có:{" "}
                          {selected.expected_document_name ??
                            selected.expected_document_id}
                        </option>
                      )}
                    {documents
                      .filter((document) =>
                        dataset.document_ids.includes(document.id),
                      )
                      .map((document) => (
                        <option key={document.id} value={document.id}>
                          {documentLabel(document)}
                        </option>
                      ))}
                  </PaperSelect>
                </label>
                <label>
                  ID tài liệu {index + 1}
                  <input value={selected.expected_document_id ?? ""} readOnly />
                  <span className="muted text-xs">
                    Tự điền theo tài liệu nguồn đã chọn.
                  </span>
                </label>
                <label>
                  Tên tài liệu {index + 1}
                  <input
                    value={selected.expected_document_name ?? ""}
                    readOnly
                  />
                </label>
                <label>
                  Trang gốc {index + 1}
                  <input
                    inputMode="numeric"
                    value={selected.expected_page_number ?? ""}
                    onChange={(event) =>
                      update({ expected_page_number: event.target.value })
                    }
                  />
                  <span className="muted text-xs">
                    Trang PDF tính từ 1; để trống nếu ngoài phạm vi.
                  </span>
                </label>
                <label className="research-wide">
                  Ghi chú câu hỏi {index + 1}
                  <textarea
                    rows={2}
                    value={selected.notes}
                    onChange={(event) => update({ notes: event.target.value })}
                  />
                </label>
              </fieldset>
            )}
          </>
        ) : (
          <EmptyState
            title="Chưa có câu hỏi"
            description="Nhập CSV/XLSX hoặc thêm câu hỏi. Hãy dùng câu trả lời và trang tham chiếu đã kiểm chứng."
          />
        )}
        <div className="row-actions">
          <Button
            variant="outline"
            disabled={disabled}
            onClick={() => {
              const next = [
                ...questions,
                {
                  question_id: "",
                  question: "",
                  reference_answer: "",
                  expected_document_id: "",
                  expected_document_name: "",
                  expected_page_number: "",
                  question_type: "FACTUAL",
                  notes: "",
                },
              ];
              setQuestions(next);
              setIndex(next.length - 1);
            }}
          >
            Thêm câu hỏi
          </Button>
          <Button
            variant="danger"
            disabled={disabled || !selected}
            onClick={() => {
              setQuestions(questions.filter((_, row) => row !== index));
              setIndex(Math.max(0, index - 1));
            }}
          >
            Xóa câu hỏi
          </Button>
          <Button
            variant="ghost"
            disabled={disabled || !dirty}
            onClick={() => {
              setQuestions(dataset.questions);
              setIndex(0);
            }}
          >
            Hoàn tác thay đổi
          </Button>
          <Button
            disabled={disabled || !dirty}
            onClick={() => void act(() => onSave(questions, dataset.revision))}
          >
            {saving ? "Đang xử lý…" : "Lưu câu hỏi"}
          </Button>
          <Button
            variant="outline"
            disabled={disabled || dirty || !questions.length}
            onClick={() => void act(onValidate)}
          >
            Kiểm tra dữ liệu
          </Button>
        </div>
        <div className="research-validation" aria-live="polite">
          <p
            className={`badge ${dataset.validation.valid && !dirty ? "status-ready" : "status-processing"}`}
          >
            {dirty
              ? "Cần lưu và kiểm tra lại"
              : dataset.validation.valid
                ? "Dữ liệu hợp lệ"
                : "Dữ liệu chưa hợp lệ"}
          </p>
          <p className="muted text-sm mt-2">
            Đã lưu: {dataset.validation.valid_rows} dòng hợp lệ ·{" "}
            {dataset.validation.invalid_rows} dòng lỗi.{" "}
            {Object.entries(dataset.validation.question_type_counts)
              .map(([type, count]) => `${typeLabels[type] ?? type}: ${count}`)
              .join(" · ")}
          </p>
          {!!dataset.validation.errors.length && (
            <div className="table-scroll mt-3">
              <table>
                <caption className="sr-only">
                  Lỗi kiểm tra dữ liệu đã lưu
                </caption>
                <thead>
                  <tr>
                    <th>Dòng</th>
                    <th>Mã câu hỏi</th>
                    <th>Trường</th>
                    <th>Lỗi</th>
                  </tr>
                </thead>
                <tbody>
                  {dataset.validation.errors.map((error, row) => (
                    <tr key={row}>
                      <td>{error.row ?? "Toàn bộ"}</td>
                      <td>{error.question_id ?? "—"}</td>
                      <td>{error.field ?? "Bộ dữ liệu"}</td>
                      <td className="research-error-cell">{error.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
