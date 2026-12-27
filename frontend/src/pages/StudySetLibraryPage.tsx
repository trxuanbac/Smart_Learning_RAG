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
  Copy,
  Send,
  ListChecks,
} from "lucide-react";
import {
  studySetApi,
  classGroupApi,
  type StudyItem,
  type StudySet,
} from "../api/learningApi";
import { useAsync } from "../hooks/useAsync";
import { Button, buttonClass } from "../components/ui/Button";
import { ErrorNotice, SkeletonRows } from "../components/ui/Feedback";
import { ConfirmDialog } from "../components/ui/ConfirmDialog";
import { StudySetExportMenu } from "../components/learning/StudySetExportMenu";
import { PaperSelect } from "../components/ui/PaperSelect";
import { sourceLocation } from "../utils/documentFormat";
import { formatDate } from "../utils/format";
import { dueLabel } from "../utils/studyTiming";
import { useSourcePreview, type PdfSource } from "../hooks/useSourcePreview";
import { SourcePreview } from "../components/SourcePreview";
import { pushToast } from "../utils/toastStore";
import "../components/learning/learning.css";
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
      <header>
        <div>
          <p className="eyebrow">GIẢNG DẠY</p>
          <h1>Bộ ôn tập</h1>
        </div>
        <Link
          className={buttonClass()}
          to={
            root + "/new?library=1" + (subject ? "&subject_id=" + subject : "")
          }
        >
          <Plus size={18} />
          Soạn bộ ôn tập
        </Link>
      </header>
      <div className="st-line">
        <Link className={buttonClass("outline")} to="/lecturer/question-bank">
          Ngân hàng câu hỏi
        </Link>
        <Button
          variant="outline"
          aria-expanded={params.has("trash")}
          onClick={() => update({ trash: params.has("trash") ? "" : "1" })}
        >
          Thùng rác
        </Button>
      </div>
      {params.has("trash") && <Trash refresh={list.reload} />}
      {localDrafts.has("new") && (
        <Link className={buttonClass("outline")} to={root + "/new?library=1"}>
          Tiếp tục bản soạn chưa lưu
        </Link>
      )}
      {list.error ? (
        <ErrorNotice message={list.error} retry={list.reload} />
      ) : !list.data ? (
        <SkeletonRows rows={4} />
      ) : (
        <>
          <div className="slib-stats">
            {filters.map((name, i) => {
              const Icon = icons[i];
              return (
                <button
                  key={name}
                  aria-pressed={tab === i}
                  onClick={() => update({ tab: String(i), open: "" })}
                >
                  <Icon aria-hidden size={20} />
                  <span>{name}</span>
                  <strong>{buckets[i].length}</strong>
                </button>
              );
            })}
          </div>
          <div className="slib-tools">
            <div className="slib-search">
              <Search aria-hidden size={18} />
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
          {rows.map((s) => (
            <article key={s.id} className="slib-row">
              <div className="slib-line">
                <div className="slib-info">
                  <div className="slib-meta">
                    <b data-live={s.published}>
                      {scheduled(s)
                        ? "Đã hẹn giờ"
                        : s.published
                          ? "Đã giao"
                          : "Bản nháp"}
                    </b>
                    <strong>{s.subject_code}</strong>
                    <span>{s.class_group_name ?? "Cả môn"}</span>
                  </div>
                  <h2>
                    <button onClick={() => expand(s.id, "questions")}>
                      {s.title}
                    </button>
                  </h2>
                  <div className="slib-meta">
                    <span>{s.item_count} câu</span>
                    <span>{s.taker_count ?? 0} người đã làm</span>
                    {s.opens_at && <span>Mở {dueLabel(s.opens_at)}</span>}
                    {s.attempt_limit && (
                      <span>Tối đa {s.attempt_limit} lượt</span>
                    )}
                    {s.time_limit_minutes && (
                      <span>{s.time_limit_minutes} phút</span>
                    )}
                    {s.due_at && (
                      <strong>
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
                    aria-expanded={open === s.id && panel === "questions"}
                    onClick={() => expand(s.id, "questions")}
                  >
                    <ListChecks size={16} />
                    Xem câu hỏi
                  </Button>
                  <Link
                    className={buttonClass("outline")}
                    to={root + "/" + s.id + "?library=1"}
                  >
                    {localDrafts.has(s.id) ? "Tiếp tục chỉnh sửa" : "Chỉnh sửa"}
                  </Link>
                  <Button
                    onClick={() => setAction({ row: s, kind: "publish" })}
                    variant={s.published ? "outline" : "primary"}
                  >
                    {s.published ? "Thu hồi" : "Phát hành"}
                  </Button>
                  <Button
                    variant="ghost"
                    onClick={() => expand(s.id, "groups")}
                    aria-expanded={open === s.id && panel === "groups"}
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
                    onClick={() => expand(s.id, "history")}
                  >
                    Lịch sử
                  </Button>
                  {!s.published && (
                    <Button
                      variant="ghost"
                      onClick={() => setAction({ row: s, kind: "remove" })}
                    >
                      Xóa
                    </Button>
                  )}
                </div>
              </div>
              {open === s.id &&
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
            </article>
          ))}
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
        <Link to={"/lecturer/classes?subject_id=" + row.subject_id}>
          Tạo nhóm lớp
        </Link>
      ) : (
        <>
          {available.map((g) => (
            <label key={g.id}>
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
              {g.name} ({g.member_count})
            </label>
          ))}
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
            <Copy size={16} />
            {selected.length
              ? `Tạo bộ từ ${selected.length} câu đã chọn`
              : "Nhân bản bộ ôn tập"}
          </Button>
          {error && <p role="alert">{error}</p>}
          {items.map((item, i) => (
            <div className="slib-question" key={item.id}>
              <label>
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
              </label>
              <ol type="A">
                {item.options.map((o, j) => (
                  <li key={j}>
                    {o}
                    {j === item.correct_index && <b> ✓ Đáp án đúng</b>}
                  </li>
                ))}
              </ol>
              <p>{item.explanation}</p>
              <Button variant="outline" onClick={() => openSource(item.source)}>
                {item.source.document_name} ·{" "}
                {sourceLocation(
                  item.source.document_name,
                  item.source.page_number,
                )}
              </Button>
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
