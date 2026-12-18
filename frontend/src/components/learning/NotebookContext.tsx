import { Bookmark, BookmarkCheck } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { notebookApi } from "../../api/learningApi";
import { pushToast } from "../../utils/toastStore";
import type { MessageSource } from "../../types/domain";

interface NotebookSaves {
  /** Source id to notebook entry id, for sources already saved. */
  saved: Record<string, string>;
  pending: string;
  toggle: (source: MessageSource) => Promise<void>;
}

const NotebookContext = createContext<NotebookSaves | null>(null);

/** Lets the source cards of one conversation save to the citation notebook. */
export function NotebookProvider({
  messageIds,
  children,
}: {
  messageIds: string[];
  children: ReactNode;
}) {
  const [saved, setSaved] = useState<Record<string, string>>({});
  const [pending, setPending] = useState("");
  const key = messageIds.join(",");
  useEffect(() => {
    // No messages yet means no source cards to mark.
    if (!key) return;
    let active = true;
    notebookApi
      .saved(key.split(","))
      .then((value) => {
        if (active) setSaved(value);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [key]);
  const toggle = useCallback(
    async (source: MessageSource) => {
      setPending(source.id);
      try {
        const entry = saved[source.id];
        if (entry) {
          await notebookApi.remove(entry);
          setSaved(({ [source.id]: _removed, ...rest }) => rest);
          pushToast({ tone: "info", title: "Đã bỏ khỏi sổ tay" });
        } else {
          const created = await notebookApi.save(source.id);
          setSaved((current) => ({ ...current, [source.id]: created.id }));
          pushToast({
            tone: "success",
            title: "Đã lưu vào sổ tay",
            detail: `${source.document_name} · trang ${source.page_number}`,
          });
        }
      } catch (failure) {
        pushToast({
          tone: "error",
          title: "Không cập nhật được sổ tay",
          detail: failure instanceof Error ? failure.message : undefined,
        });
      } finally {
        setPending("");
      }
    },
    [saved],
  );
  const value = useMemo(
    () => ({ saved, pending, toggle }),
    [saved, pending, toggle],
  );
  return (
    <NotebookContext.Provider value={value}>
      {children}
    </NotebookContext.Provider>
  );
}

/** Bookmark toggle shown on a source card inside a NotebookProvider. */
export function SaveSourceButton({ source }: { source: MessageSource }) {
  const notebook = useContext(NotebookContext);
  if (!notebook || !source.id) return null;
  const isSaved = Boolean(notebook.saved[source.id]);
  const Icon = isSaved ? BookmarkCheck : Bookmark;
  return (
    <button
      type="button"
      className="icon-button save-source"
      data-saved={isSaved || undefined}
      disabled={notebook.pending === source.id}
      aria-pressed={isSaved}
      aria-label={
        isSaved
          ? `Bỏ ${source.document_name} khỏi sổ tay`
          : `Lưu ${source.document_name} vào sổ tay`
      }
      title={isSaved ? "Đã lưu trong sổ tay" : "Lưu vào sổ tay"}
      onClick={() => void notebook.toggle(source)}
    >
      <Icon size={15} aria-hidden="true" />
    </button>
  );
}
