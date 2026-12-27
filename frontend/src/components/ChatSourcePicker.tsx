import { useEffect, useRef, useState } from "react";
import { Files } from "lucide-react";
import { conversationApi } from "../api/conversationApi";
import { documentApi } from "../api/documentApi";
import { useAuth } from "../contexts/AuthContext";
import { useAsync } from "../hooks/useAsync";
import type { Conversation } from "../types/domain";
import { documentFormat } from "../utils/documentFormat";
import { pushToast } from "../utils/toastStore";
import { Button } from "./ui/Button";
import "./chat-source-picker.css";

export function ChatSourcePicker({
  conversation,
  disabled,
  onUpdated,
}: {
  conversation: Conversation;
  disabled?: boolean;
  onUpdated: () => void;
}) {
  const { currentUser } = useAuth();
  const subjectId = conversation.subject_id;
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const wrapRef = useRef<HTMLDivElement>(null);

  const docs = useAsync(
    () =>
      subjectId
        ? Promise.all([
            documentApi
              .list({ subject_id: subjectId, processing_status: "READY" })
              .catch(() => []),
            currentUser?.id
              ? documentApi
                  .list({
                    visibility: "PRIVATE",
                    uploader_id: currentUser.id,
                    processing_status: "READY",
                  })
                  .catch(() => [])
              : Promise.resolve([]),
          ]).then(([subjectDocs, privateDocs]) => {
            const byId = new Map(subjectDocs.map((d) => [d.id, d]));
            privateDocs.forEach((d) => byId.set(d.id, d));
            return Array.from(byId.values());
          })
        : Promise.resolve([]),
    [subjectId, currentUser?.id],
  );

  const available = (docs.data ?? [])
    .filter(
      (item) =>
        item.processing_status === "READY" &&
        ((item.subject_id === subjectId && item.visibility !== "PRIVATE") ||
          (item.visibility === "PRIVATE" &&
            item.uploader_id === currentUser?.id)),
    )
    .sort(
      (a, b) =>
        Number(a.visibility === "PRIVATE") - Number(b.visibility === "PRIVATE"),
    );

  const sharedIds = available
    .filter((item) => item.visibility !== "PRIVATE")
    .map((item) => item.id);

  const persisted = conversation.selected_document_ids ?? null;
  const [draftIds, setDraftIds] = useState<string[] | null>(persisted);

  useEffect(() => {
    setDraftIds(conversation.selected_document_ids ?? null);
  }, [conversation.id, conversation.selected_document_ids]);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    function onClick(event: MouseEvent) {
      if (
        wrapRef.current &&
        event.target instanceof Node &&
        !wrapRef.current.contains(event.target)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, [open]);

  if (conversation.scope !== "SUBJECT" || !subjectId) return null;

  const activeDraft = draftIds ?? sharedIds;
  const effectiveCount = persisted ? persisted.length : sharedIds.length;
  const label = !docs.data
    ? "Nguồn môn học"
    : persisted
      ? `Nguồn: ${persisted.length}/${available.length} tệp`
      : `Nguồn: Tất cả (${sharedIds.length})`;

  function toggleDoc(docId: string) {
    const base = draftIds ?? sharedIds;
    const next = base.includes(docId)
      ? base.filter((id) => id !== docId)
      : [...base, docId];
    setDraftIds(next);
    setError("");
  }

  async function apply(nextIds: string[] | null) {
    if (nextIds !== null && nextIds.length === 0) {
      setError("Chọn ít nhất 1 tài liệu hoặc bấm Mặc định toàn môn.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await conversationApi.updateSources(conversation.id, nextIds);
      setOpen(false);
      onUpdated();
      pushToast({
        tone: "success",
        title:
          nextIds === null
            ? "Đã chuyển sang hỏi chung tất cả tài liệu môn học."
            : `Đã chọn ${nextIds.length} tài liệu làm nguồn hỏi đáp.`,
      });
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Không cập nhật được nguồn tài liệu.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="chat-source-picker-wrap" ref={wrapRef}>
      <button
        type="button"
        className="chat-source-trigger"
        disabled={disabled}
        data-filtered={persisted ? "" : undefined}
        aria-expanded={open}
        aria-label={`Chọn tài liệu nguồn trong môn (${effectiveCount} tệp)`}
        onClick={() => {
          setDraftIds(conversation.selected_document_ids ?? null);
          setError("");
          setOpen((prev) => !prev);
        }}
      >
        <Files size={14} aria-hidden="true" />
        <span className="chat-source-label">{label}</span>
      </button>

      {open && (
        <div
          className="chat-source-popover"
          role="dialog"
          aria-label="Chọn bộ tài liệu hỏi đáp"
        >
          <div className="csp-head">
            <h2 className="csp-title">Bộ tài liệu dùng để trả lời</h2>
            <div className="csp-tools">
              {draftIds !== null && (
                <button
                  type="button"
                  className="csp-tool"
                  disabled={saving}
                  onClick={() => void apply(null)}
                >
                  Mặc định toàn môn
                </button>
              )}
              {available.length > 0 && (
                <button
                  type="button"
                  className="csp-tool"
                  disabled={saving}
                  onClick={() =>
                    setDraftIds(
                      activeDraft.length === available.length
                        ? []
                        : available.map((item) => item.id),
                    )
                  }
                >
                  {activeDraft.length === available.length
                    ? "Bỏ chọn hết"
                    : "Chọn tất cả"}
                </button>
              )}
            </div>
          </div>

          {available.length === 0 ? (
            <p className="csp-hint">
              Chưa có tài liệu Sẵn sàng nào trong môn học này.
            </p>
          ) : (
            <ul className="csp-list">
              {available.map((doc) => {
                const checked = activeDraft.includes(doc.id);
                return (
                  <li key={doc.id}>
                    <label
                      className={`csp-item${checked ? " is-checked" : ""}`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={saving}
                        onChange={() => toggleDoc(doc.id)}
                      />
                      <span className="csp-format">
                        {documentFormat(doc.file_name)}
                      </span>
                      <span className="csp-name" title={doc.file_name}>
                        {doc.file_name}
                      </span>
                      {doc.visibility === "PRIVATE" && (
                        <span className="csp-private">Của bạn</span>
                      )}
                    </label>
                  </li>
                );
              })}
            </ul>
          )}

          {error && (
            <p className="csp-error" role="alert">
              {error}
            </p>
          )}

          <div className="csp-foot">
            <p className="csp-hint">
              {draftIds === null
                ? `Mặc định toàn môn (${sharedIds.length} tệp)`
                : `Đang chọn ${draftIds.length}/${available.length} tệp`}
            </p>
            <Button
              disabled={
                saving ||
                available.length === 0 ||
                (draftIds !== null && draftIds.length === 0)
              }
              onClick={() => void apply(draftIds)}
            >
              {saving ? "Đang lưu…" : "Áp dụng"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
