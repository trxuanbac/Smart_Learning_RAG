import { History, Trash } from "./QuestionBankPage";
import { useAuth } from "../contexts/AuthContext";
import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  Plus,
  Search,
  BookOpenCheck,
  BarChart3,
  CalendarClock,
  FilePenLine,
  FileText,
  Copy,
  Send,
  ListChecks,
  Trash2,
  Database,
} from "lucide-react";
import {
  studySetApi,
  classGroupApi,
  type StudyItem,
  type StudySet,
} from "../api/learningApi";
import { useAsync } from "../hooks/useAsync";
import { Button, buttonClass } from "../components/ui/Button";
import { CountUp } from "../components/ui/CountUp";
import { ErrorNotice, SkeletonRows } from "../components/ui/Feedback";
import { ConfirmDialog } from "../components/ui/ConfirmDialog";
import { StudySetExportMenu } from "../components/learning/StudySetExportMenu";
import { PaperSelect } from "../components/ui/PaperSelect";
import { sourceLocation } from "../utils/documentFormat";
import { formatDate } from "../utils/format";
import { LEVEL_LABEL, dueLabel } from "../utils/studyTiming";
import { toneOf } from "../utils/coverTone";
import { useSourcePreview, type PdfSource } from "../hooks/useSourcePreview";
import { SourcePreview } from "../components/SourcePreview";
import { pushToast } from "../utils/toastStore";
import "../components/learning/learning.css";
import "../components/learning/dashboard-3d.css";
import "./covers.css";
import "./subjects.css";
import "./study-library.css";

const root = "/lecturer/study-sets";
const filters = ["Tất cả", "Bản nháp", "Đã giao", "Quá hạn", "Đã hẹn giờ"];
const icons = [BookOpenCheck, FilePenLine, Send, CalendarClock, CalendarClock];

function expired(s: StudySet) {
  return !!s.due_at && Date.parse(s.due_at) < Date.now();
}

function normalized(s: string) {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replaceAll("đ", "d");
}

function scheduled(s: StudySet) {
  return s.published && !!s.opens_at && Date.parse(s.opens_at) > Date.now();
}

type Panel = "questions" | "groups" | "history";

