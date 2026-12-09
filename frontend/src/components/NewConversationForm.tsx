import { useId, useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useAsync } from "../hooks/useAsync";
import { documentApi } from "../api/documentApi";
import { subjectApi } from "../api/subjectApi";
import { conversationApi } from "../api/conversationApi";
import type { Conversation, ConversationScope } from "../types/domain";
import { scopeLabel, visibilityLabel } from "./DocumentStatus";
import { roleHome } from "../utils/roles";
import { Button } from "./ui/Button";
import { ErrorNotice, Loading } from "./ui/Feedback";
import "./new-conversation.css";

/** Match Vietnamese source names without requiring accents or exact casing. */
function searchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[đĐ]/g, "d")
    .toLocaleLowerCase("vi")
    .trim();
}

export function NewConversationForm({
  onCreated,
  onCancel,
}: {
  onCreated: (conversation: Conversation) => void;
  onCancel: () => void;
}) {
  const { currentUser } = useAuth();
  const descriptionId = useId();
  const selectedHintId = useId();
  const [scope, setScope] = useState<ConversationScope>("SUBJECT");
  const [query, setQuery] = useState("");
  const [targetId, setTargetId] = useState("");
  const [title, setTitle] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const resources = useAsync(() =>
    Promise.all([
      subjectApi.list(),
      documentApi.list({ processing_status: "READY" }),
    ]),
  );
  const subjectNames = new Map(
    resources.data?.[0].map((item) => [item.id, `${item.code} · ${item.name}`]),
  );
  const sourceChoices =
    scope === "SUBJECT"
      ? resources.data?.[0].map((item) => ({
          id: item.id,
          label: `${item.code} · ${item.name}`,
        }))
      : resources.data?.[1]
          .filter(
            (item) =>
              item.processing_status === "READY" &&
              (scope !== "PRIVATE_DOCUMENT" ||
                (item.visibility === "PRIVATE" &&
                  item.uploader_id === currentUser?.id)),
          )
          .map((item) => ({
            id: item.id,
            label: [
              item.file_name,
              item.subject_id ? subjectNames.get(item.subject_id) : undefined,
              visibilityLabel[item.visibility],
            ]
              .filter(Boolean)
              .join(" · "),
          }));
  const labelCounts = new Map<string, number>();
  sourceChoices?.forEach((item) => {
    labelCounts.set(item.label, (labelCounts.get(item.label) ?? 0) + 1);
  });
  const choices = (sourceChoices ?? []).map((item) => ({
    ...item,
    label:
      (labelCounts.get(item.label) ?? 0) > 1
        ? `${item.label} · ID ${item.id}`
        : item.label,
  }));
  const normalizedQuery = searchText(query);
  const filteredChoices = choices.filter((item) =>
    searchText(item.label).includes(normalizedQuery),
  );
  const selectedChoice = choices.find((item) => item.id === targetId);
  const selectedOutsideSearch =
    selectedChoice && !filteredChoices.some((item) => item.id === targetId);
  const sourceLabel = scope === "SUBJECT" ? "môn học" : "tài liệu";
  const base = currentUser ? roleHome[currentUser.role] : "";
  const libraryPath =
    scope === "SUBJECT"
      ? `${base}/subjects`
      : scope === "PRIVATE_DOCUMENT" && currentUser?.role === "STUDENT"
        ? `${base}/personal-documents`
        : `${base}/documents`;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Filtering must never silently replace a previously selected source.
    if (pending || !selectedChoice) return;
    setPending(true);
    setError("");
    try {
      const conversation = await conversationApi.create({
        scope,
        title: title.trim() || "Cuộc trò chuyện mới",
        ...(scope === "SUBJECT"
          ? { subject_id: selectedChoice.id }
          : { document_id: selectedChoice.id }),
      });
      onCreated(conversation);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Không tạo được hội thoại.",
      );
    } finally {
      setPending(false);
    }
  }
  return (
    <section className="panel mb-5 new-conversation">
      <div className="section-header">
        <div>
          <h2>Hội thoại mới</h2>
          <p className="new-conversation-subtitle">
            Chọn nguồn để câu trả lời bám đúng nội dung bạn đang học.
          </p>
        </div>
      </div>
      {resources.loading ? (
        <Loading />
      ) : resources.error ? (
        <ErrorNotice message={resources.error} retry={resources.reload} />
      ) : (
        <form onSubmit={submit} className="new-conversation-form">
          {error && <ErrorNotice message={error} />}
          <fieldset disabled={pending}>
            <div className="new-conversation-scope-row">
              <label>
                Phạm vi hỏi đáp
                <select
                  value={scope}
                  onChange={(event) => {
                    setScope(event.target.value as ConversationScope);
                    setTargetId("");
                    setQuery("");
                    setError("");
                  }}
                >
                  {Object.entries(scopeLabel).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Tìm nguồn hỏi đáp
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  onKeyDown={(event) => {
                    // Enter in a search field refines sources; it must not
                    // implicitly submit the surrounding creation form.
                    if (event.key === "Enter") event.preventDefault();
                  }}
                  placeholder={
                    scope === "SUBJECT"
                      ? "Tìm tên hoặc mã môn học…"
                      : "Tìm tên PDF hoặc môn học…"
                  }
                  aria-describedby={descriptionId}
                />
              </label>
            </div>
            <div className="new-conversation-source">
              <label>
                {scope === "SUBJECT" ? "Môn học" : "Tài liệu sẵn sàng"}
                <select
                  name="target"
                  required
                  value={selectedChoice?.id ?? ""}
                  disabled={!choices.length}
                  onChange={(event) => setTargetId(event.target.value)}
                  aria-describedby={
                    selectedOutsideSearch
                      ? `${descriptionId} ${selectedHintId}`
                      : descriptionId
                  }
                >
                  <option value="">Chọn {sourceLabel}</option>
                  {selectedOutsideSearch && (
                    <option value={selectedChoice.id}>
                      {selectedChoice.label} (Đang chọn)
                    </option>
                  )}
                  {filteredChoices.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
              <p
                id={descriptionId}
                className="new-conversation-source-count"
                role="status"
              >
                {filteredChoices.length} / {choices.length} {sourceLabel}
                {scope !== "SUBJECT" && " sẵn sàng"}
              </p>
              {selectedOutsideSearch && (
                <p id={selectedHintId} className="new-conversation-selected">
                  Nguồn đã chọn được giữ nguyên:{" "}
                  <strong>{selectedChoice.label}</strong>. Đổi lựa chọn bên trên
                  nếu bạn muốn dùng nguồn khác.
                </p>
              )}
              {!choices.length ? (
                <div className="new-conversation-empty">
                  <strong>Chưa có {sourceLabel} phù hợp</strong>
                  <p>
                    {scope === "SUBJECT"
                      ? "Kiểm tra danh sách môn học được phép truy cập trước khi bắt đầu."
                      : "Chỉ PDF đã xử lý xong và bạn được phép truy cập mới xuất hiện ở đây."}
                  </p>
                  <Link to={libraryPath} className="text-link">
                    {scope === "SUBJECT"
                      ? "Xem môn học"
                      : "Mở thư viện tài liệu"}
                  </Link>
                </div>
              ) : !filteredChoices.length ? (
                <div className="new-conversation-empty">
                  <strong>Không tìm thấy nguồn phù hợp</strong>
                  <p>
                    Thử tên PDF, tên hoặc mã môn học. Bạn có thể tìm không dấu.
                  </p>
                  <Button variant="outline" onClick={() => setQuery("")}>
                    Xóa tìm kiếm
                  </Button>
                </div>
              ) : null}
            </div>
            <label>
              Tên hội thoại (không bắt buộc)
              <input
                name="title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                maxLength={200}
                placeholder="Ví dụ: Ôn tập chương 1"
              />
            </label>
            <p className="muted text-xs">
              Câu trả lời chỉ sử dụng tài liệu trong phạm vi bạn chọn và được
              phép truy cập.
            </p>
            <div className="new-conversation-actions">
              <Button type="submit" disabled={pending || !selectedChoice}>
                {pending ? "Đang tạo…" : "Tạo hội thoại"}
              </Button>
              <Button variant="outline" onClick={onCancel} disabled={pending}>
                Hủy
              </Button>
            </div>
          </fieldset>
        </form>
      )}
    </section>
  );
}
