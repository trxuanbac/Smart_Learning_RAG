import { useId, useState } from "react";
import type { FormEvent } from "react";
import { UploadIcon } from "./icons/TopicIcons";
import type {
  Document,
  DocumentVisibility,
  Subject,
  UserRole,
} from "../types/domain";
import { Button } from "./ui/Button";
import { ErrorNotice } from "./ui/Feedback";
import { visibilityLabel } from "./DocumentStatus";
import { useDocumentUploadQueue } from "../hooks/useDocumentUploadQueue";
import { UploadQueue } from "./UploadQueue";
import "./upload-documents.css";
import { PaperSelect } from "./ui/PaperSelect";
export function UploadDocumentForm({
  role,
  subjects,
  onUploaded,
  onCancel,
  onPendingChange,
  defaultVisibility = "PRIVATE",
  defaultSubjectId = "",
  teachingSubjectIds = [],
}: {
  role: UserRole;
  subjects: Subject[];
  onUploaded: (document: Document) => void;
  onCancel: () => void;
  onPendingChange?: (pending: boolean) => void;
  /** Lecturers share with a class by default; learners only upload privately. */
  defaultVisibility?: DocumentVisibility;
  defaultSubjectId?: string;
  /** Subjects the lecturer teaches, listed first in the subject menu. */
  teachingSubjectIds?: string[];
}) {
  const [visibility, setVisibility] =
    useState<DocumentVisibility>(defaultVisibility);
  const [subjectId, setSubjectId] = useState(defaultSubjectId);
  const teaching = subjects.filter((subject) =>
    teachingSubjectIds.includes(subject.id),
  );
  const others = subjects.filter(
    (subject) => !teachingSubjectIds.includes(subject.id),
  );
  const [dragging, setDragging] = useState(false);
  const formatsId = useId();
  const queue = useDocumentUploadQueue(onUploaded, onPendingChange);
  const { items, pending, error } = queue;
  const accepted = items.filter((item) => item.status === "ACCEPTED").length;
  const reused = items.filter(
    (item) => item.status === "ACCEPTED" && item.reused,
  ).length;
  const waiting = items.filter(
    (item) => item.status === "QUEUED" || item.status === "FAILED",
  );
  const failed = items.filter((item) => item.status === "FAILED").length;
  const uncertain = items.filter((item) => item.status === "UNKNOWN").length;
  const scopeLocked = pending || accepted > 0 || uncertain > 0;
  const allowed: DocumentVisibility[] =
    role === "ADMIN"
      ? ["PRIVATE", "SUBJECT", "PUBLIC"]
      : role === "LECTURER"
        ? ["PRIVATE", "SUBJECT"]
        : ["PRIVATE"];
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await queue.upload(
      visibility,
      visibility === "PRIVATE" ? undefined : subjectId || undefined,
    );
  }
  return (
    <section className="panel upload-panel">
      <div className="section-header upload-head">
        <span className="upload-head-icon" aria-hidden="true">
          <UploadIcon size={22} />
        </span>
        <div>
          <h2>Tải tài liệu lên</h2>
          <p className="muted text-xs mt-1">
            Chọn nhiều tệp PDF hoặc Word trong một đợt. Mỗi tệp được lưu và xử
            lý riêng; bạn có thể theo dõi tiến độ trong danh sách tài liệu.
          </p>
        </div>
      </div>
      <form onSubmit={submit} className="p-5" aria-label="Tải tài liệu lên">
        {error && <ErrorNotice message={error} />}
        <fieldset disabled={pending}>
          <label
            className="file-upload batch-file-picker"
            data-dragging={dragging || undefined}
            onDragOver={(event) => {
              event.preventDefault();
              if (!pending) setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              if (pending) return;
              const dropped = Array.from(event.dataTransfer.files ?? []);
              if (dropped.length) queue.addFiles(dropped);
            }}
          >
            <span className="upload-drop-icon" aria-hidden="true">
              <UploadIcon size={28} live={dragging} />
            </span>
            <span className="upload-drop-text">
              <span className="upload-drop-title">
                Kéo thả hoặc chọn tệp PDF, Word
              </span>
              <span className="upload-drop-formats" aria-hidden="true">
                <span data-format="PDF">PDF</span>
                <span data-format="DOC">DOC</span>
                <span data-format="DOCX">DOCX</span>
                <span>Tối đa 20 tệp/đợt</span>
              </span>
            </span>
            <span className="upload-drop-pick" aria-hidden="true">
              Chọn tệp
            </span>
            <input
              className="upload-drop-input"
              name="file"
              type="file"
              aria-label="Tệp PDF hoặc Word"
              aria-describedby={formatsId}
              accept="application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,.pdf,.doc,.docx"
              multiple
              onChange={(event) => {
                queue.addFiles(Array.from(event.currentTarget.files ?? []));
                event.currentTarget.value = "";
              }}
            />
            <span
              id={formatsId}
              className="muted text-xs font-normal upload-drop-note"
            >
              PDF, DOC, DOCX · Tối đa 20 tệp mỗi đợt. Có thể chọn thêm trước khi
              tải. Word được giữ nguyên tệp gốc và đọc văn bản trực tiếp để hỏi
              đáp. Nguồn Word được đối chiếu theo số đoạn; PDF theo số trang.
              Chữ trong ảnh DOCX được đọc khi máy chủ bật OCR; ảnh trong DOC
              chưa được hỗ trợ.
            </span>
          </label>
          {items.length > 0 && (
            <>
              <UploadQueue
                items={items}
                pending={pending}
                onRemove={queue.removeFile}
              />
              <p
                className="upload-queue-summary"
                role="status"
                aria-live="polite"
              >
                {reused > 0
                  ? `Đã lưu ${accepted - reused} mới · ${reused} đã có / ${items.length} tệp`
                  : `Đã lưu ${accepted} / ${items.length} tệp`}
                {pending && " · Đang tải lần lượt…"}
                {!pending && failed > 0 && ` · ${failed} tệp cần thử lại`}
                {uncertain > 0 && ` · ${uncertain} tệp chưa xác nhận`}
              </p>
            </>
          )}
          <div className="form-grid">
            <label>
              Phạm vi chia sẻ
              <PaperSelect
                value={visibility}
                disabled={scopeLocked}
                onChange={(event) =>
                  setVisibility(event.target.value as DocumentVisibility)
                }
              >
                {allowed.map((value) => (
                  <option value={value} key={value}>
                    {visibilityLabel[value]}
                  </option>
                ))}
              </PaperSelect>
            </label>
            {visibility !== "PRIVATE" && (
              <label>
                Môn học{visibility === "PUBLIC" && " (không bắt buộc)"}
                <PaperSelect
                  name="subject_id"
                  required={visibility === "SUBJECT"}
                  disabled={scopeLocked}
                  value={subjectId}
                  onChange={(event) => setSubjectId(event.target.value)}
                >
                  <option value="">Chọn môn học</option>
                  {teaching.length > 0 ? (
                    <>
                      <optgroup label="Môn tôi phụ trách">
                        {teaching.map((subject) => (
                          <option key={subject.id} value={subject.id}>
                            {subject.code} · {subject.name}
                          </option>
                        ))}
                      </optgroup>
                      {others.length > 0 && (
                        <optgroup label="Môn khác">
                          {others.map((subject) => (
                            <option key={subject.id} value={subject.id}>
                              {subject.code} · {subject.name}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </>
                  ) : (
                    subjects.map((subject) => (
                      <option key={subject.id} value={subject.id}>
                        {subject.code} · {subject.name}
                      </option>
                    ))
                  )}
                </PaperSelect>
              </label>
            )}
          </div>
          <p className="muted text-xs upload-scope-note">
            {visibility === "PRIVATE"
              ? "Chỉ bạn và quản trị viên có quyền truy cập tài liệu riêng tư."
              : "Người dùng đã đăng nhập có thể xem tài liệu được chia sẻ."}
          </p>
          {(accepted > 0 || uncertain > 0) && (
            <p className="muted text-xs">
              Phạm vi được giữ nguyên cho đợt này. Đóng biểu mẫu để bắt đầu đợt
              có phạm vi khác.
            </p>
          )}
          <div className="flex flex-wrap gap-2 upload-actions">
            {(waiting.length > 0 || items.length === 0) && (
              <Button type="submit" disabled={pending}>
                {pending
                  ? "Đang tải tài liệu…"
                  : failed > 0 && failed === waiting.length
                    ? `Thử lại ${failed} tệp`
                    : waiting.length > 1
                      ? `Lưu ${waiting.length} tài liệu`
                      : "Lưu tài liệu"}
              </Button>
            )}
            <Button variant="outline" onClick={onCancel} disabled={pending}>
              {accepted > 0 ? "Xong" : uncertain > 0 ? "Đóng" : "Hủy"}
            </Button>
          </div>
        </fieldset>
      </form>
    </section>
  );
}