export default function StudySetLibraryPage() {
  const [params, setParams] = useSearchParams();
  const list = useAsync(() => studySetApi.list());
  const [action, setAction] = useState<{
    row: StudySet;
    kind: "remove" | "publish";
  }>();
  const subject = params.get("subject_id") || "";
  const group = params.get("group") || "";
  const query = params.get("q") || "";
  const tab = Number(params.get("tab")) || 0;
  const open = params.get("open");
  const panel: Panel =
    params.get("panel") === "history"
      ? "history"
      : params.get("panel") === "groups"
        ? "groups"
        : "questions";

  function update(values: Record<string, string>, replace = true) {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(values))
      if (v) next.set(k, v);
      else next.delete(k);
    setParams(next, { replace });
  }

  const { currentUser } = useAuth();
  const [localDrafts] = useState(() => {
    const keys = new Set<string>();
    try {
      const prefix = `study-draft:${currentUser?.id}:`;
      for (const key of Object.keys(sessionStorage))
        if (key.startsWith(prefix)) keys.add(key.slice(prefix.length));
    } catch {
      /* Browser storage is optional. */
    }
    return keys;
  });

  const all = (list.data ?? []).filter((s) => s.can_manage);
  const activeAssignedCount = all.filter(
    (s) => s.published && !scheduled(s),
  ).length;
  const subjects = new Map(
    all.map((s) => [s.subject_id, s.subject_code + " · " + s.subject_name]),
  );
  const groups = new Map(
    all
      .filter((s) => !subject || s.subject_id === subject)
      .map((s) => [s.class_group_id ?? "all", s.class_group_name ?? "Cả môn"]),
  );
  const base = all.filter(
    (s) =>
      (!subject || s.subject_id === subject) &&
      (!group || (s.class_group_id ?? "all") === group) &&
      normalized(
        [
          s.title,
          s.created_by_name,
          s.subject_name,
          s.subject_code,
          s.class_group_name,
        ].join(" "),
      ).includes(normalized(query.trim())),
  );
  const buckets = [
    base,
    base.filter((s) => !s.published),
    base.filter((s) => s.published && !scheduled(s)),
    base.filter((s) => s.published && expired(s)),
    base.filter(scheduled),
  ];
  const rows = buckets[tab] ?? base;

  function expand(id: string, kind: Panel) {
    update(
      { open: open === id && panel === kind ? "" : id, panel: kind },
      false,
    );
  }

  return (
    <div className="slib">
      <header className="subject-hero slib-hero">
        <div className="subject-hero-text">
          <p className="eyebrow">GIẢNG DẠY</p>
          <h1>
            <span className="subject-hl">Bộ ôn tập</span>
          </h1>
          <p className="subject-hero-lead">
            Quản lý các đề đã giao, bản nháp, lịch mở tự động và phân phối đề
            riêng cho từng nhóm lớp.
          </p>
        </div>
        <div className="slib-hero-side">
          {list.data && (
            <dl className="subject-tally">
              <div>
                <dt>Tổng bộ đề</dt>
                <dd>
                  <CountUp value={all.length} />
                </dd>
              </div>
              <div data-hot={activeAssignedCount > 0 || undefined}>
                <dt>Đã giao</dt>
                <dd>
                  <CountUp value={activeAssignedCount} />
                </dd>
              </div>
            </dl>
          )}
          <Link
            className={buttonClass()}
            to={
              root +
              "/new?library=1" +
              (subject ? "&subject_id=" + subject : "")
            }
          >
            <Plus size={17} />
            Soạn bộ ôn tập
          </Link>
        </div>
      </header>

      <div className="slib-subbar">
        <div className="st-line">
          <Link className={buttonClass("outline")} to="/lecturer/question-bank">
            <Database size={15} aria-hidden="true" />
            Ngân hàng câu hỏi
          </Link>
          <Button
            variant="outline"
            aria-expanded={params.has("trash")}
            onClick={() => update({ trash: params.has("trash") ? "" : "1" })}
          >
            <Trash2 size={15} aria-hidden="true" />
            Thùng rác
          </Button>
          {localDrafts.has("new") && (
            <Link
              className={buttonClass("outline")}
              to={root + "/new?library=1"}
            >
              Tiếp tục bản soạn chưa lưu
            </Link>
          )}
        </div>
      </div>

      {params.has("trash") && <Trash refresh={list.reload} />}

      {list.error ? (
        <ErrorNotice message={list.error} retry={list.reload} />
      ) : !list.data ? (
        <SkeletonRows rows={4} />
      ) : (
        <>
          <div
            className="slib-stats"
            role="group"
            aria-label="Lọc trạng thái đề"
          >
            {filters.map((name, i) => {
              const Icon = icons[i];
              return (
                <button
                  key={name}
                  type="button"
                  className="slib-stat-card"
                  style={{ "--i": i } as React.CSSProperties}
                  aria-pressed={tab === i}
                  onClick={() => update({ tab: String(i), open: "" })}
                >
                  <span className="slib-stat-top">
                    <Icon aria-hidden size={17} />
                    <span>{name}</span>
                  </span>
                  <strong>
                    <CountUp value={buckets[i].length} />
                  </strong>
                </button>
              );
            })}
          </div>

          <div className="slib-desk-bar">
            <div className="slib-tools">
              <div className="slib-search">
                <Search aria-hidden size={17} />
                <input
                  type="search"
                  aria-label="Tìm bộ ôn tập"
                  placeholder="Tên bộ, môn học, người soạn…"
                  value={query}
                  onChange={(e) => update({ q: e.target.value })}
                />
              </div>
              <PaperSelect
                aria-label="Môn học"
                value={subject}
                onChange={(e) =>
                  update({ subject_id: e.target.value, group: "", open: "" })
                }
              >
                <option value="">Tất cả môn học</option>
                {[...subjects].map(([id, name]) => (
                  <option value={id} key={id}>
                    {name}
                  </option>
                ))}
              </PaperSelect>
              <PaperSelect
                aria-label="Nhóm lớp"
                value={group}
                onChange={(e) => update({ group: e.target.value, open: "" })}
              >
                <option value="">Tất cả nhóm lớp</option>
                {[...groups].map(([id, name]) => (
                  <option value={id} key={id}>
                    {name}
                  </option>
                ))}
              </PaperSelect>
            </div>
          </div>

          {!rows.length && (
            <div className="slib-empty">
              <h2>
                {all.length ? "Không tìm thấy bộ phù hợp" : "Chưa có bộ ôn tập"}
              </h2>
              {all.length ? (
                <Button variant="outline" onClick={() => setParams({})}>
                  Xóa bộ lọc
                </Button>
              ) : (
                <p>
                  Chọn Soạn bộ ôn tập để sinh câu hỏi từ tài liệu hoặc tự viết.
                </p>
              )}
            </div>
          )}

          <div className="slib-deck-list">
            {rows.map((s, rowIdx) => {
              const isScheduled = scheduled(s);
              const isExpired = s.published && expired(s);
              const statusKind = isScheduled
                ? "scheduled"
                : isExpired
                  ? "expired"
                  : s.published
                    ? "live"
                    : "draft";
              const tone = toneOf(s.subject_id);
              const isOpen = open === s.id;
              return (
                <div
                  key={s.id}
                  className="slib-stage"
                  data-open={isOpen || undefined}
                  style={{ "--i": Math.min(rowIdx, 8) } as React.CSSProperties}
                >
                  <span
                    className="slib-sheet slib-sheet-1"
                    data-tone={tone}
                    aria-hidden="true"
                  />
                  {s.item_count > 1 && (
                    <span
                      className="slib-sheet slib-sheet-2"
                      data-tone={tone}
                      aria-hidden="true"
                    />
                  )}
                  <article
                    className="slib-row"
                    data-status={statusKind}
                    data-tone={tone}
                  >
                    <span className="slib-group-tab">
                      {s.class_group_name ?? "Cả môn"}
                    </span>
                    <div className="slib-card-grid">
                      <div className="slib-spine" aria-hidden="true">
                        <strong className="slib-spine-code">
                          {s.subject_code}
                        </strong>
                        <span className="slib-spine-count">
                          {s.item_count} câu
                        </span>
                      </div>
                      <div className="slib-paper">
                        <div className="slib-line">
                          <div className="slib-info">
                            <div className="slib-meta">
                              <b
                                className="slib-stamp"
                                data-live={s.published}
                                data-kind={statusKind}
                              >
                                {isScheduled
                                  ? "Đã hẹn giờ"
                                  : s.published
                                    ? "Đã giao"
                                    : "Bản nháp"}
                              </b>
                              <strong className="slib-code-inline">
                                {s.subject_code}
                              </strong>
                              <span className="slib-subject-name">
                                {s.subject_name}
                              </span>
                            </div>
                            <h2>
                              <button
                                type="button"
                                onClick={() => expand(s.id, "questions")}
                              >
                                {s.title}
                              </button>
                            </h2>
                            <div className="slib-meta">
                              <span>{s.item_count} câu</span>
                              <span>·</span>
                              <span>{s.taker_count ?? 0} người đã làm</span>
                              {s.opens_at && (
                                <>
                                  <span>·</span>
                                  <span>Mở {dueLabel(s.opens_at)}</span>
                                </>
                              )}
                              {s.attempt_limit && (
                                <>
                                  <span>·</span>
                                  <span>Tối đa {s.attempt_limit} lượt</span>
                                </>
                              )}
                              {s.time_limit_minutes && (
                                <>
                                  <span>·</span>
                                  <span>{s.time_limit_minutes} phút</span>
                                </>
                              )}
                              {s.shuffle_questions && (
                                <>
                                  <span>·</span>
                                  <span>Đảo đề</span>
                                </>
                              )}
                              {s.due_at && (
                                <strong
                                  className={isExpired ? "is-overdue" : ""}
                                >
                                  {expired(s) ? "Quá hạn" : "Hạn nộp"} ·{" "}
                                  {dueLabel(s.due_at)}
                                </strong>
                              )}
                            </div>
                            <small>
                              {s.created_by_name} · {formatDate(s.updated_at)}
                            </small>
                          </div>
                          <div className="slib-actions">
                            <Button
                              variant="outline"
                              aria-expanded={
                                open === s.id && panel === "questions"
                              }
                              onClick={() => expand(s.id, "questions")}
                            >
                              <ListChecks size={15} />
                              Xem câu hỏi
                            </Button>
                            <Link
                              className={buttonClass("outline")}
                              to={root + "/" + s.id + "?library=1"}
                            >
                              {localDrafts.has(s.id)
                                ? "Tiếp tục chỉnh sửa"
                                : "Chỉnh sửa"}
                            </Link>
                            <Button
                              onClick={() =>
                                setAction({ row: s, kind: "publish" })
                              }
                              variant={s.published ? "outline" : "primary"}
                            >
                              {s.published ? "Thu hồi" : "Phát hành"}
                            </Button>
                            <Button
                              variant="ghost"
                              onClick={() => expand(s.id, "groups")}
                              aria-expanded={
                                open === s.id && panel === "groups"
                              }
                            >
                              Giao nhóm khác
                            </Button>
                            {(s.published || !!s.taker_count) && (
                              <Link
                                className={buttonClass("ghost")}
                                to={root + "/" + s.id + "/results?library=1"}
                              >
                                <BarChart3 size={15} />
                                Kết quả
                              </Link>
                            )}
                            <StudySetExportMenu set={s} compact />
                            <Button
                              variant="ghost"
                              aria-expanded={
                                open === s.id && panel === "history"
                              }
                              onClick={() => expand(s.id, "history")}
                            >
                              Lịch sử
                            </Button>
                            {!s.published && (
                              <Button
                                variant="ghost"
                                onClick={() =>
                                  setAction({ row: s, kind: "remove" })
                                }
                              >
                                Xóa
                              </Button>
                            )}
                          </div>
                        </div>
                        {isOpen &&
                          (panel === "history" ? (
                            <History id={s.id} />
                          ) : panel === "groups" ? (
                            <GroupAssignment
                              row={s}
                              done={() => {
                                setParams({
                                  tab: scheduled(s) ? "4" : "2",
                                  subject_id: s.subject_id,
                                });
                                list.reload();
                              }}
                            />
                          ) : (
                            <Questions row={s} />
                          ))}
                      </div>
                    </div>
                  </article>
                </div>
              );
            })}
          </div>
        </>
      )}
      {action && (
        <ConfirmDialog
          open
          art={null}
          onOpenChange={(v) => {
            if (!v) setAction(undefined);
          }}
          title={
            action.kind === "remove"
              ? "Xóa bản nháp?"
              : action.row.published
                ? "Thu hồi bộ ôn tập?"
                : "Phát hành bộ ôn tập?"
          }
          description={`“${action.row.title}” · ${action.row.class_group_name ?? "Cả môn"} · ${action.row.subject_name}${action.kind === "remove" ? " · Có thể khôi phục từ thùng rác." : ""}`}
          onConfirm={async () => {
            if (action.kind === "remove")
              await studySetApi.remove(action.row.id);
            else
              await studySetApi.update(action.row.id, {
                published: !action.row.published,
              });
            setAction(undefined);
            list.reload();
            update({ tab: "0", open: "" });
          }}
        />
      )}
    </div>
  );
}

