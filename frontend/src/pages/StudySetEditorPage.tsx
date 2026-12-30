import { ComposerTools, ItemTools } from "./QuestionBankPage";
import { useOptionalAuth } from "../contexts/AuthContext";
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
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  FileText,
  PenLine,
  Plus,
  Shuffle,
  Sparkles,
  Trash2,
  Users,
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
import { useSourcePreview, type PdfSource } from "../hooks/useSourcePreview";
import { SourcePreview } from "../components/SourcePreview";
import { Button, buttonClass } from "../components/ui/Button";
import {
  EmptyState,
  ErrorNotice,
  SkeletonRows,
} from "../components/ui/Feedback";
import { CountUp } from "../components/ui/CountUp";
import { ConfirmDialog } from "../components/ui/ConfirmDialog";
import { PaperSelect } from "../components/ui/PaperSelect";
import { VerifyIcon } from "../components/icons/TopicIcons";
import { pushToast } from "../utils/toastStore";
import { documentFormat, sourceLocation } from "../utils/documentFormat";
import type { Document } from "../types/domain";
import {
  LEVEL_LABEL,
  fromLocalInput,
  toLocalInput,
} from "../utils/studyTiming";
import { Player, type Round } from "./StudyPage";
import "../components/learning/learning.css";
import "./subjects.css";
import "./study-decks.css";
import "./study-composer.css";

const LETTERS = ["A", "B", "C", "D"];
const SPARK_ANGLES = [0, 45, 90, 135, 180, 225, 270, 315] as const;
const MAX_ITEMS = 100;
// One draft request; the server asks the model in rounds of ten.
const DRAFT_COUNTS = [5, 10, 15, 20, 25, 30];
const TIME_PRESETS = [15, 30, 45];
const LEVEL_OPTIONS = (["remember", "understand", "apply"] as const).map(
  (value) => ({ value, label: LEVEL_LABEL[value] }),
);

type ItemFilter = "all" | "invalid" | QuestionLevel;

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

/** Lecturer composer studio: generate grounded items from the subject's shared
 * documents, verify cited PDF/Word pages in 1 click, test-play as a learner in
 * 3D, then save a draft or publish. */
