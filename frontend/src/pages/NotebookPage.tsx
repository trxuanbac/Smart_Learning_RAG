import { useEffect, useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import {
  Download,
  FileText,
  Pencil,
  Plus,
  Printer,
  Trash2,
} from "lucide-react";
import { notebookApi, type SavedCitation } from "../api/learningApi";
import { useAuth } from "../contexts/AuthContext";
import { useAsync } from "../hooks/useAsync";
import { useDebouncedValue } from "../hooks/useCollectionPage";
import { PaginationControls } from "../components/PaginationControls";
import { Button } from "../components/ui/Button";
import { ConfirmDialog } from "../components/ui/ConfirmDialog";
import { CountUp } from "../components/ui/CountUp";
import {
  EmptyState,
  ErrorNotice,
  SkeletonRows,
} from "../components/ui/Feedback";
import { SemanticSearchIcon } from "../components/icons/TopicIcons";
import { roleHome } from "../utils/roles";
import { formatDate, saveBlob } from "../utils/format";
import { sourceLocation } from "../utils/documentFormat";
import "../components/learning/learning.css";
import "./subjects.css";
import "./notebook.css";

const PAGE_SIZE = 12;

/** Group saved citations by document name in order of first appearance. */
function groupByDocument(entries: SavedCitation[]) {
  const groups = new Map<string, SavedCitation[]>();
  for (const entry of entries) {
    const list = groups.get(entry.document_name) ?? [];
    list.push(entry);
    groups.set(entry.document_name, list);
  }
  return [...groups.entries()];
}

function buildNotebookMarkdown(entries: SavedCitation[], ownerName: string) {
  const dateStr = formatDate(new Date().toISOString());
  const lines: string[] = [
    "# Đề cương ôn tập — Sổ tay trích dẫn",
    "",
    `- **Người học:** ${ownerName}`,
    `- **Ngày xuất:** ${dateStr}`,
    `- **Tổng số đoạn trích đã lưu:** ${entries.length}`,
    "",
    "---",
    "",
  ];
  for (const [docName, items] of groupByDocument(entries)) {
    lines.push(`## ${docName} (${items.length} đoạn trích)`, "");
    items.forEach((entry, idx) => {
      const loc = sourceLocation(entry.document_name, entry.page_number);
      lines.push(`### ${idx + 1}. ${loc} — ${entry.question}`, "");
      if (entry.excerpt) {
        const quoted = entry.excerpt
          .trim()
          .split("\n")
          .map((line) => `> ${line}`)
          .join("\n");
        lines.push(quoted, "");
      }
      if (entry.note?.trim()) {
        lines.push(`**Ghi chú cá nhân:** ${entry.note.trim()}`, "");
      }
    });
  }
  return lines.join("\n");
}

/** Sources the learner saved from answers, with their own notes. */
export function NotebookPage() {
  const { currentUser } = useAuth();
  const base = roleHome[currentUser!.role];
  const [search, setSearch] = useState("");
  const q = useDebouncedValue(search.trim());
  const [offset, setOffset] = useState(0);
  const page = useAsync(
    () => notebookApi.page({ q: q || undefined, offset, limit: PAGE_SIZE }),
    [q, offset],
  );
  const [deleting, setDeleting] = useState<SavedCitation | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");
  const [printEntries, setPrintEntries] = useState<SavedCitation[] | null>(
    null,
  );
  // The tally shows the whole notebook, so a search keeps the last unfiltered count.
  const [total, setTotal] = useState<number | null>(null);
  const shown = page.data?.total;
  if (!q && shown !== undefined && shown !== total) setTotal(shown);

  useEffect(() => {
    if (!printEntries) return;
    const clear = () => setPrintEntries(null);
    window.addEventListener("afterprint", clear);
    return () => window.removeEventListener("afterprint", clear);
  }, [printEntries]);

  async function fetchAllEntries() {
    const res = await notebookApi.page({
      q: q || undefined,
      offset: 0,
      limit: 200,
    });
    return res.items;
  }

  async function exportMarkdown() {
    if (exporting) return;
    setExporting(true);
    setExportError("");
    try {
      const allEntries = await fetchAllEntries();
      const md = buildNotebookMarkdown(
        allEntries,
        currentUser?.full_name ?? "Học viên",
      );
      saveBlob(
        new Blob([md], { type: "text/markdown;charset=utf-8" }),
        "De-cuong-so-tay-trich-dan.md",
      );
    } catch (failure) {
      setExportError(
        failure instanceof Error
          ? failure.message
          : "Không xuất được sổ tay trích dẫn.",
      );
    } finally {
      setExporting(false);
    }
  }

  async function printOutline() {
    if (exporting) return;
    setExporting(true);
    setExportError("");
    try {
      const allEntries = await fetchAllEntries();
      setPrintEntries(allEntries);
      window.setTimeout(() => {
        window.print();
      }, 60);
    } catch (failure) {
      setExportError(
        failure instanceof Error
          ? failure.message
          : "Không chuẩn bị được bản in.",
      );
    } finally {
      setExporting(false);
    }
  }

  const hasEntries = (page.data?.total ?? total ?? 0) > 0;
  const printableGroups = printEntries ? groupByDocument(printEntries) : null;

  return (
    <div className="notebook-page">
      <header className="subject-hero nb-hero">
        <div className="subject-hero-text">
          <p className="eyebrow">SỔ TAY</p>
          <h1>
            <span className="subject-hl">Sổ tay trích dẫn</span>
          </h1>
          <p className="subject-hero-lead">
            Những đoạn nguồn bạn đã lưu từ câu trả lời, kèm câu hỏi gốc và ghi
            chú riêng. Chỉ bạn xem được.
          </p>
        </div>
        <div className="nb-hero-side">
          <dl className="subject-tally">
            <div data-hot={total ? "" : undefined}>
              <dt>Đoạn đã lưu</dt>
              <dd>{total !== null ? <CountUp value={total} /> : "–"}</dd>
            </div>
          </dl>
          {hasEntries && (
            <div className="nb-export-actions">
              <Button
                variant="outline"
                disabled={exporting}
                onClick={() => void exportMarkdown()}
              >
                <Download size={15} aria-hidden="true" />
                Xuất đề cương (.md)
              </Button>
              <Button
                variant="outline"
                disabled={exporting}
                onClick={() => void printOutline()}
              >
                <Printer size={15} aria-hidden="true" />
                In / Lưu PDF
              </Button>
            </div>
          )}
        </div>
      </header>
      {exportError && <ErrorNotice message={exportError} />}
      <div className="collection-search ti-host notebook-search nb-search">
        <SemanticSearchIcon size={18} />
        <label className="sr-only" htmlFor="notebook-search">
          Tìm trong sổ tay
        </label>
        <input
          id="notebook-search"
          type="search"
          className="search-input"
          maxLength={200}
          placeholder="Tìm theo tài liệu, câu hỏi, đoạn trích hoặc ghi chú…"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setOffset(0);
          }}
        />
      </div>
      {page.error ? (
        <ErrorNotice message={page.error} retry={page.reload} />
      ) : page.loading || !page.data ? (
        <SkeletonRows rows={4} label="Đang mở sổ tay…" />
      ) : page.data.total === 0 && !q ? (
        <EmptyNotebook to={`${base}/conversations`} />
      ) : page.data.total === 0 ? (
        <EmptyState
          art="search"
          title="Không có mục phù hợp"
          description="Thử từ khóa khác hoặc xóa ô tìm kiếm."
        />
      ) : (
        <>
          <ul className="note-grid nb-grid">
            {page.data.items.map((entry, index) => (
              <NoteCard
                key={entry.id}
                index={index}
                entry={entry}
                base={base}
                onDelete={() => setDeleting(entry)}
                onSaved={page.reload}
              />
            ))}
          </ul>
          <PaginationControls
            offset={offset}
            limit={PAGE_SIZE}
            total={page.data.total}
            onOffsetChange={setOffset}
            noun="mục"
          />
          {printableGroups && printEntries && (
            <section
              className="nb-print-sheet"
              aria-label="Bản in đề cương ôn tập"
            >
              <header className="nb-print-head">
                <h1>Đề cương ôn tập — Sổ tay trích dẫn</h1>
                <p>
                  {`${currentUser?.full_name ?? "Học viên"} · Xuất ngày ${formatDate(new Date().toISOString())} · ${printEntries.length} đoạn trích`}
                </p>
              </header>
              {printableGroups.map(([docName, entries]) => (
                <div key={docName} className="nb-print-group">
                  <h2>{`${docName} (${entries.length} đoạn)`}</h2>
                  <ol>
                    {entries.map((entry) => (
                      <li key={entry.id}>
                        <div className="nb-print-loc">
                          <strong>
                            {sourceLocation(
                              entry.document_name,
                              entry.page_number,
                            )}
                          </strong>
                          <span> — {entry.question}</span>
                        </div>
                        {entry.excerpt && (
                          <blockquote>{entry.excerpt}</blockquote>
                        )}
                        {entry.note && (
                          <p className="nb-print-note">
                            <strong>Ghi chú:</strong> {entry.note}
                          </p>
                        )}
                      </li>
                    ))}
                  </ol>
                </div>
              ))}
            </section>
          )}
        </>
      )}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Bỏ mục này khỏi sổ tay?"
        description="Đoạn trích và ghi chú của bạn sẽ bị xóa. Hội thoại gốc vẫn giữ nguyên."
        confirmLabel="Bỏ khỏi sổ tay"
        onConfirm={async () => {
          if (!deleting) return;
          await notebookApi.remove(deleting.id);
          page.reload();
        }}
      />
    </div>
  );
}