function GroupAssignment({ row, done }: { row: StudySet; done: () => void }) {
  const groups = useAsync(
    () => classGroupApi.list(row.subject_id),
    [row.subject_id],
  );
  const [ids, setIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const available = groups.data?.filter(
    (g) => !row.published || row.class_group_id !== g.id,
  );
  return (
    <section className="slib-detail">
      <h3>Giao bản sao cho nhóm lớp</h3>
      <p>
        Mỗi nhóm nhận một bản riêng, giữ nguyên thời lượng và hạn nộp. Bộ gốc
        không thay đổi.
      </p>
      {groups.error ? (
        <ErrorNotice message={groups.error} retry={groups.reload} />
      ) : !available ? (
        <SkeletonRows rows={2} />
      ) : !available.length ? (
        <Link
          className="text-link"
          to={"/lecturer/classes?subject_id=" + row.subject_id}
        >
          Tạo nhóm lớp
        </Link>
      ) : (
        <>
          <div className="slib-group-checks">
            {available.map((g) => (
              <label
                key={g.id}
                className={ids.includes(g.id) ? "is-checked" : undefined}
              >
                <input
                  type="checkbox"
                  checked={ids.includes(g.id)}
                  disabled={busy}
                  onChange={(e) =>
                    setIds(
                      e.target.checked
                        ? [...ids, g.id]
                        : ids.filter((id) => id !== g.id),
                    )
                  }
                />
                <span>
                  {g.name} ({g.member_count})
                </span>
              </label>
            ))}
          </div>
          {expired(row) ? (
            <p>Hãy chỉnh lại hạn nộp trước khi giao.</p>
          ) : (
            <Button
              disabled={!ids.length || busy}
              onClick={async () => {
                setBusy(true);
                setError("");
                try {
                  await studySetApi.assign(row.id, ids);
                  pushToast({ tone: "success", title: "Đã giao bộ ôn tập" });
                  done();
                } catch (e) {
                  setError((e as Error).message);
                  setBusy(false);
                }
              }}
            >
              Giao cho {ids.length} nhóm
            </Button>
          )}
          {error && <p role="alert">{error}</p>}
        </>
      )}
    </section>
  );
}

function Questions({ row }: { row: StudySet }) {
  const detail = useAsync(() => studySetApi.get(row.id), [row.id]);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const navigate = useNavigate();
  const sourcePreview = useSourcePreview();
  const items = detail.data?.items ?? [];

  function openSource(source: StudyItem["source"], trigger?: HTMLElement) {
    if (!source.document_id) return;
    const payload: PdfSource = {
      document_id: source.document_id,
      document_name: source.document_name || "Tài liệu nguồn",
      page_number: Math.max(1, source.page_number || 1),
      ...(source.chunk_id ? { chunk_id: source.chunk_id } : {}),
      ...(source.text ? { text: source.text } : {}),
    };
    void sourcePreview.open(payload, false, trigger);
  }

  async function copy() {
    setBusy(true);
    try {
      const draft = await studySetApi.create({
        subject_id: row.subject_id,
        title: ("Bản sao · " + row.title).slice(0, 200),
        description: row.description,
        time_limit_minutes: row.time_limit_minutes,
        attempt_limit: row.attempt_limit,
        items: items.filter((i) => !selected.length || selected.includes(i.id)),
        published: false,
      });
      navigate(root + "/" + draft.id + "?library=1");
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <section className="slib-detail">
      {detail.error ? (
        <ErrorNotice message={detail.error} retry={detail.reload} />
      ) : !detail.data ? (
        <SkeletonRows rows={3} />
      ) : (
        <>
          {row.description && <p>{row.description}</p>}
          <Button onClick={() => void copy()} disabled={busy || !items.length}>
            <Copy size={15} />
            {selected.length
              ? `Tạo bộ từ ${selected.length} câu đã chọn`
              : "Nhân bản bộ ôn tập"}
          </Button>
          {error && <p role="alert">{error}</p>}
          {items.map((item, i) => (
            <div className="slib-question" key={item.id}>
              <label className="slib-q-head">
                <input
                  type="checkbox"
                  checked={selected.includes(item.id)}
                  onChange={(e) =>
                    setSelected(
                      e.target.checked
                        ? [...selected, item.id]
                        : selected.filter((id) => id !== item.id),
                    )
                  }
                />
                <strong>
                  {i + 1}. {item.question}
                </strong>
                {item.level && (
                  <span className="level-badge" data-level={item.level}>
                    {LEVEL_LABEL[item.level]}
                  </span>
                )}
              </label>
              <ol type="A">
                {item.options.map((o, j) => (
                  <li
                    key={j}
                    className={j === item.correct_index ? "is-correct" : ""}
                  >
                    {o}
                    {j === item.correct_index && <b> ✓ Đáp án đúng</b>}
                  </li>
                ))}
              </ol>
              {item.explanation && <p>{item.explanation}</p>}
              <button
                type="button"
                className="results-source-btn"
                onClick={(event) =>
                  openSource(item.source, event.currentTarget)
                }
              >
                <FileText size={13} aria-hidden="true" />
                <span>
                  {item.source.document_name} ·{" "}
                  {sourceLocation(
                    item.source.document_name,
                    item.source.page_number,
                  )}
                </span>
              </button>
            </div>
          ))}
        </>
      )}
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
    </section>
  );
}
