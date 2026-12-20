import {
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
  type FormEvent,
} from "react";
import { flushSync } from "react-dom";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  PenLine,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  classGroupApi,
  studySetApi,
  teachingApi,
  toStudyItems,
  type ClassGroup,
  type QuestionLevel,
  type StudyItem,
  type StudySet,
} from "../api/learningApi";
import { documentApi } from "../api/documentApi";
import { useAsync } from "../hooks/useAsync";
import { Button, buttonClass } from "../components/ui/Button";
import {
  EmptyState,
  ErrorNotice,
  SkeletonRows,
} from "../components/ui/Feedback";
import { ConfirmDialog } from "../components/ui/ConfirmDialog";
import { PaperSelect } from "../components/ui/PaperSelect";
import { VerifyIcon } from "../components/icons/TopicIcons";
import { pushToast } from "../utils/toastStore";
import { sourceLocation } from "../utils/documentFormat";
import type { Document } from "../types/domain";
import {
  LEVEL_LABEL,
  fromLocalInput,
  toLocalInput,
} from "../utils/studyTiming";
import "../components/learning/learning.css";
import "./subjects.css";
import "./study-composer.css";

const LETTERS = ["A", "B", "C", "D"];
const MAX_ITEMS = 100;
// One draft request; the server asks the model in rounds of ten.
const DRAFT_COUNTS = [5, 10, 15, 20, 25, 30];
const LEVEL_OPTIONS = (["remember", "understand", "apply"] as const).map(
  (value) => ({ value, label: LEVEL_LABEL[value] }),
);

/** Swap the list with a view transition so a moved card slides into its
 * new place; without support, or with reduced motion, it just swaps. */
function reflow(update: () => void) {
  const doc = window.document as unknown as {
    startViewTransition?: (callback: () => void) => unknown;
  };
  if (
    typeof doc.startViewTransition !== "function" ||
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  ) {
    update();
    return;
  }
  doc.startViewTransition(() => flushSync(update));
}

function newId(): string {
  return `item-${Math.random().toString(36).slice(2, 10)}`;
}

/** What is still missing before the item can be saved, or "" when it is ready. */
function itemProblem(item: StudyItem): string {
  if (!item.question.trim()) return "Chưa có nội dung câu hỏi.";
  if (item.options.some((option) => !option.trim()))
    return "Cần đủ 4 phương án.";
  const distinct = new Set(
    item.options.map((option) => option.trim().toLowerCase()),
  );
  if (distinct.size < 4) return "Các phương án không được trùng nhau.";
  if (!item.source.document_id) return "Chọn tài liệu nguồn.";
  if (!(item.source.page_number >= 1)) return "Trang nguồn phải từ 1 trở lên.";
  return "";
}

/** Lecturer composer: generate grounded items from the subject's shared
 * documents, write or edit items by hand, then save a draft or publish. */
