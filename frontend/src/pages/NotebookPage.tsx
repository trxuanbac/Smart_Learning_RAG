import { useState } from "react";
import { Link } from "react-router-dom";
import { Pencil, Trash2 } from "lucide-react";
import { notebookApi, type SavedCitation } from "../api/learningApi";
import { useAuth } from "../contexts/AuthContext";
import { useAsync } from "../hooks/useAsync";
import { useDebouncedValue } from "../hooks/useCollectionPage";
import { PageHeader } from "../components/PageHeader";
import { PaginationControls } from "../components/PaginationControls";
import { Button } from "../components/ui/Button";
import { ConfirmDialog } from "../components/ui/ConfirmDialog";
import {
  EmptyState,
  ErrorNotice,
  SkeletonRows,
} from "../components/ui/Feedback";
import {
  CitationIcon,
  SemanticSearchIcon,
} from "../components/icons/TopicIcons";
import { roleHome } from "../utils/roles";
import { formatDate } from "../utils/format";
import { sourceLocation } from "../utils/documentFormat";
import "../components/learning/learning.css";

const PAGE_SIZE = 12;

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

  return (
    <div className="notebook-page">
      <PageHeader
        eyebrow="SỔ TAY"
        title="Sổ tay trích dẫn"
        description="Những đoạn nguồn bạn đã lưu từ câu trả lời, kèm câu hỏi gốc và ghi chú riêng. Chỉ bạn xem được."
      />
      <div className="collection-search ti-host notebook-search">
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
      ) : page.data.total === 0 ? (
        <EmptyState
          art={q ? "search" : "documents"}
          title={q ? "Không có mục phù hợp" : "Sổ tay còn trống"}
          description={
            q
              ? "Thử từ khóa khác hoặc xóa ô tìm kiếm."
              : "Trong một hội thoại, bấm biểu tượng dấu trang trên thẻ nguồn để lưu đoạn đó vào đây."
          }
        >
          {!q && (
            <Link
              className="button button-outline"
              to={`${base}/conversations`}
            >
              Mở hội thoại
            </Link>
          )}
        </EmptyState>
      ) : (
        <>
          <ul className="note-grid">
            {page.data.items.map((entry) => (
              <NoteCard
                key={entry.id}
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

function NoteCard({
  entry,
  base,
  onDelete,
  onSaved,
}: {
  entry: SavedCitation;
  base: string;
  onDelete: () => void;
  onSaved: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState(entry.note ?? "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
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
    <li className="note-card">
      <div className="note-top">
        <CitationIcon size={16} />
        <strong className="note-doc" title={entry.document_name}>
          {entry.document_name}
        </strong>
        <span className="note-page">
          {sourceLocation(entry.document_name, entry.page_number)}
        </span>
      </div>
      <p className="note-question">
        <span>Câu hỏi:</span> {entry.question}
      </p>
      {entry.excerpt && (
        <blockquote className="note-excerpt">{entry.excerpt}</blockquote>
      )}
      {editing ? (
        <div className="note-edit">
          <label className="sr-only" htmlFor={`note-${entry.id}`}>
            Ghi chú
          </label>
          <textarea
            id={`note-${entry.id}`}
            rows={3}
            maxLength={4000}
            value={note}
            placeholder="Điều bạn muốn nhớ về đoạn này…"
            onChange={(event) => setNote(event.target.value)}
          />
          {error && <ErrorNotice message={error} />}
          <div className="note-actions">
            <Button
              variant="ghost"
              disabled={pending}
              onClick={() => setEditing(false)}
            >
              Hủy
            </Button>
            <Button disabled={pending} onClick={() => void save()}>
              {pending ? "Đang lưu…" : "Lưu ghi chú"}
            </Button>
          </div>
        </div>
      ) : (
        entry.note && <p className="note-text">{entry.note}</p>
      )}
      <div className="note-foot">
        <span className="muted text-xs">
          {`Lưu ${formatDate(entry.created_at)}`}
        </span>
        <Link
          className="note-link"
          to={`${base}/conversations/${entry.conversation_id}`}
        >
          Mở hội thoại
        </Link>
        {!editing && (
          <button
            type="button"
            className="icon-button"
            aria-label="Sửa ghi chú"
            onClick={() => setEditing(true)}
          >
            <Pencil size={14} />
          </button>
        )}
        <button
          type="button"
          className="icon-button"
          aria-label={`Bỏ ${entry.document_name} khỏi sổ tay`}
          onClick={onDelete}
        >
          <Trash2 size={14} />
        </button>
      </div>
    </li>
  );
}
