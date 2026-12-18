import { useState } from "react";
import "./collections.css";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Download, RefreshCw, Trash2 } from "lucide-react";
import {
  ChatAskIcon,
  SemanticSearchIcon,
  UploadIcon,
} from "../components/icons/TopicIcons";
import { documentApi, type DocumentUploadResult } from "../api/documentApi";
import { ApiError } from "../api/http";
import { subjectApi } from "../api/subjectApi";
import { teachingApi } from "../api/learningApi";
import { conversationApi } from "../api/conversationApi";
import { useAuth } from "../contexts/AuthContext";
import { useAsync } from "../hooks/useAsync";
import { useDocumentProcessing } from "../hooks/useDocumentProcessing";
import { useDebouncedValue } from "../hooks/useCollectionPage";
import { roleHome } from "../utils/roles";
import { formatBytes, formatDate, saveBlob } from "../utils/format";
import { documentFormat } from "../utils/documentFormat";
import type { Document, DocumentProcessingStatus } from "../types/domain";
import { PageHeader } from "../components/PageHeader";
import {
  DocumentStatus,
  visibilityLabel,
  statusLabel,
} from "../components/DocumentStatus";
import { UploadDocumentForm } from "../components/UploadDocumentForm";
import { DocumentProcessingDetails } from "../components/DocumentProcessingDetails";
import { Button } from "../components/ui/Button";
import {
  EmptyState,
  ErrorNotice,
  SkeletonRows,
} from "../components/ui/Feedback";
import { ConfirmDialog } from "../components/ui/ConfirmDialog";
import { PaginationControls } from "../components/PaginationControls";
import { AdminDocumentsPage } from "./AdminDocumentsPage";
export function DocumentsPage({
  personalOnly = false,
}: {
  personalOnly?: boolean;
}) {
  const { currentUser } = useAuth();
  return currentUser?.role === "ADMIN" ? (
    <AdminDocumentsPage />
  ) : (
    <ExistingDocumentsPage personalOnly={personalOnly} />
  );
}
function ExistingDocumentsPage({
  personalOnly = false,
}: {
  personalOnly?: boolean;
}) {
  const { currentUser } = useAuth();
  const user = currentUser!;
  const base = roleHome[user.role];
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [mine, setMine] = useState(false);
  const [status, setStatus] = useState(() => params.get("status") ?? "");
  const [search, setSearch] = useState("");
  const q = useDebouncedValue(search.trim());
  const [uploading, setUploading] = useState(false);
  const [uploadPending, setUploadPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [deleting, setDeleting] = useState<Document | null>(null);
  const [pending, setPending] = useState("");
  const subjectId = personalOnly ? "" : params.get("subject_id") || "";
  const subjects = useAsync(() => subjectApi.list());
  const lecturer = user.role === "LECTURER";
  // Lecturers see the subjects they teach first and share with them by default.
  const teaching = useAsync(
    () => (lecturer ? teachingApi.subjects() : Promise.resolve([])),
    [lecturer],
  );
  const teachingIds = (teaching.data ?? []).map((row) => row.subject_id);
  const teachingSubjects = (subjects.data ?? []).filter((subject) =>
    teachingIds.includes(subject.id),
  );
  const otherSubjects = (subjects.data ?? []).filter(
    (subject) => !teachingIds.includes(subject.id),
  );
  const documents = useDocumentProcessing(
    {
      subject_id: subjectId || undefined,
      uploader_id: personalOnly || mine ? user.id : undefined,
      visibility: personalOnly ? "PRIVATE" : undefined,
      processing_status: status
        ? (status as DocumentProcessingStatus)
        : undefined,
      q: q || undefined,
    },
    user.id,
  );
  const visible = documents.data;
  function uploaded(document: DocumentUploadResult) {
    documents.upsert(document);
    setNotice("");
    if (document.processing_status === "FAILED") {
      setError(
        document.reused
          ? "Tài liệu này đã có trong thư viện nhưng xử lý trước đó thất bại. Thử xử lý lại từ danh sách tài liệu."
          : "Có tài liệu đã lưu nhưng xử lý thất bại. Xem hướng dẫn trong danh sách và thử xử lý lại.",
      );
    } else {
      setError("");
      setNotice(
        document.reused
          ? "Tài liệu này đã có trong thư viện với cùng phạm vi chia sẻ. Hệ thống giữ nguyên bản đã lưu."
          : document.processing_status === "READY"
            ? "Tài liệu đã được xử lý và sẵn sàng để hỏi đáp."
            : "Đã lưu tài liệu. Máy chủ tiếp tục xử lý; bạn có thể theo dõi tiến độ trong danh sách.",
      );
    }
  }
  async function retry(document: Document) {
    setPending(document.id);
    setError("");
    setNotice("");
    try {
      documents.upsert(await documentApi.retry(document.id));
      setNotice("Đã xếp hàng xử lý lại. Máy chủ sẽ tiếp tục xử lý tài liệu.");
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Không xử lý lại được tài liệu.",
      );
      if (failure instanceof ApiError && failure.status === 409) {
        try {
          await documents.refresh(document.id);
        } catch {
          /* Keep the current row available. */
        }
      }
    } finally {
      setPending("");
    }
  }
  async function ask(document: Document) {
    setPending(document.id);
    setError("");
    try {
      const conversation = await conversationApi.create({
        title: Array.from(document.file_name).slice(0, 200).join(""),
        scope:
          document.visibility === "PRIVATE" && document.uploader_id === user.id
            ? "PRIVATE_DOCUMENT"
            : "DOCUMENT",
        document_id: document.id,
      });
      navigate(`${base}/conversations/${conversation.id}`);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Không tạo được hội thoại.",
      );
    } finally {
      setPending("");
    }
  }
  async function download(document: Document) {
    setPending(document.id);
    setError("");
    try {
      saveBlob(await documentApi.download(document.id), document.file_name);
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : "Không tải được tài liệu.",
      );
    } finally {
      setPending("");
    }
  }
  return (
    <div className="collection-page document-collection">
      <PageHeader
        eyebrow="THƯ VIỆN"
        title={personalOnly ? "Tài liệu cá nhân" : "Tài liệu học tập"}
        description={
          personalOnly
            ? "Quản lý tài liệu riêng tư, theo dõi xử lý và bắt đầu hỏi đáp cá nhân."
            : user.role === "STUDENT"
              ? "Tài liệu môn học được chia sẻ và những tài liệu riêng tư của bạn."
              : "Tải PDF hoặc Word lên, theo dõi xử lý và quản lý tài liệu trong phạm vi quyền hạn."
        }
        action={
          <Button
            disabled={uploadPending}
            onClick={() => {
              setUploading((value) => !value);
              setError("");
            }}
          >
            <UploadIcon size={17} />
            Tải tài liệu lên
          </Button>
        }
      />
      {error && (
        <div className="mb-4">
          <ErrorNotice message={error} />
        </div>
      )}
      {notice && (
        <p role="status" className="success-notice mb-4">
          {notice}
        </p>
      )}
      {uploading && (
        <UploadDocumentForm
          role={user.role}
          subjects={subjects.data ?? []}
          defaultVisibility={lecturer ? "SUBJECT" : "PRIVATE"}
          defaultSubjectId={
            lecturer
              ? subjectId || (teachingIds.length === 1 ? teachingIds[0] : "")
              : ""
          }
          teachingSubjectIds={teachingIds}
          onUploaded={uploaded}
          onCancel={() => setUploading(false)}
          onPendingChange={setUploadPending}
        />
      )}
      <section
        className="panel collection-surface"
        aria-busy={documents.refreshing}
      >
        <div className="collection-toolbar">
          {!personalOnly && (
            <div className="segmented" aria-label="Phạm vi tài liệu">
              <button
                aria-pressed={!mine}
                className={!mine ? "selected" : ""}
                onClick={() => setMine(false)}
              >
                Tất cả
              </button>
              <button
                aria-pressed={mine}
                className={mine ? "selected" : ""}
                onClick={() => setMine(true)}
              >
                Của tôi
              </button>
            </div>
          )}
          <div className="collection-search ti-host">
            <SemanticSearchIcon size={18} />
            <label className="sr-only" htmlFor="document-search">
              Tìm tài liệu
            </label>
            <input
              id="document-search"
              type="search"
              maxLength={255}
              className="search-input"
              placeholder="Tìm theo tên tài liệu…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          <div className="collection-filters">
            {!personalOnly && (
              <>
                <label className="sr-only" htmlFor="subject-filter">
                  Lọc môn học
                </label>
                <select
                  id="subject-filter"
                  className="compact-select"
                  value={subjectId}
                  onChange={(event) =>
                    setParams(
                      event.target.value
                        ? { subject_id: event.target.value }
                        : {},
                    )
                  }
                >
                  <option value="">Tất cả môn học</option>
                  {teachingSubjects.length > 0 ? (
                    <>
                      <optgroup label="Môn tôi phụ trách">
                        {teachingSubjects.map((subject) => (
                          <option key={subject.id} value={subject.id}>
                            {subject.name}
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label="Môn khác">
                        {otherSubjects.map((subject) => (
                          <option key={subject.id} value={subject.id}>
                            {subject.name}
                          </option>
                        ))}
                      </optgroup>
                    </>
                  ) : (
                    subjects.data?.map((subject) => (
                      <option key={subject.id} value={subject.id}>
                        {subject.name}
                      </option>
                    ))
                  )}
                </select>
              </>
            )}
            <label className="sr-only" htmlFor="status-filter">
              Lọc trạng thái
            </label>
            <select
              id="status-filter"
              className="compact-select"
              value={status}
              onChange={(event) => setStatus(event.target.value)}
            >
              <option value="">Mọi trạng thái</option>
              {Object.entries(statusLabel).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <Button
              variant="ghost"
              onClick={documents.reload}
              aria-label="Làm mới tài liệu"
            >
              <RefreshCw size={16} />
            </Button>
          </div>
        </div>
        {subjects.error && (
          <ErrorNotice message={subjects.error} retry={subjects.reload} />
        )}
        {documents.pollError && (
          <p role="status" className="muted mb-3 text-xs">
            {documents.pollError}
          </p>
        )}
        {documents.trackedIds.length > 0 && (
          <p role="status" className="muted mb-3 text-xs">
            {documents.trackedIds.length} tài liệu vừa cập nhật được giữ để bạn
            theo dõi, ngoài kết quả của trang hiện tại.
          </p>
        )}
        {documents.error && documents.data !== undefined && (
          <ErrorNotice message={documents.error} retry={documents.reload} />
        )}
        <div className="collection-summary">
          <h2>Danh sách tài liệu</h2>
          <p
            className="collection-result-count"
            data-testid="library-result-count"
          >
            {documents.total !== undefined
              ? `${documents.total} tài liệu${q || status || subjectId || mine ? " phù hợp" : ""}`
              : documents.error
                ? "Chưa tải được số kết quả"
                : "Đang tải…"}
          </p>
        </div>
        {documents.loading && !documents.error ? (
          <SkeletonRows label="Đang tải tài liệu…" />
        ) : documents.error && documents.data === undefined ? (
          <ErrorNotice message={documents.error} retry={documents.reload} />
        ) : visible?.length ? (
          <div
            className="table-scroll"
            role="region"
            aria-label="Danh sách tài liệu"
            tabIndex={0}
          >
            <table className="document-library-table">
              <thead>
                <tr>
                  <th>Tài liệu</th>
                  <th>Phạm vi</th>
                  <th>Trạng thái</th>
                  <th>Ngày tải lên</th>
                  <th className="text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((document) => (
                  <tr key={document.id}>
                    <td>
                      <div className="flex gap-3 items-center">
                        <span
                          className="file-symbol"
                          data-format={documentFormat(document.file_name)}
                        >
                          {documentFormat(document.file_name)}
                        </span>
                        <div className="document-file-metadata">
                          <p
                            className="document-file-name"
                            title={document.file_name}
                          >
                            {document.file_name}
                          </p>
                          <p className="document-file-details">
                            {formatBytes(document.file_size)}
                            {document.uploader_id === user.id
                              ? " · Của bạn"
                              : ""}
                            {document.subject_id &&
                              ` · ${subjects.data?.find((subject) => subject.id === document.subject_id)?.code ?? "Môn học"}`}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td>
                      <span className="badge">
                        {visibilityLabel[document.visibility]}
                      </span>
                    </td>
                    <td>
                      <DocumentStatus status={document.processing_status} />
                      <DocumentProcessingDetails document={document} />
                    </td>
                    <td className="muted whitespace-nowrap">
                      {formatDate(document.created_at)}
                    </td>
                    <td>
                      <div className="row-actions collection-row-actions justify-end">
                        {document.processing_status === "FAILED" &&
                          (document.uploader_id === user.id ||
                            user.role === "ADMIN") && (
                            <Button
                              variant="outline"
                              disabled={!!pending}
                              onClick={() => void retry(document)}
                              aria-label={`Thử xử lý lại ${document.file_name}`}
                            >
                              <RefreshCw size={14} />
                              {pending === document.id
                                ? "Đang gửi…"
                                : "Thử xử lý lại"}
                            </Button>
                          )}
                        {user.role !== "ADMIN" && (
                          <Button
                            variant="outline"
                            disabled={
                              document.processing_status !== "READY" ||
                              !!pending
                            }
                            onClick={() => void ask(document)}
                          >
                            <ChatAskIcon size={15} />
                            Hỏi đáp
                          </Button>
                        )}
                        <button
                          className="icon-button"
                          onClick={() => void download(document)}
                          disabled={!!pending}
                          aria-label={`Tải ${document.file_name}`}
                        >
                          <Download size={16} />
                        </button>
                        {(document.uploader_id === user.id ||
                          user.role === "ADMIN") && (
                          <button
                            className="icon-button danger"
                            onClick={() => setDeleting(document)}
                            disabled={!!pending}
                            aria-label={`Xóa ${document.file_name}`}
                          >
                            <Trash2 size={16} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            art={q || status || subjectId || mine ? "search" : "documents"}
            title={
              q || status || subjectId || mine
                ? "Không có tài liệu phù hợp"
                : "Chưa có tài liệu trong danh sách"
            }
            description={
              q || status || subjectId || mine
                ? "Thử tên khác hoặc xóa bộ lọc để xem lại danh sách."
                : "Tải PDF hoặc Word lên để đọc, theo dõi xử lý và bắt đầu hỏi đáp."
            }
          >
            {q || status || subjectId || mine ? (
              <Button
                variant="outline"
                onClick={() => {
                  setSearch("");
                  setStatus("");
                  setMine(false);
                  setParams({});
                }}
              >
                Xóa bộ lọc
              </Button>
            ) : (
              <Button onClick={() => setUploading(true)}>
                Tải tài liệu đầu tiên
              </Button>
            )}
          </EmptyState>
        )}
        <PaginationControls
          total={documents.total}
          offset={documents.offset}
          limit={documents.limit}
          onOffsetChange={documents.setOffset}
          loading={documents.refreshing}
          noun="tài liệu"
        />
      </section>
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        title="Xóa tài liệu?"
        description={`“${deleting?.file_name ?? ""}” sẽ bị xóa cùng các chunk, vector và hội thoại gắn trực tiếp với tài liệu. Thao tác không thể hoàn tác.`}
        confirmLabel="Xóa tài liệu"
        onConfirm={async () => {
          if (deleting) {
            await documentApi.delete(deleting.id);
            documents.remove(deleting.id);
          }
        }}
      />
    </div>
  );
}
