import { useRef, useState } from "react";
import type { ResearchDataset, ResearchDocument } from "../../api/researchApi";
import { Button } from "../ui/Button";
import { documentLabel } from "./ResearchDatasetEditor";
import { formatBytes } from "../../utils/format";
import { PaperSelect } from "../ui/PaperSelect";
export function ResearchDatasetWorkspace({
  datasets,
  dataset,
  documents,
  disabled,
  dirty,
  onSelect,
  onCreate,
}: {
  datasets: ResearchDataset[];
  dataset: ResearchDataset | null;
  documents: ResearchDocument[];
  disabled: boolean;
  dirty: boolean;
  onSelect: (id: string) => void;
  onCreate: (input: { name: string; document_ids: string[] }) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [ids, setIds] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const guard = useRef(false);
  async function create() {
    if (guard.current || !name.trim() || !ids.length) return;
    guard.current = true;
    setPending(true);
    setError("");
    try {
      await onCreate({ name: name.trim(), document_ids: ids });
      setName("");
      setIds([]);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Không tạo được bộ dữ liệu.",
      );
    } finally {
      guard.current = false;
      setPending(false);
    }
  }
  return (
    <section className="panel research-section" aria-labelledby="dataset-title">
      <div className="section-header">
        <h2 id="dataset-title">1. Bộ dữ liệu & tài liệu nguồn</h2>
        <span className="badge">Chỉ quản trị viên</span>
      </div>
      <div className="research-content">
        <label>
          Bộ dữ liệu
          <PaperSelect
            value={dataset?.id ?? ""}
            disabled={disabled || pending || dirty}
            onChange={(event) => onSelect(event.target.value)}
          >
            <option value="">Chọn bộ dữ liệu</option>
            {datasets.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} · v{item.revision} · {item.questions.length} câu
              </option>
            ))}
          </PaperSelect>
        </label>
        {dirty && (
          <p className="muted text-xs">
            Lưu hoặc hoàn tác câu hỏi trước khi đổi bộ dữ liệu.
          </p>
        )}
        {dataset && (
          <div>
            <p className="text-sm font-medium">
              Tài liệu đã chọn: {dataset.document_ids.length}
            </p>
            <ul className="research-corpus">
              {dataset.document_ids.map((id) => {
                const document = documents.find((item) => item.id === id);
                return (
                  <li key={id} className="break-words">
                    {document
                      ? documentLabel(document)
                      : `Tài liệu không còn READY hoặc đã xóa · ${id}`}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        <details open={!datasets.length || undefined}>
          <summary className="text-link text-sm cursor-pointer">
            Tạo bộ dữ liệu mới
          </summary>
          <form
            className="mt-4"
            onSubmit={(event) => {
              event.preventDefault();
              void create();
            }}
          >
            <fieldset disabled={disabled || pending || dirty}>
              <label>
                Tên bộ dữ liệu
                <input
                  required
                  maxLength={200}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
              </label>
              <div>
                <p className="text-sm font-medium mb-2">
                  Chọn các PDF đã xử lý xong (READY)
                </p>
                {documents.length ? (
                  <div className="research-document-list">
                    {documents.map((document) => (
                      <label
                        key={document.id}
                        className="research-document-option"
                      >
                        <input
                          type="checkbox"
                          checked={ids.includes(document.id)}
                          onChange={(event) =>
                            setIds(
                              event.target.checked
                                ? [...ids, document.id]
                                : ids.filter((id) => id !== document.id),
                            )
                          }
                        />
                        <span className="min-w-0 break-words">
                          {documentLabel(document)}
                          <span className="muted text-xs block mt-1">
                            {document.page_count} trang ·{" "}
                            {formatBytes(document.file_size)} · Người tải{" "}
                            {document.uploader_id.slice(0, 8)}
                          </span>
                        </span>
                      </label>
                    ))}
                  </div>
                ) : (
                  <p className="muted text-sm">
                    Chưa có PDF sẵn sàng. Tải tài liệu tại mục Tài liệu và đợi
                    xử lý xong, sau đó tải lại danh sách.
                  </p>
                )}
              </div>
              {error && (
                <p role="alert" className="error-notice">
                  {error}
                </p>
              )}
              <div>
                <Button
                  type="submit"
                  disabled={!name.trim() || !ids.length || pending}
                >
                  {pending ? "Đang tạo…" : "Tạo bộ dữ liệu"}
                </Button>
              </div>
            </fieldset>
          </form>
        </details>
      </div>
    </section>
  );
}