export function StudySetEditorPage() {
  const { studySetId } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const editing = Boolean(studySetId);

  const teaching = useAsync(() => teachingApi.subjects());
  const existing = useAsync(
    () =>
      studySetId
        ? studySetApi.get(studySetId)
        : Promise.resolve<StudySet | null>(null),
    [studySetId],
  );

  const [subjectId, setSubjectId] = useState(params.get("subject_id") ?? "");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [groupId, setGroupId] = useState("");
  const [timeLimit, setTimeLimit] = useState("");
  const [dueAt, setDueAt] = useState("");
  const [items, setItems] = useState<StudyItem[]>([]);
  const [open, setOpen] = useState("");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [removing, setRemoving] = useState<StudyItem | null>(null);

  // Load the set being edited once.
  const loaded = existing.data;
  useEffect(() => {
    if (!loaded) return;
    setSubjectId(loaded.subject_id);
    setTitle(loaded.title);
    setDescription(loaded.description ?? "");
    setGroupId(loaded.class_group_id ?? "");
    setTimeLimit(
      loaded.time_limit_minutes ? String(loaded.time_limit_minutes) : "",
    );
    setDueAt(toLocalInput(loaded.due_at));
    setItems(loaded.items ?? []);
    setDirty(false);
  }, [loaded]);

  // Default to the first subject the lecturer teaches.
  const subjects = useMemo(() => teaching.data ?? [], [teaching.data]);
  useEffect(() => {
    if (editing || subjectId || !subjects.length) return;
    setSubjectId(subjects[0].subject_id);
  }, [editing, subjectId, subjects]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const documents = useAsync(
    () =>
      subjectId
        ? documentApi.list({
            subject_id: subjectId,
            processing_status: "READY",
            shared_only: true,
          })
        : Promise.resolve<Document[]>([]),
    [subjectId],
  );
  const shared = useMemo(
    () =>
      (documents.data ?? []).filter(
        (document) =>
          document.visibility !== "PRIVATE" &&
          (!document.subject_id || document.subject_id === subjectId),
      ),
    [documents.data, subjectId],
  );

  const groups = useAsync(
    () =>
      subjectId
        ? classGroupApi.list(subjectId)
        : Promise.resolve<ClassGroup[]>([]),
    [subjectId],
  );

  const subject = subjects.find((row) => row.subject_id === subjectId);
  const backTo = `/lecturer/classes${subjectId ? `?subject_id=${subjectId}` : ""}`;

  function change(next: StudyItem[]) {
    setItems(next);
    setDirty(true);
    setSaveError("");
  }

  function update(id: string, patch: Partial<StudyItem>) {
    change(
      items.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    );
  }

  function move(index: number, step: -1 | 1) {
    const next = [...items];
    const [item] = next.splice(index, 1);
    next.splice(index + step, 0, item);
    reflow(() => change(next));
  }

  function addManual() {
    const first = shared[0];
    const item: StudyItem = {
      id: newId(),
      question: "",
      options: ["", "", "", ""],
      correct_index: 0,
      explanation: "",
      source: {
        document_id: first?.id ?? "",
        document_name: first?.file_name ?? "",
        page_number: 1,
        chunk_id: null,
        text: null,
      },
    };
    change([...items, item]);
    setOpen(item.id);
  }

  function addGenerated(generated: StudyItem[]) {
    const room = MAX_ITEMS - items.length;
    // The server already avoids repeats; this keeps a stray one out of the list.
    const seen = new Set(items.map((item) => sameQuestion(item.question)));
    const fresh = generated
      .filter((item) => {
        const key = sameQuestion(item.question);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, Math.max(0, room))
      .map((item) => ({ ...item, id: newId() }));
    change([...items, ...fresh]);
    return fresh.length;
  }

  async function save(publish: boolean | null) {
    const problem = items.findIndex((item) => itemProblem(item));
    if (!title.trim()) {
      setSaveError("Đặt tên cho bộ ôn tập.");
      return;
    }
    if (items.length === 0) {
      setSaveError("Bộ ôn tập cần ít nhất một câu hỏi.");
      return;
    }
    const minutes = timeLimit ? Number(timeLimit) : null;
    if (minutes !== null && !(minutes >= 1 && minutes <= 180)) {
      setSaveError("Thời gian làm bài từ 1 đến 180 phút.");
      return;
    }
    if (problem >= 0) {
      setOpen(items[problem].id);
      setSaveError(`Câu ${problem + 1}: ${itemProblem(items[problem])}`);
      return;
    }
    setSaving(true);
    setSaveError("");
    try {
      const body = {
        title: title.trim(),
        description: description.trim() || null,
        items,
        class_group_id: groupId || null,
        time_limit_minutes: minutes,
        due_at: fromLocalInput(dueAt),
      };
      const saved =
        editing && studySetId
          ? await studySetApi.update(studySetId, {
              ...body,
              ...(publish === null ? {} : { published: publish }),
            })
          : await studySetApi.create({
              ...body,
              subject_id: subjectId,
              published: publish === true,
            });
      setDirty(false);
      pushToast({
        tone: "success",
        title: saved.published
          ? "Đã lưu và phát hành cho lớp"
          : "Đã lưu bản nháp bộ ôn tập",
        detail: saved.title,
      });
      navigate(`/lecturer/classes?subject_id=${saved.subject_id}`);
    } catch (failure) {
      setSaveError(
        failure instanceof Error
          ? failure.message
          : "Không lưu được bộ ôn tập.",
      );
    } finally {
      setSaving(false);
    }
  }

  if (teaching.error || existing.error) {
    return (
      <ErrorNotice
        message={(teaching.error || existing.error)!}
        retry={() => {
          teaching.reload();
          existing.reload();
        }}
      />
    );
  }
  if (teaching.loading || existing.loading) {
    return <SkeletonRows rows={5} label="Đang mở trình soạn…" />;
  }
  if (!editing && subjects.length === 0) {
    return (
      <EmptyState
        art="chart"
        title="Chưa có môn để soạn bộ ôn tập"
        description="Khi quản trị viên phân công bạn cho một môn, hoặc khi bạn chia sẻ tài liệu cho môn, bạn sẽ soạn được bộ ôn tập cho lớp đó."
      >
        <Link className={buttonClass("outline")} to="/lecturer/documents">
          Chia sẻ tài liệu cho môn
        </Link>
      </EmptyState>
    );
  }

  const published = existing.data?.published ?? false;

  return (
    <div className="composer-page">
      <Link className="composer-back" to={backTo}>
        <ArrowLeft size={15} aria-hidden="true" /> Lớp của tôi
      </Link>
      <header className="subject-hero composer-hero">
        <div className="subject-hero-text">
          <p className="eyebrow">BỘ ÔN TẬP</p>
          <h1>
            <span className="subject-hl">
              {editing ? "Sửa bộ ôn tập" : "Soạn bộ ôn tập"}
            </span>
          </h1>
          <p className="subject-hero-lead">
            Sinh câu hỏi từ tài liệu đã chia sẻ cho môn hoặc tự viết, sửa từng
            câu rồi lưu bản nháp hay phát hành cho học viên. Mỗi câu giữ trang
            nguồn để học viên mở lại.
          </p>
        </div>
        {/* How the set is balanced across levels, at a glance. */}
        <dl
          className="subject-tally composer-tally"
          aria-label="Cơ cấu bộ ôn tập"
        >
          <div>
            <dt>Câu hỏi</dt>
            <dd>{items.length}</dd>
          </div>
          {(["remember", "understand", "apply"] as const).map((key) => (
            <div key={key} data-level={key}>
              <dt>{LEVEL_LABEL[key]}</dt>
              <dd>{items.filter((item) => item.level === key).length}</dd>
            </div>
          ))}
        </dl>
      </header>

      <div className="composer-grid">
        <div className="composer-main">
          <section
            className="class-card composer-cover"
            aria-labelledby="composer-info"
          >
            <span
              className="composer-stamp"
              data-published={published || undefined}
              aria-hidden="true"
            >
              {published ? "Đã phát hành" : "Bản nháp"}
            </span>
            <h2 id="composer-info" className="class-card-title">
              Thông tin bộ ôn tập
            </h2>
            <div className="composer-fields">
              <label>
                <span>Môn</span>
                <PaperSelect
                  label="Môn"
                  value={subjectId}
                  disabled={editing || items.length > 0}
                  onValueChange={setSubjectId}
                  options={[
                    ...(editing && existing.data && !subject
                      ? [
                          {
                            value: existing.data.subject_id,
                            label: `${existing.data.subject_code} · ${existing.data.subject_name}`,
                          },
                        ]
                      : []),
                    ...subjects.map((row) => ({
                      value: row.subject_id,
                      label: `${row.subject_code} · ${row.subject_name}`,
                    })),
                  ]}
                />
                {!editing && items.length > 0 && (
                  <small className="muted">
                    Xóa hết câu hỏi để đổi môn: câu hỏi phải trích tài liệu của
                    đúng môn.
                  </small>
                )}
              </label>
              <label>
                <span>Tên bộ ôn tập</span>
                <input
                  value={title}
                  maxLength={200}
                  placeholder="Ví dụ: Ôn chương 3 – Định tuyến"
                  onChange={(event) => {
                    setTitle(event.target.value);
                    setDirty(true);
                  }}
                />
              </label>
              <label className="composer-wide">
                <span>Mô tả (không bắt buộc)</span>
                <textarea
                  rows={2}
                  maxLength={1000}
                  value={description}
                  placeholder="Phạm vi, cách dùng hoặc hạn ôn cho học viên…"
                  onChange={(event) => {
                    setDescription(event.target.value);
                    setDirty(true);
                  }}
                />
              </label>
              <label>
                <span>Giao cho</span>
                <PaperSelect
                  label="Giao cho"
                  value={groupId}
                  onValueChange={(next) => {
                    setGroupId(next);
                    setDirty(true);
                  }}
                  options={[
                    { value: "", label: "Cả môn (mọi học viên)" },
                    ...(groups.data ?? []).map((group) => ({
                      value: group.id,
                      label: `${group.name} · ${group.member_count} học viên`,
                    })),
                  ]}
                />
                {!groups.loading && (groups.data ?? []).length === 0 && (
                  <small className="muted">
                    Tạo nhóm lớp ở trang Lớp của tôi để giao riêng cho một nhóm.
                  </small>
                )}
              </label>
              <div className="composer-pages">
                <label>
                  <span>Thời gian làm bài (phút)</span>
                  <input
                    type="number"
                    min={1}
                    max={180}
                    inputMode="numeric"
                    placeholder="Không giới hạn"
                    value={timeLimit}
                    onChange={(event) => {
                      setTimeLimit(event.target.value);
                      setDirty(true);
                    }}
                  />
                </label>
                <label>
                  <span>Hạn hoàn thành</span>
                  <input
                    type="datetime-local"
                    value={dueAt}
                    onChange={(event) => {
                      setDueAt(event.target.value);
                      setDirty(true);
                    }}
                  />
                </label>
              </div>
              <p className="muted text-xs composer-wide">
                Có thời gian làm bài thì học viên làm như bài kiểm tra: đồng hồ
                đếm ngược, chỉ xem đáp án sau khi nộp. Bài nộp sau hạn vẫn được
                lưu và đánh dấu nộp muộn.
              </p>
            </div>
          </section>

          <section
            className="class-card composer-items-card"
            aria-labelledby="composer-items"
          >
            <div className="class-card-head">
              <h2 id="composer-items" className="class-card-title">
                Danh sách câu hỏi
              </h2>
              <span className="muted text-sm">{`${items.length}/${MAX_ITEMS} câu`}</span>
            </div>
            {items.length === 0 ? (
              <p className="class-empty">
                Chưa có câu nào. Sinh câu hỏi từ tài liệu ở khung bên cạnh, hoặc
                tự viết câu đầu tiên.
              </p>
            ) : (
              <ol className="composer-items">
                {items.map((item, index) => (
                  <ItemCard
                    key={item.id}
                    item={item}
                    index={index}
                    total={items.length}
                    open={open === item.id}
                    documents={shared}
                    onToggle={() => setOpen(open === item.id ? "" : item.id)}
                    onChange={(patch) => update(item.id, patch)}
                    onMove={(step) => move(index, step)}
                    onRemove={() => setRemoving(item)}
                  />
                ))}
              </ol>
            )}
            <Button
              variant="outline"
              className="composer-add"
              disabled={items.length >= MAX_ITEMS || shared.length === 0}
              onClick={addManual}
            >
              <Plus size={15} aria-hidden="true" /> Tự viết câu hỏi
            </Button>
          </section>
        </div>

        <aside className="composer-side">
          <GeneratePanel
            subjectId={subjectId}
            documents={shared}
            loading={documents.loading}
            error={documents.error}
            room={MAX_ITEMS - items.length}
            existing={items}
            onGenerated={addGenerated}
          />
        </aside>
      </div>

      <div className="composer-bar" role="region" aria-label="Lưu bộ ôn tập">
        <span className="muted text-sm">
          {editing
            ? published
              ? "Bộ này đang phát hành: học viên thấy thay đổi ngay khi lưu."
              : "Bản nháp: chỉ giảng viên của môn thấy."
            : "Bản nháp chỉ bạn và giảng viên của môn thấy cho tới khi phát hành."}
        </span>
        {saveError && (
          <p className="composer-error" role="alert">
            {saveError}
          </p>
        )}
        <div className="composer-bar-actions">
          <Link className={buttonClass("ghost")} to={backTo}>
            Hủy
          </Link>
          {editing ? (
            <>
              <Button
                variant="outline"
                disabled={saving}
                onClick={() => void save(null)}
              >
                Lưu thay đổi
              </Button>
              {!published && (
                <Button disabled={saving} onClick={() => void save(true)}>
                  Lưu và phát hành
                </Button>
              )}
            </>
          ) : (
            <>
              <Button
                variant="outline"
                disabled={saving}
                onClick={() => void save(false)}
              >
                Lưu bản nháp
              </Button>
              <Button disabled={saving} onClick={() => void save(true)}>
                Lưu và phát hành
              </Button>
            </>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={removing !== null}
        title="Xóa câu hỏi này?"
        description={removing?.question || "Câu hỏi chưa có nội dung."}
        confirmLabel="Xóa câu hỏi"
        onOpenChange={(next) => {
          if (!next) setRemoving(null);
        }}
        onConfirm={async () => {
          if (removing) change(items.filter((item) => item.id !== removing.id));
          setRemoving(null);
        }}
      />
    </div>
  );
}

function sameQuestion(text: string) {
  return text
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("vi")
    .replace(/[\s?.]+$/, "");
}

function GeneratePanel({
  subjectId,
  documents,
  loading,
  error,
  room,
  existing,
  onGenerated,
}: {
  subjectId: string;
  documents: Document[];
  loading: boolean;
  error?: string;
  room: number;
  existing: StudyItem[];
  onGenerated: (items: StudyItem[]) => number;
}) {
  const [picked, setPicked] = useState<string[]>([]);
  const [topic, setTopic] = useState("");
  const [pageFrom, setPageFrom] = useState("");
  const [pageTo, setPageTo] = useState("");
  const [count, setCount] = useState(10);
  const [level, setLevel] = useState<QuestionLevel | "mixed">("mixed");
  const [language, setLanguage] = useState<"vi" | "en">("vi");
  const [running, setRunning] = useState(false);
  const [failure, setFailure] = useState("");

  useEffect(() => {
    setPicked([]);
    setPageFrom("");
    setPageTo("");
  }, [subjectId]);

  const single = picked.length === 1;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setRunning(true);
    setFailure("");
    const wanted = Math.max(3, Math.min(count, room));
    try {
      // The server skips what the set already asks and reads other passages.
      const draft = await studySetApi.draft({
        subject_id: subjectId,
        document_ids: picked,
        ...(topic.trim() ? { topic: topic.trim() } : {}),
        ...(single && pageFrom ? { page_from: Number(pageFrom) } : {}),
        ...(single && pageTo ? { page_to: Number(pageTo) } : {}),
        question_count: wanted,
        answer_language: language,
        level,
        avoid_questions: existing
          .map((item) => item.question.trim())
          .filter(Boolean),
        used_chunk_ids: existing.flatMap((item) =>
          item.source.chunk_id ? [item.source.chunk_id] : [],
        ),
      });
      const added = onGenerated(toStudyItems(draft.items));
      pushToast({
        tone: added ? "success" : "info",
        title: added
          ? `Đã thêm ${added} câu hỏi`
          : "Không sinh được câu hỏi nào từ phạm vi này",
        detail: !added
          ? undefined
          : added < wanted
            ? `Phạm vi này chỉ còn đủ dữ kiện cho ${added}/${wanted} câu mới. Chọn thêm tài liệu hoặc đổi chủ đề để sinh tiếp.`
            : "Đọc lại và sửa trước khi phát hành.",
      });
    } catch (problem) {
      setFailure(
        problem instanceof Error ? problem.message : "Không sinh được câu hỏi.",
      );
    } finally {
      setRunning(false);
    }
  }

  return (
    <section
      className="class-card composer-generate"
      aria-labelledby="gen-title"
      data-running={running || undefined}
    >
      {/* A deck of blank cards; it shuffles while questions are drafted. */}
      <span className="gen-deck" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </span>
      <h2 id="gen-title" className="class-card-title">
        <Sparkles size={16} aria-hidden="true" /> Sinh câu hỏi từ tài liệu
      </h2>
      <p className="muted text-sm">
        Câu hỏi chỉ dựa trên tài liệu đã chia sẻ cho môn và giữ trang nguồn. AI
        có thể sai: hãy đọc lại từng câu.
      </p>
      {error ? (
        <ErrorNotice message={error} />
      ) : loading ? (
        <SkeletonRows rows={2} />
      ) : documents.length === 0 ? (
        <p className="class-empty">
          Môn này chưa có tài liệu chia sẻ ở trạng thái Sẵn sàng.{" "}
          <Link to={`/lecturer/documents?subject_id=${subjectId}`}>
            Tải tài liệu cho môn
          </Link>
        </p>
      ) : (
        <form
          className="composer-gen-form"
          onSubmit={(event) => void submit(event)}
        >
          <fieldset>
            <legend>Tài liệu</legend>
            <p className="muted text-xs">
              Không chọn tài liệu nào nghĩa là dùng tất cả tài liệu của môn.
            </p>
            <ul className="composer-docs">
              {documents.map((document) => (
                <li key={document.id}>
                  <label>
                    <input
                      type="checkbox"
                      checked={picked.includes(document.id)}
                      onChange={(event) =>
                        setPicked(
                          event.target.checked
                            ? [...picked, document.id]
                            : picked.filter((id) => id !== document.id),
                        )
                      }
                    />
                    <span>{document.file_name}</span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
          <label>
            <span>Chủ đề (không bắt buộc)</span>
            <input
              value={topic}
              maxLength={300}
              placeholder="Ví dụ: định tuyến tĩnh"
              onChange={(event) => setTopic(event.target.value)}
            />
          </label>
          <div className="composer-pages">
            <label>
              <span>Từ trang</span>
              <input
                type="number"
                min={1}
                inputMode="numeric"
                disabled={!single}
                value={single ? pageFrom : ""}
                onChange={(event) => setPageFrom(event.target.value)}
              />
            </label>
            <label>
              <span>Đến trang</span>
              <input
                type="number"
                min={1}
                inputMode="numeric"
                disabled={!single}
                value={single ? pageTo : ""}
                onChange={(event) => setPageTo(event.target.value)}
              />
            </label>
          </div>
          {!single && (
            <p className="muted text-xs">
              Chọn đúng một tài liệu để giới hạn theo trang.
            </p>
          )}
          <div className="composer-pages">
            <label>
              <span>Số câu cần sinh</span>
              <PaperSelect
                label="Số câu cần sinh"
                value={String(count)}
                onValueChange={(next) => setCount(Number(next))}
                options={DRAFT_COUNTS.map((value) => ({
                  value: String(value),
                  label: String(value),
                }))}
              />
            </label>
            <label>
              <span>Mức độ câu hỏi</span>
              <PaperSelect
                label="Mức độ câu hỏi"
                value={level}
                onValueChange={(next) =>
                  setLevel(next as QuestionLevel | "mixed")
                }
                options={[
                  { value: "mixed", label: "Trộn các mức" },
                  ...LEVEL_OPTIONS,
                ]}
              />
            </label>
            <label>
              <span>Ngôn ngữ câu hỏi</span>
              <PaperSelect
                label="Ngôn ngữ câu hỏi"
                value={language}
                onValueChange={(next) => setLanguage(next as "vi" | "en")}
                options={[
                  { value: "vi", label: "Tiếng Việt" },
                  { value: "en", label: "Tiếng Anh" },
                ]}
              />
            </label>
          </div>
          {failure && <ErrorNotice message={failure} />}
          <Button type="submit" disabled={running || room < 3}>
            <Sparkles size={15} aria-hidden="true" />
            {running ? "Đang sinh câu hỏi…" : "Sinh câu hỏi"}
          </Button>
          <p className="muted text-xs" role={running ? "status" : undefined}>
            {running
              ? `Đang sinh ${Math.max(3, Math.min(count, room))} câu; mỗi lượt 10 câu mất khoảng 15–30 giây.`
              : existing.length > 0
                ? "Lần sinh mới đọc đoạn tài liệu khác và tránh các câu đã có trong danh sách."
                : "Sinh bao nhiêu lần cũng được; mỗi lần ra câu mới, không trùng câu đã có."}
          </p>
          {room < 3 && (
            <p className="muted text-xs">
              {`Bộ ôn tập đã gần đủ ${MAX_ITEMS} câu; xóa bớt để sinh thêm.`}
            </p>
          )}
        </form>
      )}
    </section>
  );
}

function ItemCard({
  item,
  index,
  total,
  open,
  documents,
  onToggle,
  onChange,
  onMove,
  onRemove,
}: {
  item: StudyItem;
  index: number;
  total: number;
  open: boolean;
  documents: Document[];
  onToggle: () => void;
  onChange: (patch: Partial<StudyItem>) => void;
  onMove: (step: -1 | 1) => void;
  onRemove: () => void;
}) {
  const problem = itemProblem(item);
  const number = index + 1;
  const known = documents.some(
    (document) => document.id === item.source.document_id,
  );

  function setSource(documentId: string, page: number) {
    const document = documents.find((entry) => entry.id === documentId);
    const same =
      documentId === item.source.document_id &&
      page === item.source.page_number;
    onChange({
      source: {
        document_id: documentId,
        document_name: document?.file_name ?? item.source.document_name,
        page_number: page,
        // The quoted excerpt only stays when the page is unchanged.
        chunk_id: same ? item.source.chunk_id : null,
        text: same ? item.source.text : null,
      },
    });
  }

  return (
    <li
      className="composer-item"
      data-open={open || undefined}
      data-invalid={(problem && !open) || undefined}
      data-level={item.level ?? undefined}
      style={
        {
          "--i": Math.min(index, 10),
          viewTransitionName: `q-${item.id.replace(/[^\w-]/g, "")}`,
        } as CSSProperties
      }
    >
      <div className="composer-item-head">
        <span className="composer-number">
          {`Câu ${number}`}
          {item.level && (
            <span className="level-badge" data-level={item.level}>
              {LEVEL_LABEL[item.level]}
            </span>
          )}
        </span>
        <div className="composer-item-tools">
          <button
            type="button"
            className="icon-button"
            aria-label={`Đưa câu ${number} lên`}
            disabled={index === 0}
            onClick={() => onMove(-1)}
          >
            <ArrowUp size={15} />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label={`Đưa câu ${number} xuống`}
            disabled={index === total - 1}
            onClick={() => onMove(1)}
          >
            <ArrowDown size={15} />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label={`Xóa câu ${number}`}
            onClick={onRemove}
          >
            <Trash2 size={15} />
          </button>
          <Button
            variant={open ? "primary" : "outline"}
            onClick={onToggle}
            aria-expanded={open}
          >
            {open ? (
              <>
                <Check size={14} aria-hidden="true" /> Xong
              </>
            ) : (
              <>
                <PenLine size={14} aria-hidden="true" /> Sửa
              </>
            )}
          </Button>
        </div>
      </div>

      {open ? (
        <div className="composer-edit">
          <label>
            <span>Nội dung câu hỏi</span>
            <textarea
              rows={2}
              maxLength={1000}
              value={item.question}
              onChange={(event) => onChange({ question: event.target.value })}
            />
          </label>
          <fieldset className="composer-options">
            <legend>Phương án · chọn đáp án đúng</legend>
            {item.options.map((option, optionIndex) => (
              <div key={optionIndex} className="composer-option">
                <input
                  type="radio"
                  name={`correct-${item.id}`}
                  aria-label={`Phương án ${LETTERS[optionIndex]} là đáp án đúng`}
                  checked={item.correct_index === optionIndex}
                  onChange={() => onChange({ correct_index: optionIndex })}
                />
                <span className="composer-letter">{LETTERS[optionIndex]}</span>
                <input
                  aria-label={`Phương án ${LETTERS[optionIndex]}`}
                  value={option}
                  maxLength={500}
                  onChange={(event) =>
                    onChange({
                      options: item.options.map((value, position) =>
                        position === optionIndex ? event.target.value : value,
                      ),
                    })
                  }
                />
              </div>
            ))}
          </fieldset>
          <label className="composer-level">
            <span>Mức độ</span>
            <PaperSelect
              label="Mức độ"
              value={item.level ?? ""}
              onValueChange={(next) =>
                onChange({ level: (next || null) as QuestionLevel | null })
              }
              options={[
                { value: "", label: "Chưa phân loại" },
                ...LEVEL_OPTIONS,
              ]}
            />
          </label>
          <label>
            <span>Giải thích (hiện sau khi học viên trả lời)</span>
            <textarea
              rows={2}
              maxLength={3000}
              value={item.explanation}
              onChange={(event) =>
                onChange({ explanation: event.target.value })
              }
            />
          </label>
          <div className="composer-pages composer-source">
            <label>
              <span>Tài liệu nguồn</span>
              <PaperSelect
                label="Tài liệu nguồn"
                value={item.source.document_id}
                onValueChange={(next) =>
                  setSource(next, item.source.page_number)
                }
                options={[
                  ...(known
                    ? []
                    : [
                        {
                          value: item.source.document_id,
                          label: item.source.document_name || "Chọn tài liệu",
                        },
                      ]),
                  ...documents.map((document) => ({
                    value: document.id,
                    label: document.file_name,
                  })),
                ]}
              />
            </label>
            <label>
              <span>Trang / đoạn</span>
              <input
                type="number"
                min={1}
                inputMode="numeric"
                value={item.source.page_number}
                onChange={(event) =>
                  setSource(item.source.document_id, Number(event.target.value))
                }
              />
            </label>
          </div>
          {item.source.text && (
            <details className="composer-excerpt">
              <summary>Xem đoạn nguồn AI đã dùng</summary>
              <blockquote>{item.source.text}</blockquote>
            </details>
          )}
          {problem && (
            <p className="composer-error" role="alert">
              {problem}
            </p>
          )}
        </div>
      ) : (
        <div className="composer-view">
          <p className="composer-question">
            {item.question || (
              <em className="muted">Chưa có nội dung câu hỏi</em>
            )}
          </p>
          <ul className="composer-answers">
            {item.options.map((option, optionIndex) => (
              <li
                key={optionIndex}
                data-correct={item.correct_index === optionIndex || undefined}
              >
                <span className="composer-letter">{LETTERS[optionIndex]}</span>
                {option || "—"}
                {item.correct_index === optionIndex && <VerifyIcon size={14} />}
              </li>
            ))}
          </ul>
          <p className="muted text-xs">
            {`${item.source.document_name || "Chưa chọn tài liệu"} · ${sourceLocation(item.source.document_name, item.source.page_number)}`}
          </p>
          {problem && <p className="composer-error">{problem}</p>}
        </div>
      )}
    </li>
  );
}
