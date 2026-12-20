import * as Dialog from "@radix-ui/react-dialog";
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { BookmarkPlus } from "lucide-react";
import { studySetApi, teachingApi, toStudyItems } from "../../api/learningApi";
import { subjectApi } from "../../api/subjectApi";
import type { QuizQuestionItem } from "../../api/studyQuizApi";
import type { UserRole } from "../../types/domain";
import { useAsync } from "../../hooks/useAsync";
import { roleHome } from "../../utils/roles";
import { pushToast } from "../../utils/toastStore";
import { Button } from "../ui/Button";
import { ErrorNotice } from "../ui/Feedback";
import "./learning.css";
import { PaperSelect } from "../ui/PaperSelect";

/** Lecturers and administrators turn a generated quiz into a class study set. */
export function SaveStudySetDialog({
  items,
  topic,
  defaultSubjectId,
  role,
}: {
  items: QuizQuestionItem[];
  topic: string;
  defaultSubjectId?: string | null;
  role: UserRole;
}) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [publish, setPublish] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [savedId, setSavedId] = useState("");
  const subjects = useAsync(
    () =>
      !open
        ? Promise.resolve([])
        : role === "LECTURER"
          ? teachingApi.subjects().then((rows) =>
              rows.map((row) => ({
                id: row.subject_id,
                label: `${row.subject_code} · ${row.subject_name}`,
              })),
            )
          : subjectApi.list().then((rows) =>
              rows.map((row) => ({
                id: row.id,
                label: `${row.code} · ${row.name}`,
              })),
            ),
    [open, role],
  );
  if (role === "STUDENT") return null;
  const options = subjects.data ?? [];
  const chosen =
    subjectId ||
    (defaultSubjectId && options.some((row) => row.id === defaultSubjectId)
      ? defaultSubjectId
      : options.length === 1
        ? options[0].id
        : "");

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!chosen) return;
    setPending(true);
    setError("");
    try {
      const created = await studySetApi.create({
        subject_id: chosen,
        title: title.trim() || topic.trim() || "Bộ ôn tập",
        items: toStudyItems(items),
        published: publish,
      });
      setSavedId(created.id);
      pushToast({
        tone: "success",
        title: publish ? "Đã phát hành bộ ôn tập" : "Đã lưu bản nháp bộ ôn tập",
        detail: `${created.item_count} câu cho môn ${created.subject_code}`,
      });
      setOpen(false);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Không lưu được bộ ôn tập.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(value) => {
        if (pending) return;
        setError("");
        if (value) setTitle(topic.trim());
        setOpen(value);
      }}
    >
      <Dialog.Trigger asChild>
        <Button variant="outline" className="study-reset-btn">
          <BookmarkPlus size={13} aria-hidden="true" />
          {savedId ? "Lưu thêm bản khác" : "Lưu thành bộ ôn tập"}
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content
          className="dialog-content save-set-dialog"
          aria-modal="true"
        >
          <Dialog.Title className="text-lg font-semibold">
            Lưu thành bộ ôn tập cho lớp
          </Dialog.Title>
          <Dialog.Description className="muted text-sm leading-relaxed">
            {`${items.length} câu hỏi, mỗi câu giữ trang nguồn để học viên mở lại. Bản nháp chỉ bạn thấy cho tới khi phát hành.`}
          </Dialog.Description>
          <form
            className="save-set-form"
            onSubmit={(event) => void submit(event)}
          >
            <label>
              Tên bộ ôn tập
              <input
                value={title}
                maxLength={200}
                placeholder="Ví dụ: Ôn chương 3 – Định tuyến"
                onChange={(event) => setTitle(event.target.value)}
              />
            </label>
            <label>
              Môn học
              <PaperSelect
                required
                value={chosen}
                disabled={subjects.loading}
                onChange={(event) => setSubjectId(event.target.value)}
              >
                <option value="">
                  {subjects.loading ? "Đang tải môn…" : "Chọn môn học"}
                </option>
                {options.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.label}
                  </option>
                ))}
              </PaperSelect>
            </label>
            {!subjects.loading && options.length === 0 && (
              <p className="muted text-xs">
                Bạn chưa phụ trách môn nào.{" "}
                <Link to={`${roleHome[role]}/documents`}>
                  Chia sẻ tài liệu cho một môn
                </Link>{" "}
                để tạo bộ ôn tập.
              </p>
            )}
            <label className="save-set-check">
              <input
                type="checkbox"
                checked={publish}
                onChange={(event) => setPublish(event.target.checked)}
              />
              Phát hành ngay cho học viên của môn
            </label>
            {subjects.error && <ErrorNotice message={subjects.error} />}
            {error && <ErrorNotice message={error} />}
            <div className="flex justify-end gap-2">
              <Dialog.Close asChild>
                <Button variant="outline" disabled={pending}>
                  Hủy
                </Button>
              </Dialog.Close>
              <Button type="submit" disabled={pending || !chosen}>
                {pending
                  ? "Đang lưu…"
                  : publish
                    ? "Lưu và phát hành"
                    : "Lưu bản nháp"}
              </Button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