const LONG_EXCERPT = 220;

function EmptyNotebook({ to }: { to: string }) {
  return (
    <section className="nb-empty" aria-labelledby="nb-empty-title">
      <div className="nb-book" aria-hidden="true">
        <span className="nb-book-back" />
        <span className="nb-book-page nb-book-left" />
        <span className="nb-book-page nb-book-right" />
        <span className="nb-book-ribbon" />
      </div>
      <div className="nb-empty-text">
        <h2 id="nb-empty-title">Sổ tay còn trống</h2>
        <p>Lưu lại những đoạn nguồn đáng nhớ trong ba bước:</p>
        <ol className="nb-steps">
          <li>
            <span>1</span>Đặt câu hỏi trong một hội thoại.
          </li>
          <li>
            <span>2</span>Bấm biểu tượng dấu trang trên thẻ nguồn bạn muốn giữ.
          </li>
          <li>
            <span>3</span>Đoạn đó hiện ở đây, kèm câu hỏi gốc và ghi chú của
            bạn.
          </li>
        </ol>
        <Link className="button button-primary nb-empty-cta" to={to}>
          Mở hội thoại
        </Link>
      </div>
    </section>
  );
}

function NoteCard({
  entry,
  index,
  base,
  onDelete,
  onSaved,
}: {
  entry: SavedCitation;
  index: number;
  base: string;
  onDelete: () => void;
  onSaved: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState(entry.note ?? "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [expanded, setExpanded] = useState(false);
  const long = (entry.excerpt?.length ?? 0) > LONG_EXCERPT;
  async function save() {
    setPending(true);
    setError("");
    try {
      await notebookApi.update(entry.id, note.trim() || null);
      setEditing(false);
      onSaved();
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : "Không lưu được ghi chú.",
      );
    } finally {
      setPending(false);
    }
  }
  return (
    <li className="note-card nb-card" style={{ "--i": index } as CSSProperties}>
      <span className="nb-tape" aria-hidden="true" />
      <span className="note-page nb-page-tab">
        {sourceLocation(entry.document_name, entry.page_number)}
      </span>
      <div className="note-top nb-doc">
        <FileText size={15} aria-hidden="true" />
        <strong className="note-doc" title={entry.document_name}>
          {entry.document_name}
        </strong>
      </div>
      <p className="note-question nb-question">
        <span>Câu hỏi:</span> {entry.question}
      </p>
      {entry.excerpt && (
        <figure className="nb-quote-wrap">
          <blockquote
            id={`excerpt-${entry.id}`}
            className="note-excerpt nb-quote"
            data-open={expanded || !long ? "" : undefined}
          >
            <span className="nb-quote-text">{entry.excerpt}</span>
          </blockquote>
          {long && (
            <button
              type="button"
              className="nb-more"
              aria-expanded={expanded}
              aria-controls={`excerpt-${entry.id}`}
              onClick={() => setExpanded((value) => !value)}
            >
              {expanded ? "Thu gọn" : "Xem cả đoạn"}
            </button>
          )}
        </figure>
      )}
      {editing ? (
        <div className="note-edit nb-edit">
          <label className="sr-only" htmlFor={`note-${entry.id}`}>
            Ghi chú
          </label>
          <textarea
            id={`note-${entry.id}`}
            rows={3}
            maxLength={4000}
            value={note}
            autoFocus
            placeholder="Điều bạn muốn nhớ về đoạn này…"
            onChange={(event) => setNote(event.target.value)}
          />
          {error && <ErrorNotice message={error} />}
          <div className="note-actions">
            <Button
              variant="ghost"
              disabled={pending}
              onClick={() => {
                setNote(entry.note ?? "");
                setEditing(false);
              }}
            >
              Hủy
            </Button>
            <Button disabled={pending} onClick={() => void save()}>
              {pending ? "Đang lưu…" : "Lưu ghi chú"}
            </Button>
          </div>
        </div>
      ) : entry.note ? (
        <div className="nb-sticky">
          <p className="note-text">{entry.note}</p>
        </div>
      ) : (
        <button
          type="button"
          className="nb-add-note"
          onClick={() => setEditing(true)}
        >
          <Plus size={14} aria-hidden="true" />
          Thêm ghi chú
        </button>
      )}
      <div className="note-foot nb-foot">
        <span className="muted text-xs">
          {`Lưu ${formatDate(entry.created_at)}`}
        </span>
        <Link
          className="note-link nb-open"
          to={`${base}/conversations/${entry.conversation_id}`}
        >
          Mở hội thoại
        </Link>
        {!editing && entry.note && (
          <button
            type="button"
            className="icon-button nb-icon"
            aria-label="Sửa ghi chú"
            onClick={() => setEditing(true)}
          >
            <Pencil size={14} />
          </button>
        )}
        <button
          type="button"
          className="icon-button nb-icon nb-icon-danger"
          aria-label={`Bỏ ${entry.document_name} khỏi sổ tay`}
          onClick={onDelete}
        >
          <Trash2 size={14} />
        </button>
      </div>
    </li>
  );
}