export function StudySetEditorPage() {
  const { studySetId } = useParams();
  return <StudySetEditor key={studySetId ?? "new"} />;
}
function StudySetEditor() {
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
  const [opensAt, setOpensAt] = useState("");
  const [attemptLimit, setAttemptLimit] = useState("");
  const [shuffleQuestions, setShuffleQuestions] = useState(false);
  const [dueAt, setDueAt] = useState("");
  const [items, setItems] = useState<StudyItem[]>([]);
  const [open, setOpen] = useState("");
  const [itemFilter, setItemFilter] = useState<ItemFilter>("all");
  const [freshIds, setFreshIds] = useState<Set<string>>(() => new Set());
  const [previewRound, setPreviewRound] = useState<Round | null>(null);
  const [previewKey, setPreviewKey] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [removing, setRemoving] = useState<StudyItem | null>(null);
  const sourcePreview = useSourcePreview();

  const account = useOptionalAuth()?.currentUser?.id;
  const key = account ? `study-draft:${account}:${studySetId ?? "new"}` : "";
  const library = params.get("library") === "1";
  const [recovery, setRecovery] = useState("");
  const [localError, setLocalError] = useState(false);
  useEffect(() => {
    if (!key) return;
    try {
      setRecovery(sessionStorage.getItem(key) ?? "");
    } catch {
      setLocalError(true);
    }
  }, [key]);
  useEffect(() => {
    if (!key || !dirty || recovery) return;
    try {
      sessionStorage.setItem(
        key,
        JSON.stringify({
          title,
          description,
          subjectId,
          groupId,
          timeLimit,
          opensAt,
          attemptLimit,
          shuffleQuestions,
          dueAt,
          items,
        }),
      );
      setLocalError(false);
    } catch {
      setLocalError(true);
    }
  }, [
    key,
    dirty,
    recovery,
    title,
    description,
    subjectId,
    groupId,
    timeLimit,
    opensAt,
    attemptLimit,
    shuffleQuestions,
    dueAt,
    items,
  ]);
  function discardDraft() {
    setRecovery("");
    if (key)
      try {
        sessionStorage.removeItem(key);
      } catch {
        setLocalError(true);
      }
  }
  function restoreDraft() {
    try {
      const d = JSON.parse(recovery);
      if (
        !Array.isArray(d.items) ||
        !subjects.some((s) => s.subject_id === d.subjectId) ||
        (editing && d.subjectId !== loaded?.subject_id)
      )
        throw Error();
      setTitle(d.title);
      setDescription(d.description);
      setSubjectId(d.subjectId);
      setGroupId(d.groupId);
      setTimeLimit(d.timeLimit);
      setOpensAt(d.opensAt ?? "");
      setAttemptLimit(d.attemptLimit ?? "");
      setShuffleQuestions(Boolean(d.shuffleQuestions));
      setDueAt(d.dueAt);
      setItems(d.items);
      setDirty(true);
      setRecovery("");
    } catch {
      setSaveError(
        "Không thể khôi phục bản tạm. Hãy kiểm tra quyền truy cập môn học.",
      );
    }
  }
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
    setOpensAt(toLocalInput(loaded.opens_at ?? null));
    setAttemptLimit(String(loaded.attempt_limit ?? ""));
    setShuffleQuestions(Boolean(loaded.shuffle_questions));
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
  const fork =
    !!loaded?.taker_count &&
    (JSON.stringify(loaded.items) !== JSON.stringify(items) ||
      (loaded.class_group_id ?? "") !== groupId);
  const backTo = library
    ? "/lecturer/study-sets"
    : `/lecturer/classes${subjectId ? `?subject_id=${subjectId}` : ""}`;

  const invalidIndexes = useMemo(
    () => items.flatMap((entry, idx) => (itemProblem(entry) ? [idx] : [])),
    [items],
  );
  const validItems = useMemo(
    () => items.filter((entry) => !itemProblem(entry)),
    [items],
  );

  useEffect(() => {
    if (itemFilter === "invalid" && invalidIndexes.length === 0) {
      setItemFilter("all");
    }
  }, [itemFilter, invalidIndexes.length]);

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

  function flashFresh(ids: string[]) {
    if (!ids.length) return;
    setFreshIds((prev) => {
      const next = new Set(prev);
      for (const id of ids) next.add(id);
      return next;
    });
    window.setTimeout(() => {
      setFreshIds((prev) => {
        const next = new Set(prev);
        for (const id of ids) next.delete(id);
        return next;
      });
    }, 1200);
  }

  function duplicateItem(index: number) {
    if (items.length >= MAX_ITEMS) return;
    const original = items[index];
    const copy: StudyItem = {
      ...original,
      id: newId(),
      options: [...original.options],
      source: { ...original.source },
    };
    const next = [...items];
    next.splice(index + 1, 0, copy);
    setItemFilter("all");
    reflow(() => change(next));
    setOpen(copy.id);
    flashFresh([copy.id]);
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
    setItemFilter("all");
    change([...items, item]);
    setOpen(item.id);
    flashFresh([item.id]);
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
    setItemFilter("all");
    change([...items, ...fresh]);
    flashFresh(fresh.map((entry) => entry.id));
    return fresh.length;
  }

  function jumpToItem(index: number) {
    const target = items[index];
    if (!target) return;
    if (
      itemFilter !== "all" &&
      !(itemFilter === "invalid" && Boolean(itemProblem(target))) &&
      target.level !== itemFilter
    ) {
      setItemFilter("all");
    }
    setOpen(target.id);
    window.requestAnimationFrame(() => {
      const node = window.document.getElementById(`composer-item-${target.id}`);
      if (node && typeof node.scrollIntoView === "function") {
        node.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    });
  }

  function openSource(source: StudyItem["source"]) {
    if (!source.document_id) return;
    const payload: PdfSource = {
      document_id: source.document_id,
      document_name: source.document_name || "Tài liệu nguồn",
      page_number: Math.max(1, source.page_number || 1),
      ...(source.chunk_id ? { chunk_id: source.chunk_id } : {}),
      ...(source.text ? { text: source.text } : {}),
    };
    void sourcePreview.open(payload);
  }

  function startStudentPreview() {
    if (validItems.length === 0) return;
    const parsedLimit = timeLimit ? Number(timeLimit) : null;
    const validLimit =
      parsedLimit && parsedLimit >= 1 && parsedLimit <= 180
        ? parsedLimit
        : null;
    setPreviewKey((prev) => prev + 1);
    setPreviewRound({
      title: title.trim() || "Xem thử bộ ôn tập",
      items: validItems,
      timeLimitMinutes: validLimit,
      shuffle: shuffleQuestions,
    });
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
    if (opensAt && dueAt && new Date(opensAt) >= new Date(dueAt)) {
      setSaveError("Giờ mở phải trước hạn nộp.");
      return;
    }
    if (
      attemptLimit &&
      (!Number.isInteger(+attemptLimit) ||
        +attemptLimit < 1 ||
        +attemptLimit > 100)
    ) {
      setSaveError("Giới hạn từ 1 đến 100 lượt.");
      return;
    }
    const minutes = timeLimit ? Number(timeLimit) : null;
    if (minutes !== null && !(minutes >= 1 && minutes <= 180)) {
      setSaveError("Thời gian làm bài từ 1 đến 180 phút.");
      return;
    }
    if (problem >= 0) {
      setItemFilter("all");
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
        opens_at: fromLocalInput(opensAt),
        attempt_limit: attemptLimit ? Number(attemptLimit) : null,
        shuffle_questions: shuffleQuestions,
        due_at: fromLocalInput(dueAt),
      };
      const saved =
        editing && studySetId && !fork
          ? await studySetApi.update(studySetId, {
              ...body,
              ...(publish === null ? {} : { published: publish }),
            })
          : await studySetApi.create({
              ...body,
              subject_id: subjectId,
              title: fork
                ? ("Bản mới · " + body.title).slice(0, 200)
                : body.title,
              published: !fork && publish === true,
            });
      discardDraft();
      setDirty(false);
      pushToast({
        tone: "success",
        title:
          saved.published && opensAt && new Date(opensAt) > new Date()
            ? "Đã hẹn giờ mở bài"
            : saved.published
              ? "Đã lưu và phát hành cho lớp"
              : "Đã lưu bản nháp bộ ôn tập",
        detail: saved.title,
      });
      navigate(
        library || fork
          ? `/lecturer/study-sets?open=${saved.id}`
          : `/lecturer/classes?subject_id=${saved.subject_id}`,
      );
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

  if (previewRound) {
    return (
      <div className="composer-page composer-preview-shell">
        <div className="composer-preview-banner" role="status">
          <div className="composer-preview-banner-copy">
            <Eye size={16} aria-hidden="true" />
            <strong>Chế độ xem thử như học viên</strong>
            <span>
              Trải nghiệm đúng sân khấu Trắc nghiệm & Thẻ nhớ 3D của học viên
              (kết quả thử không ghi vào điểm lớp học).
            </span>
          </div>
          <Button variant="outline" onClick={() => setPreviewRound(null)}>
            <PenLine size={14} aria-hidden="true" />
            Quay lại soạn đề
          </Button>
        </div>
        <Player
          key={previewKey}
          round={previewRound}
          backLabel="Quay lại soạn đề"
          onClose={() => setPreviewRound(null)}
          onStartRound={(next) => {
            setPreviewKey((prev) => prev + 1);
            setPreviewRound(next);
          }}
        />
      </div>
    );
  }

  const filteredEntries = items
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => {
      if (itemFilter === "all") return true;
      if (itemFilter === "invalid") return Boolean(itemProblem(item));
      return item.level === itemFilter;
    });

  return (
    <div className="composer-page">
      <Link className="composer-back" to={backTo}>
        <ArrowLeft size={15} aria-hidden="true" />{" "}
        {library ? "Bộ ôn tập" : "Lớp của tôi"}
      </Link>
      {recovery && (
        <section className="class-card" role="status">
          Có bản soạn chưa lưu trong thẻ này.{" "}
          <Button onClick={restoreDraft}>Khôi phục</Button>{" "}
          <Button variant="outline" onClick={discardDraft}>
            Bỏ bản tạm
          </Button>
        </section>
      )}
      {localError && (
        <p role="alert">Không lưu được bản tạm trên trình duyệt.</p>
      )}
      {!!loaded?.taker_count && (
        <p className="class-card">
          Đã có bài nộp. Khi sửa câu hỏi hoặc đổi nhóm, hệ thống sẽ tạo bản nháp
          mới và giữ nguyên bộ cũ.
        </p>
      )}
      <header className="subject-hero composer-hero">
        <div className="subject-hero-text">
          <p className="eyebrow">BÀN SOẠN ĐỀ STUDIO</p>
          <h1>
            <span className="subject-hl">
              {editing ? "Sửa bộ ôn tập" : "Soạn bộ ôn tập"}
            </span>
          </h1>
          <p className="subject-hero-lead">
            Sinh câu hỏi có trích dẫn từ tài liệu môn học, bấm kiểm chứng trang
            nguồn trực tiếp và chạy thử giao diện học viên 3D trước khi phát
            hành.
          </p>
        </div>
        <div className="composer-tally-stack">
          <dl
            className="subject-tally composer-tally"
            aria-label="Cơ cấu bộ ôn tập"
          >
            <div>
              <dt>Câu hỏi</dt>
              <dd>
                <CountUp value={items.length} />
              </dd>
            </div>
            {(["remember", "understand", "apply"] as const).map((key) => (
              <div key={key} data-level={key}>
                <dt>{LEVEL_LABEL[key]}</dt>
                <dd>
                  <CountUp
                    value={items.filter((item) => item.level === key).length}
                  />
                </dd>
              </div>
            ))}
          </dl>
          {items.length > 0 && (
            <div className="composer-bloom-meter" aria-hidden="true">
              {(["remember", "understand", "apply"] as const).map((key) => {
                const seg = items.filter((item) => item.level === key).length;
                return (
                  <span
                    key={key}
                    data-level={key}
                    style={{
                      flexGrow: seg,
                      opacity: seg > 0 ? 1 : 0.12,
                    }}
                  />
                );
              })}
            </div>
          )}
        </div>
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
                  rows={1}
                  maxLength={1000}
                  value={description}
                  placeholder="Phạm vi, hướng dẫn làm bài hoặc dặn dò cho học viên…"
                  onChange={(event) => {
                    setDescription(event.target.value);
                    setDirty(true);
                  }}
                />
              </label>

              <div className="composer-exam-strip composer-wide">
                <div className="composer-exam-strip-grid">
                  <label>
                    <span className="composer-field-kicker">
                      <Users size={13} aria-hidden="true" /> Giao cho
                    </span>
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
                  </label>
                  <label>
                    <span className="composer-field-kicker">
                      <Clock size={13} aria-hidden="true" /> Thời gian làm bài
                      (phút)
                    </span>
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
                    <span className="composer-field-kicker">
                      <CalendarClock size={13} aria-hidden="true" /> Hạn hoàn
                      thành
                    </span>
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
                <div className="composer-exam-strip-grid">
                  <label>
                    <span className="composer-field-kicker">Giờ mở bài</span>
                    <input
                      type="datetime-local"
                      value={opensAt}
                      onChange={(e) => {
                        setOpensAt(e.target.value);
                        setDirty(true);
                      }}
                    />
                  </label>
                  <label>
                    <span className="composer-field-kicker">
                      Số lượt làm tối đa
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      placeholder="Không giới hạn lượt"
                      value={attemptLimit}
                      onChange={(e) => {
                        setAttemptLimit(e.target.value);
                        setDirty(true);
                      }}
                    />
                  </label>
                  <p className="muted text-xs">
                    Chọn phát hành để tự mở đúng giờ địa phương. Bỏ trống để mở
                    ngay. Chỉ tính lượt trắc nghiệm đã nộp.
                  </p>
                </div>
                <label className="composer-shuffle-toggle">
                  <input
                    type="checkbox"
                    checked={shuffleQuestions}
                    onChange={(event) => {
                      setShuffleQuestions(event.target.checked);
                      setDirty(true);
                    }}
                  />
                  <Shuffle size={14} aria-hidden="true" />
                  <span>
                    Đảo ngẫu nhiên câu hỏi và 4 phương án A–D theo từng sinh
                    viên (chống nhìn bài, vẫn chấm & thống kê chuẩn theo đáp án
                    gốc)
                  </span>
                </label>
                <div className="composer-exam-strip-foot">
                  <div
                    className="composer-time-presets"
                    role="group"
                    aria-label="Chọn nhanh thời gian"
                  >
                    <button
                      type="button"
                      className="composer-mini-chip"
                      aria-pressed={!timeLimit}
                      onClick={() => {
                        setTimeLimit("");
                        setDirty(true);
                      }}
                    >
                      Tự luyện
                    </button>
                    {TIME_PRESETS.map((mins) => (
                      <button
                        key={mins}
                        type="button"
                        className="composer-mini-chip"
                        aria-pressed={timeLimit === String(mins)}
                        onClick={() => {
                          setTimeLimit(String(mins));
                          setDirty(true);
                        }}
                      >
                        {`${mins}p`}
                      </button>
                    ))}
                  </div>
                  <span
                    className="composer-mode-pill"
                    data-exam={Boolean(timeLimit) || undefined}
                  >
                    {timeLimit
                      ? `Chế độ kiểm tra (${timeLimit} phút): đếm ngược, ẩn đáp án tới khi nộp`
                      : "Chế độ ôn luyện: chấm & hiện trang nguồn ngay sau mỗi câu"}
                  </span>
                </div>
              </div>
            </div>
          </section>

          <section
            className="class-card composer-items-card"
            aria-labelledby="composer-items"
          >
            <div className="class-card-head composer-studio-head">
              <div className="composer-studio-title-group">
                <h2 id="composer-items" className="class-card-title">
                  Danh sách câu hỏi
                </h2>
                <span className="composer-count-pill">{`${items.length}/${MAX_ITEMS} câu`}</span>
              </div>
              <div className="composer-studio-actions">
                {validItems.length > 0 && (
                  <Button variant="outline" onClick={startStudentPreview}>
                    <Eye size={15} aria-hidden="true" />
                    Xem thử như học viên
                  </Button>
                )}
              </div>
            </div>

            {subjectId && (
              <ComposerTools
                key={subjectId}
                subject={subjectId}
                add={addGenerated}
                room={MAX_ITEMS - items.length}
              />
            )}
            {items.length > 0 && (
              <div className="composer-navigator">
                <div
                  className="composer-filter-pills"
                  role="group"
                  aria-label="Lọc câu hỏi theo trạng thái và mức độ"
                >
                  <button
                    type="button"
                    className="composer-filter-pill"
                    aria-pressed={itemFilter === "all"}
                    onClick={() => setItemFilter("all")}
                  >
                    {`Tất cả (${items.length})`}
                  </button>
                  {invalidIndexes.length > 0 && (
                    <button
                      type="button"
                      className="composer-filter-pill is-invalid"
                      aria-pressed={itemFilter === "invalid"}
                      onClick={() => setItemFilter("invalid")}
                    >
                      {`Cần hoàn thiện (${invalidIndexes.length})`}
                    </button>
                  )}
                  {(["remember", "understand", "apply"] as const).map((lv) => {
                    const lvCount = items.filter((i) => i.level === lv).length;
                    if (!lvCount) return null;
                    return (
                      <button
                        key={lv}
                        type="button"
                        className="composer-filter-pill"
                        data-filter-level={lv}
                        aria-pressed={itemFilter === lv}
                        onClick={() =>
                          setItemFilter((prev) => (prev === lv ? "all" : lv))
                        }
                      >
                        {`${LEVEL_LABEL[lv]} (${lvCount})`}
                      </button>
                    );
                  })}
                </div>
                <div
                  className="composer-qmap"
                  role="group"
                  aria-label="Bản đồ nhảy nhanh câu hỏi"
                >
                  {items.map((entry, idx) => {
                    const hasIssue = Boolean(itemProblem(entry));
                    const isCurrent = open === entry.id;
                    return (
                      <button
                        key={entry.id}
                        type="button"
                        className="composer-qdot"
                        data-level={entry.level ?? undefined}
                        data-invalid={hasIssue || undefined}
                        data-active={isCurrent || undefined}
                        title={`Nhảy tới câu ${idx + 1}${hasIssue ? ` (${itemProblem(entry)})` : ""}`}
                        onClick={() => jumpToItem(idx)}
                      >
                        {idx + 1}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {items.length === 0 ? (
              <div className="composer-empty-workbench">
                <div className="composer-empty-deck" aria-hidden="true">
                  <div className="composer-mock-card is-left">
                    <span className="composer-mock-tag">A</span>
                    <i />
                    <i className="is-short" />
                  </div>
                  <div className="composer-mock-card is-center">
                    <span className="composer-mock-tag">B</span>
                    <i />
                    <i className="is-short" />
                    <svg
                      className="composer-mock-check"
                      width="20"
                      height="20"
                      viewBox="0 0 24 24"
                      fill="none"
                    >
                      <circle
                        cx="12"
                        cy="12"
                        r="9"
                        stroke="currentColor"
                        strokeWidth="2"
                        pathLength="1"
                      />
                      <path
                        d="M7.8 12.4L10.7 15.3L16.5 9.3"
                        stroke="currentColor"
                        strokeWidth="2.3"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        pathLength="1"
                      />
                    </svg>
                  </div>
                  <div className="composer-mock-card is-right">
                    <span className="composer-mock-tag">C</span>
                    <i />
                    <i className="is-short" />
                  </div>
                </div>
                <h3>Bắt đầu bộ câu hỏi cho lớp</h3>
                <p>
                  Chọn tài liệu ở khung{" "}
                  <strong>Sinh câu hỏi từ tài liệu</strong> bên phải để AI soạn
                  nháp kèm trang nguồn, hoặc tự viết câu hỏi đầu tiên.
                </p>
                <div className="composer-empty-actions">
                  <Button
                    variant="outline"
                    className="composer-add"
                    disabled={shared.length === 0}
                    onClick={addManual}
                  >
                    <Plus size={15} aria-hidden="true" /> Tự viết câu hỏi
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <ol className="composer-items">
                  {filteredEntries.map(({ item, index }) => (
                    <ItemCard
                      subjectId={subjectId}
                      key={item.id}
                      item={item}
                      index={index}
                      total={items.length}
                      canDuplicate={items.length < MAX_ITEMS}
                      open={open === item.id}
                      fresh={freshIds.has(item.id)}
                      documents={shared}
                      onToggle={() => setOpen(open === item.id ? "" : item.id)}
                      onChange={(patch) => update(item.id, patch)}
                      onMove={(step) => move(index, step)}
                      onDuplicate={() => duplicateItem(index)}
                      onOpenSource={() => openSource(item.source)}
                      onRemove={() => setRemoving(item)}
                    />
                  ))}
                </ol>
                <Button
                  variant="outline"
                  className="composer-add"
                  disabled={items.length >= MAX_ITEMS || shared.length === 0}
                  onClick={addManual}
                >
                  <Plus size={15} aria-hidden="true" /> Tự viết câu hỏi
                </Button>
              </>
            )}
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
        <div className="composer-bar-status">
          {items.length === 0 ? (
            <span className="muted text-sm">
              {editing
                ? published
                  ? "Bộ này đang phát hành: học viên thấy thay đổi ngay khi lưu."
                  : "Bản nháp: chỉ giảng viên của môn thấy."
                : "Bản nháp chỉ bạn và giảng viên của môn thấy cho tới khi phát hành."}
            </span>
          ) : invalidIndexes.length > 0 ? (
            <button
              type="button"
              className="composer-readiness is-warn"
              onClick={() => jumpToItem(invalidIndexes[0])}
            >
              <AlertCircle size={15} aria-hidden="true" />
              {`Còn ${invalidIndexes.length} câu cần hoàn thiện — Bấm để nhảy tới Câu ${invalidIndexes[0] + 1}`}
            </button>
          ) : (
            <span className="composer-readiness is-ok">
              <CheckCircle2 size={15} aria-hidden="true" />
              {`Sẵn sàng phát hành · ${items.length} câu hỏi hợp lệ`}
            </span>
          )}
          {saveError && (
            <p className="composer-error" role="alert">
              {saveError}
            </p>
          )}
        </div>
        <div className="composer-bar-actions">
          {validItems.length > 0 && (
            <Button variant="ghost" onClick={startStudentPreview}>
              <Eye size={15} aria-hidden="true" />
              Xem thử
            </Button>
          )}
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
                {fork ? "Lưu thành bản mới" : "Lưu thay đổi"}
              </Button>
              {!published && !fork && (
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

      {sourcePreview.source && (
        <SourcePreview
          enhanced
          openWhenPending
          source={sourcePreview.source}
          url={sourcePreview.url}
          content={sourcePreview.content}
          pending={sourcePreview.pending}
          error={sourcePreview.error}
          contentPending={sourcePreview.contentPending}
          contentError={sourcePreview.contentError}
          onClose={sourcePreview.close}
          onReturnFocus={sourcePreview.restoreFocus}
          onDownload={() => {
            if (sourcePreview.source)
              void sourcePreview.open(sourcePreview.source, true);
          }}
          onLoadContent={() => void sourcePreview.loadContent()}
        />
      )}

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
  const wanted = Math.max(3, Math.min(count, room));

  async function submit(event: FormEvent) {
    event.preventDefault();
    setRunning(true);
    setFailure("");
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
      <p className="muted text-xs composer-gen-lead">
        Trích dẫn trực tiếp từ tài liệu môn học và giữ nguyên trang nguồn để đối
        chiếu.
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
          <fieldset className="composer-fieldset">
            <div className="composer-fieldset-head">
              <legend>Tài liệu nguồn</legend>
              <span className="composer-doc-scope-badge">
                {picked.length === 0
                  ? `Tất cả (${documents.length})`
                  : `Đã chọn ${picked.length}/${documents.length}`}
              </span>
              {picked.length > 0 && (
                <button
                  type="button"
                  className="composer-clear-docs"
                  onClick={() => setPicked([])}
                >
                  Dùng tất cả
                </button>
              )}
            </div>
            <ul className="composer-docs">
              {documents.map((document) => (
                <li key={document.id}>
                  <label>
                    <input
                      type="checkbox"
                      aria-label={document.file_name}
                      checked={picked.includes(document.id)}
                      onChange={(event) =>
                        setPicked(
                          event.target.checked
                            ? [...picked, document.id]
                            : picked.filter((id) => id !== document.id),
                        )
                      }
                    />
                    <span
                      className="composer-doc-format"
                      data-format={documentFormat(document.file_name)}
                      aria-hidden="true"
                    >
                      {documentFormat(document.file_name)}
                    </span>
                    <span className="composer-doc-title">
                      {document.file_name}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>

          {single ? (
            <div className="composer-pages composer-page-range-reveal">
              <label>
                <span>Từ trang</span>
                <input
                  type="number"
                  min={1}
                  inputMode="numeric"
                  placeholder="Đầu tệp"
                  value={pageFrom}
                  onChange={(event) => setPageFrom(event.target.value)}
                />
              </label>
              <label>
                <span>Đến trang</span>
                <input
                  type="number"
                  min={1}
                  inputMode="numeric"
                  placeholder="Cuối tệp"
                  value={pageTo}
                  onChange={(event) => setPageTo(event.target.value)}
                />
              </label>
            </div>
          ) : (
            documents.length > 1 && (
              <p className="muted text-xs composer-range-hint">
                Chọn đúng 1 tài liệu nếu muốn giới hạn theo khoảng trang.
              </p>
            )
          )}

          <label>
            <span>Chủ đề trọng tâm (không bắt buộc)</span>
            <input
              value={topic}
              maxLength={300}
              placeholder="Ví dụ: định tuyến tĩnh, giao thức OSPF…"
              onChange={(event) => setTopic(event.target.value)}
            />
          </label>

          <div className="composer-chip-section">
            <div
              className="composer-quick-counts"
              role="group"
              aria-label="Chọn nhanh số lượng câu"
            >
              {DRAFT_COUNTS.map((val) => (
                <button
                  key={val}
                  type="button"
                  className="composer-count-chip"
                  aria-pressed={count === val}
                  onClick={() => setCount(val)}
                >
                  {`${val} câu`}
                </button>
              ))}
            </div>
            <div
              className="composer-quick-levels"
              role="group"
              aria-label="Chọn nhanh mức độ nhận thức"
            >
              <button
                type="button"
                className="composer-bloom-chip"
                data-bloom="mixed"
                aria-pressed={level === "mixed"}
                onClick={() => setLevel("mixed")}
              >
                Trộn đều
              </button>
              {LEVEL_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className="composer-bloom-chip"
                  data-bloom={opt.value}
                  aria-pressed={level === opt.value}
                  onClick={() => setLevel(opt.value)}
                >
                  {`Mức ${opt.label}`}
                </button>
              ))}
            </div>
          </div>

          <div className="composer-pages composer-gen-selects">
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
            <label className="composer-wide">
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
          </div>

          {failure && <ErrorNotice message={failure} />}
          <Button
            type="submit"
            className="composer-gen-submit"
            disabled={running || room < 3}
          >
            <Sparkles size={15} aria-hidden="true" />
            {running ? "Đang sinh câu hỏi…" : "Sinh câu hỏi"}
          </Button>
          {running ? (
            <div className="composer-gen-progress" role="status">
              <span className="composer-gen-bar" aria-hidden="true" />
              <p>
                {`Đang soạn ${wanted} câu hỏi có trích dẫn nguồn (mỗi 10 câu mất khoảng 15–30 giây)…`}
              </p>
            </div>
          ) : (
            <p className="muted text-xs">
              {existing.length > 0
                ? "Lần sinh tiếp theo tự động đọc đoạn tài liệu khác và tránh trùng các câu đã có."
                : "Có thể bấm sinh nhiều đợt theo từng chủ đề để gom thành bộ đề hoàn chỉnh."}
            </p>
          )}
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
  subjectId,
  item,
  index,
  total,
  canDuplicate,
  open,
  fresh,
  documents,
  onToggle,
  onChange,
  onMove,
  onDuplicate,
  onOpenSource,
  onRemove,
}: {
  subjectId: string;
  item: StudyItem;
  index: number;
  total: number;
  canDuplicate: boolean;
  open: boolean;
  fresh?: boolean;
  documents: Document[];
  onToggle: () => void;
  onChange: (patch: Partial<StudyItem>) => void;
  onMove: (step: -1 | 1) => void;
  onDuplicate: () => void;
  onOpenSource: () => void;
  onRemove: () => void;
}) {
  const [sparkOption, setSparkOption] = useState<number | null>(null);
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
      id={`composer-item-${item.id}`}
      className="composer-item"
      data-open={open || undefined}
      data-fresh={fresh || undefined}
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
            title="Đưa lên"
            disabled={index === 0}
            onClick={() => onMove(-1)}
          >
            <ArrowUp size={15} />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label={`Đưa câu ${number} xuống`}
            title="Đưa xuống"
            disabled={index === total - 1}
            onClick={() => onMove(1)}
          >
            <ArrowDown size={15} />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label={`Nhân bản câu ${number}`}
            title="Nhân bản câu này"
            disabled={!canDuplicate}
            onClick={onDuplicate}
          >
            <Copy size={14} />
          </button>
          <button
            type="button"
            className="icon-button danger"
            aria-label={`Xóa câu ${number}`}
            title="Xóa câu hỏi"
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
          {!problem && (
            <ItemTools subject={subjectId} item={item} apply={onChange} />
          )}
          <label>
            <span>Nội dung câu hỏi</span>
            <textarea
              rows={2}
              maxLength={1000}
              placeholder="Nhập câu hỏi rõ ràng, bám sát nội dung tài liệu…"
              value={item.question}
              onChange={(event) => onChange({ question: event.target.value })}
            />
          </label>
          <fieldset className="composer-options composer-fieldset">
            <legend>Phương án · bấm vòng tròn để chọn đáp án đúng</legend>
            {item.options.map((option, optionIndex) => (
              <div key={optionIndex} className="composer-option">
                <input
                  type="radio"
                  name={`correct-${item.id}`}
                  aria-label={`Phương án ${LETTERS[optionIndex]} là đáp án đúng`}
                  checked={item.correct_index === optionIndex}
                  onChange={() => {
                    onChange({ correct_index: optionIndex });
                    setSparkOption(optionIndex);
                    window.setTimeout(() => {
                      setSparkOption((prev) =>
                        prev === optionIndex ? null : prev,
                      );
                    }, 560);
                  }}
                />
                <span className="composer-letter">
                  {LETTERS[optionIndex]}
                  {sparkOption === optionIndex && (
                    <span className="composer-spark-burst" aria-hidden="true">
                      {SPARK_ANGLES.map((angle, idx) => (
                        <i
                          key={angle}
                          data-gold={idx % 2 === 0 || undefined}
                          style={{ "--ang": `${angle}deg` } as CSSProperties}
                        />
                      ))}
                    </span>
                  )}
                </span>
                <input
                  aria-label={`Phương án ${LETTERS[optionIndex]}`}
                  placeholder={`Nhập phương án ${LETTERS[optionIndex]}…`}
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
          <div className="composer-edit-meta-grid">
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
                    setSource(
                      item.source.document_id,
                      Number(event.target.value),
                    )
                  }
                />
              </label>
            </div>
          </div>
          <label>
            <span>Giải thích (hiện sau khi học viên trả lời)</span>
            <textarea
              rows={2}
              maxLength={3000}
              placeholder="Giải thích ngắn gọn vì sao đáp án này đúng theo tài liệu…"
              value={item.explanation}
              onChange={(event) =>
                onChange({ explanation: event.target.value })
              }
            />
          </label>
          <div className="composer-source-verify-row">
            {item.source.document_id && (
              <button
                type="button"
                className="composer-source-pill"
                onClick={onOpenSource}
              >
                <FileText size={13} aria-hidden="true" />
                <span>
                  {`Đối chiếu nguồn: ${item.source.document_name || "Tài liệu"} · ${sourceLocation(item.source.document_name, item.source.page_number)}`}
                </span>
              </button>
            )}
            {item.source.text && (
              <details className="composer-excerpt">
                <summary>Xem đoạn trích AI đã dùng</summary>
                <blockquote>{item.source.text}</blockquote>
              </details>
            )}
          </div>
          {problem && (
            <p className="composer-error" role="alert">
              {problem}
            </p>
          )}
        </div>
      ) : (
        <div
          className="composer-view"
          onClick={(event) => {
            if (
              (event.target as HTMLElement).closest(
                "button, a, summary, details",
              )
            ) {
              return;
            }
            onToggle();
          }}
        >
          <p className="composer-question">
            {item.question || (
              <em className="muted">Chưa có nội dung câu hỏi (bấm để nhập)</em>
            )}
          </p>
          <ul className="composer-answers">
            {item.options.map((option, optionIndex) => (
              <li
                key={optionIndex}
                data-correct={item.correct_index === optionIndex || undefined}
              >
                <span className="composer-letter">{LETTERS[optionIndex]}</span>
                <span className="composer-answer-text">{option || "—"}</span>
                {item.correct_index === optionIndex && <VerifyIcon size={14} />}
              </li>
            ))}
          </ul>
          <div className="composer-card-foot">
            {item.source.document_id ? (
              <button
                type="button"
                className="composer-source-pill"
                onClick={onOpenSource}
                title="Mở trang tài liệu nguồn để kiểm chứng"
              >
                <FileText size={13} aria-hidden="true" />
                <span>
                  {`${item.source.document_name || "Tài liệu"} · ${sourceLocation(item.source.document_name, item.source.page_number)}`}
                </span>
              </button>
            ) : (
              <span className="muted text-xs">Chưa chọn tài liệu nguồn</span>
            )}
            {item.explanation && (
              <span className="composer-has-explain">Có giải thích</span>
            )}
          </div>
          {problem && <p className="composer-error">{problem}</p>}
        </div>
      )}
    </li>
  );
}
