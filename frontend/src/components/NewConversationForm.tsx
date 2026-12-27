import { useId, useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";
import { FileText, Lock } from "lucide-react";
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
import { toneOf } from "../utils/coverTone";
import "../pages/covers.css";
import "./new-conversation.css";
import "./qa-desk.css";
import { documentFormat } from "../utils/documentFormat";
import { PaperSelect } from "./ui/PaperSelect";

/** Match Vietnamese source names without requiring accents or exact casing. */
function searchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[đĐ]/g, "d")
    .toLocaleLowerCase("vi")
    .trim();
}

/**
 * The chosen source as a small object on the desk: a notebook for a
 * subject, a PDF sheet for one document, a locked folder for a private
 * one. It is decoration only; the form below says the same in words.
 */
function SourcePreview({
  scope,
  code,
  name,
  tone,
}: {
  scope: ConversationScope;
  code?: string;
  name?: string;
  tone?: number;
}) {
  const ready = Boolean(name);
  return (
    <div className="qa-stage" aria-hidden="true">
      <div
        key={scope}
        className="qa-object"
        data-scope={scope}
        data-ready={ready || undefined}
        data-tone={tone}
      >
        {scope === "SUBJECT" ? (
          <span className="qa-nb">
            <span className="qa-nb-pages" />
            <span className="qa-nb-cover">
              <span className="qa-nb-rings" />
              <span className="qa-code">{code ?? "MÔN"}</span>
              <span className="qa-name" key={name ?? ""}>
                {name ?? "Chọn môn học"}
              </span>
            </span>
          </span>
        ) : scope === "DOCUMENT" ? (
          <span className="qa-doc">
            <span className="qa-doc-under" />
            <span className="qa-doc-sheet">
              <span className="qa-doc-fold" />
              <span className="qa-doc-badge">
                <FileText size={14} /> PDF
              </span>
              <span className="qa-name" key={name ?? ""}>
                {name ?? "Chọn tài liệu"}
              </span>
              {code && <span className="qa-code">{code}</span>}
              <span className="qa-doc-lines" />
            </span>
          </span>
        ) : (
          <span className="qa-folder">
            <span className="qa-folder-back" />
            <span className="qa-folder-paper" />
            <span className="qa-folder-front">
              <span className="qa-folder-lock">
                <Lock size={14} /> Riêng tư
              </span>
              <span className="qa-name" key={name ?? ""}>
                {name ?? "Chọn tài liệu của bạn"}
              </span>
            </span>
          </span>
        )}
        <span className="qa-bubble" data-kind="q">
          ?
        </span>
        <span className="qa-bubble" data-kind="a">
          <i />
          <i />
          <i />
        </span>
      </div>
      <span className="qa-floor" />
    </div>
  );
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
  const [customDocIds, setCustomDocIds] = useState<string[] | null>(null);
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
  const pickedSubject =
    scope === "SUBJECT" && selectedChoice
      ? resources.data?.[0].find((item) => item.id === selectedChoice.id)
      : undefined;
  const subjectDocuments =
    pickedSubject && resources.data?.[1]
      ? resources.data[1]
          .filter(
            (item) =>
              item.processing_status === "READY" &&
              ((item.subject_id === pickedSubject.id &&
                item.visibility !== "PRIVATE") ||
                (item.visibility === "PRIVATE" &&
                  item.uploader_id === currentUser?.id)),
          )
          .sort(
            (a, b) =>
              Number(a.visibility === "PRIVATE") -
              Number(b.visibility === "PRIVATE"),
          )
      : [];
  const sharedSubjectIds = subjectDocuments
    .filter((item) => item.visibility !== "PRIVATE")
    .map((item) => item.id);
  const activeDocIds = customDocIds ?? sharedSubjectIds;
  const emptyCustomSelection =
    scope === "SUBJECT" && customDocIds !== null && customDocIds.length === 0;

  function toggleSubjectDoc(docId: string) {
    const baseIds = customDocIds ?? sharedSubjectIds;
    const next = baseIds.includes(docId)
      ? baseIds.filter((id) => id !== docId)
      : [...baseIds, docId];
    setCustomDocIds(next);
  }
  const pickedDocument =
    scope !== "SUBJECT" && selectedChoice
      ? resources.data?.[1].find((item) => item.id === selectedChoice.id)
      : undefined;
  const documentSubject = pickedDocument?.subject_id
    ? resources.data?.[0].find((item) => item.id === pickedDocument.subject_id)
    : undefined;
  const toneSource = pickedSubject ?? documentSubject;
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
    if (pending || !selectedChoice || emptyCustomSelection) return;
    setPending(true);
    setError("");
    try {
      const conversation = await conversationApi.create({
        scope,
        title: title.trim() || "Cuộc trò chuyện mới",
        ...(scope === "SUBJECT"
          ? {
              subject_id: selectedChoice.id,
              ...(customDocIds !== null
                ? { selected_document_ids: customDocIds }
                : {}),
            }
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
        <div className="qa-desk">
          <SourcePreview
            scope={scope}
            code={pickedSubject?.code ?? documentSubject?.code}
            name={pickedSubject?.name ?? pickedDocument?.file_name}
            tone={toneSource ? toneOf(toneSource.major_id) : undefined}
          />
          <form onSubmit={submit} className="new-conversation-form">
            {error && <ErrorNotice message={error} />}
            <fieldset disabled={pending}>
              <div className="new-conversation-scope-row">
                <label>
                  Phạm vi hỏi đáp
                  <PaperSelect
                    value={scope}
                    onChange={(event) => {
                      setScope(event.target.value as ConversationScope);
                      setTargetId("");
                      setCustomDocIds(null);
                      setQuery("");
                      setError("");
                    }}
                  >
                    {Object.entries(scopeLabel).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </PaperSelect>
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
                  <PaperSelect
                    name="target"
                    required
                    value={selectedChoice?.id ?? ""}
                    disabled={!choices.length}
                    onChange={(event) => {
                      setTargetId(event.target.value);
                      setCustomDocIds(null);
                    }}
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
                  </PaperSelect>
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
                    <strong>{selectedChoice.label}</strong>. Đổi lựa chọn bên
                    trên nếu bạn muốn dùng nguồn khác.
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
                      Thử tên PDF, tên hoặc mã môn học. Bạn có thể tìm không
                      dấu.
                    </p>
                    <Button variant="outline" onClick={() => setQuery("")}>
                      Xóa tìm kiếm
                    </Button>
                  </div>
                ) : null}
              </div>
              {scope === "SUBJECT" &&
                pickedSubject &&
                subjectDocuments.length > 0 && (
                  <div
                    className="nc-doc-picker"
                    role="group"
                    aria-label="Chọn bộ tài liệu trong môn"
                  >
                    <div className="nc-doc-picker-head">
                      <span className="nc-doc-picker-status">
                        {customDocIds === null
                          ? `Hỏi chung tất cả tài liệu môn (${sharedSubjectIds.length} tệp)`
                          : `Đang chọn ${customDocIds.length}/${subjectDocuments.length} tài liệu`}
                      </span>
                      <div className="nc-doc-picker-tools">
                        {customDocIds !== null && (
                          <button
                            type="button"
                            className="nc-doc-tool"
                            onClick={() => setCustomDocIds(null)}
                          >
                            Mặc định toàn môn
                          </button>
                        )}
                        <button
                          type="button"
                          className="nc-doc-tool"
                          onClick={() =>
                            setCustomDocIds(
                              activeDocIds.length === subjectDocuments.length
                                ? []
                                : subjectDocuments.map((doc) => doc.id),
                            )
                          }
                        >
                          {activeDocIds.length === subjectDocuments.length
                            ? "Bỏ chọn hết"
                            : "Chọn tất cả"}
                        </button>
                      </div>
                    </div>
                    <ul className="nc-doc-list">
                      {subjectDocuments.map((doc) => {
                        const checked = activeDocIds.includes(doc.id);
                        return (
                          <li key={doc.id}>
                            <label
                              className={`nc-doc-item${checked ? " is-checked" : ""}`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleSubjectDoc(doc.id)}
                              />
                              <span className="nc-doc-format">
                                {documentFormat(doc.file_name)}
                              </span>
                              <span
                                className="nc-doc-name"
                                title={doc.file_name}
                              >
                                {doc.file_name}
                              </span>
                              {doc.visibility === "PRIVATE" && (
                                <span className="nc-doc-private">Của bạn</span>
                              )}
                            </label>
                          </li>
                        );
                      })}
                    </ul>
                    {emptyCustomSelection && (
                      <p className="nc-doc-warn">
                        Chọn ít nhất 1 tài liệu hoặc bấm Mặc định toàn môn.
                      </p>
                    )}
                  </div>
                )}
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
                <Button
                  type="submit"
                  disabled={pending || !selectedChoice || emptyCustomSelection}
                >
                  {pending ? "Đang tạo…" : "Tạo hội thoại"}
                </Button>
                <Button variant="outline" onClick={onCancel} disabled={pending}>
                  Hủy
                </Button>
              </div>
            </fieldset>
          </form>
        </div>
      )}
    </section>
  );
}
