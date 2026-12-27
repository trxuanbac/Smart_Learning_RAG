import { useEffect, useState, type CSSProperties } from "react";
import "./collections.css";
import "./student-documents.css";
import "./covers.css";
import "./document-papers.css";
import "./ledger-3d.css";
import "./subjects.css";
import "./document-ledger.css";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  BookOpen,
  Download,
  Files,
  Globe,
  LockKeyhole,
  RefreshCw,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import {
  ChatAskIcon,
  SemanticSearchIcon,
  UploadIcon,
} from "../components/icons/TopicIcons";
import {
  documentApi,
  type DocumentFilters,
  type DocumentUploadResult,
} from "../api/documentApi";
import { ApiError } from "../api/http";
import { subjectApi } from "../api/subjectApi";
import { teachingApi } from "../api/learningApi";
import { conversationApi } from "../api/conversationApi";
import { useAuth } from "../contexts/AuthContext";
import { useAsync } from "../hooks/useAsync";
import { useDocumentProcessing } from "../hooks/useDocumentProcessing";
import { useSourcePreview } from "../hooks/useSourcePreview";
import { useDebouncedValue } from "../hooks/useCollectionPage";
import { cn } from "../utils/cn";
import { roleHome } from "../utils/roles";
import { toneOf } from "../utils/coverTone";
import { useDocumentTally } from "../hooks/useDocumentTally";
import { CountUp } from "../components/ui/CountUp";
import { formatBytes, formatDate, saveBlob } from "../utils/format";
import { documentFormat } from "../utils/documentFormat";
import type {
  Document,
  DocumentProcessingStatus,
  Subject,
} from "../types/domain";
import {
  DocumentStatus,
  visibilityLabel,
  statusLabel,
} from "../components/DocumentStatus";
import { UploadDocumentForm } from "../components/UploadDocumentForm";
import { DocumentProcessingDetails } from "../components/DocumentProcessingDetails";
import { SourcePreview } from "../components/SourcePreview";
import { Button } from "../components/ui/Button";
import {
  EmptyState,
  ErrorNotice,
  SkeletonRows,
} from "../components/ui/Feedback";
import { ConfirmDialog } from "../components/ui/ConfirmDialog";
import { PaginationControls } from "../components/PaginationControls";
import { AdminDocumentsPage } from "./AdminDocumentsPage";
import { PaperSelect } from "../components/ui/PaperSelect";

function DocumentFileSymbol({ format }: { format: string }) {
  return (
    <span className="file-symbol" data-format={format}>
      <svg
        width="42"
        height="48"
        viewBox="0 0 42 48"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path
          d="M7 2h18l11 11v29a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V6a4 4 0 0 1 4-4Z"
          fill="currentColor"
          fillOpacity=".07"
        />
        <path
          d="M25 2v8a3 3 0 0 0 3 3h8M10 13h7M10 19h17"
          strokeLinecap="round"
        />

        <rect
          x={format === "DOCX" ? 5 : 13}
          y="24"
          width={format === "DOCX" ? 36 : 28}
          height="16"
          rx="3"
          fill="currentColor"
          stroke="none"
        />
        <text
          x={format === "DOCX" ? 23 : 27}
          y="35.5"
          textAnchor="middle"
          fill="var(--surface)"
          stroke="none"
        >
          {format}
        </text>
      </svg>
    </span>
  );
}

/** Lecturer rows: the subject as a chip in its major's colour, then scope. */
function StaffDocumentScope({
  document,
  subject,
}: {
  document: Document;
  subject?: Subject;
}) {
  return (
    <div className="ldl-scope">
      {subject ? (
        <span className="adl-subject" data-tone={toneOf(subject.major_id)}>
          <span className="adl-subject-code">{subject.code}</span>
          <span className="adl-subject-name">{subject.name}</span>
        </span>
      ) : document.subject_id ? (
        <span className="adl-subject-name">Môn học không còn khả dụng</span>
      ) : null}
      <span className="badge adl-scope" data-scope={document.visibility}>
        {visibilityLabel[document.visibility]}
      </span>
    </div>
  );
}

const scopeIcons = { PRIVATE: LockKeyhole, SUBJECT: BookOpen, PUBLIC: Globe };

function StudentDocumentScope({
  document,
  subject,
}: {
  document: Document;
  subject?: string;
}) {
  const Icon = scopeIcons[document.visibility];
  return (
    <div className="student-doc-scope">
      <span>
        <Icon size={15} aria-hidden="true" />
        {visibilityLabel[document.visibility]}
      </span>
      {subject && <p>{subject}</p>}
    </div>
  );
}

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
  const student = user.role === "STUDENT";
  const [fileType, setFileType] = useState<DocumentFilters["file_type"]>();
  const [mine, setMine] = useState(false);
  const [status, setStatus] = useState(() => params.get("status") ?? "");
  const [search, setSearch] = useState(() => params.get("q") ?? "");
  const q = useDebouncedValue(search.trim());
  // Quick open (⌘K) lands here with ?q=<file name>; follow later jumps too.
  const linkedQuery = params.get("q");
  useEffect(() => {
    if (linkedQuery !== null) setSearch(linkedQuery);
  }, [linkedQuery]);
  const [uploading, setUploading] = useState(false);
  const [uploadPending, setUploadPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [deleting, setDeleting] = useState<Document | null>(null);
  const [pending, setPending] = useState("");
  const [selectedDocs, setSelectedDocs] = useState<
    { id: string; subjectId: string }[]
  >([]);
  const preview = useSourcePreview();
  function openDocument(item: Document) {
    void preview.open({
      document_id: item.id,
      document_name: item.file_name,
      page_number: 1,
    });
  }
  const subjectId = personalOnly ? "" : params.get("subject_id") || "";
  useEffect(() => {
    setSelectedDocs([]);
  }, [subjectId, personalOnly]);
  const subjects = useAsync(() => subjectApi.list());
  const activeSubject =
    !personalOnly && subjectId
      ? ((subjects.data ?? []).find((item) => item.id === subjectId) ?? null)
      : null;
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
      file_type: fileType,
      q: q || undefined,
    },
    user.id,
  );
  const visible = documents.data;
  // Lecturer header: their own uploads by stage, refreshed as rows change.
  const stageKey = (visible ?? [])
    .map((item) => `${item.id}:${item.processing_status}`)
    .join();
  const tally = useDocumentTally(stageKey, { enabled: !student, mine: true });
  const filtered = !!(q || status || subjectId || mine || fileType);
  function clearFilters() {
    setSearch("");
    setStatus("");
    setMine(false);
    setFileType(undefined);
    setParams({});
  }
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
  async function askSubject(subject: Subject) {
    setPending(`subject:${subject.id}`);
    setError("");
    try {
      const conversation = await conversationApi.create({
        title: Array.from(subject.name).slice(0, 200).join(""),
        scope: "SUBJECT",
        subject_id: subject.id,
      });
      navigate(`${base}/conversations/${conversation.id}`);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Không tạo được hội thoại môn học.",
      );
    } finally {
      setPending("");
    }
  }
  const selectedSubjectId =
    activeSubject?.id ?? selectedDocs[0]?.subjectId ?? "";
  const selectedSubject =
    (subjects.data ?? []).find((item) => item.id === selectedSubjectId) ?? null;

  function toggleSelectDoc(doc: Document) {
    if (!doc.subject_id || doc.processing_status !== "READY") return;
    setSelectedDocs((prev) => {
      if (prev.some((item) => item.id === doc.id)) {
        return prev.filter((item) => item.id !== doc.id);
      }
      if (prev.length > 0 && prev[0].subjectId !== doc.subject_id) {
        return prev;
      }
      return [...prev, { id: doc.id, subjectId: doc.subject_id! }];
    });
  }

  async function askSelectedDocs() {
    if (!selectedSubject || selectedDocs.length === 0) return;
    setPending(`multi:${selectedSubject.id}`);
    setError("");
    try {
      const rawTitle =
        selectedDocs.length === 1
          ? selectedSubject.name
          : `${selectedSubject.name} (${selectedDocs.length} tài liệu)`;
      const conversation = await conversationApi.create({
        title: Array.from(rawTitle).slice(0, 200).join(""),
        scope: "SUBJECT",
        subject_id: selectedSubject.id,
        selected_document_ids: selectedDocs.map((item) => item.id),
      });
      navigate(`${base}/conversations/${conversation.id}`);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Không tạo được hội thoại với bộ tài liệu đã chọn.",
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
    <div
      className={cn(
        "collection-page document-collection",
        student && "student-documents",
      )}
    >
      <header className="subject-hero ldl-hero">
        <div className="subject-hero-text">
          <p className="eyebrow">THƯ VIỆN</p>
          <h1>
            <span className="subject-hl">
              {personalOnly
                ? "Tài liệu cá nhân"
                : student
                  ? "Tài liệu học tập"
                  : "Tài liệu"}
            </span>
          </h1>
          <p className="subject-hero-lead">
            {personalOnly
              ? "Quản lý tài liệu riêng tư, theo dõi xử lý và bắt đầu hỏi đáp cá nhân."
              : student
                ? "Tài liệu môn học được chia sẻ và những tài liệu riêng tư của bạn."
                : "Tải PDF hoặc Word lên, theo dõi xử lý và quản lý tài liệu trong phạm vi quyền hạn."}
          </p>
        </div>
        <div className="adl-hero-side">
          {student ? (
            <dl className="subject-tally">
              <div>
                <dt>Tài liệu</dt>
                <dd>
                  {documents.total !== null && documents.total !== undefined ? (
                    <CountUp value={documents.total} />
                  ) : (
                    "–"
                  )}
                </dd>
              </div>
            </dl>
          ) : (
            tally && (
              <dl
                className="subject-tally"
                aria-label="Tài liệu bạn đã tải lên theo trạng thái"
              >
                {lecturer && teaching.data && (
                  <div>
                    <dt>Môn phụ trách</dt>
                    <dd>
                      <CountUp value={teachingIds.length} />
                    </dd>
                  </div>
                )}
                <div>
                  <dt>Bạn đã tải</dt>
                  <dd>
                    <CountUp value={tally.total} />
                  </dd>
                </div>
                <div
                  data-hot={tally.uploaded + tally.processing > 0 || undefined}
                >
                  <dt>Đang xử lý</dt>
                  <dd>
                    <CountUp value={tally.uploaded + tally.processing} />
                  </dd>
                </div>
                <div data-hot={tally.failed > 0 || undefined}>
                  <dt>Xử lý lỗi</dt>
                  <dd>
                    <CountUp value={tally.failed} />
                  </dd>
                </div>
              </dl>
            )
          )}
          <Button
            disabled={uploadPending}
            aria-expanded={uploading}
            onClick={() => {
              setUploading((value) => !value);
              setError("");
            }}
          >
            <UploadIcon size={17} />
            Tải tài liệu lên
          </Button>
        </div>
      </header>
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
      {!personalOnly && activeSubject && (
        <section className="subject-doc-banner" aria-label="Ngữ cảnh môn học">
          <div className="subject-doc-banner-main">
            <Link
              className="subject-doc-back"
              to={`${base}/subjects?major_id=${encodeURIComponent(activeSubject.major_id)}`}
            >
              <ArrowLeft size={14} aria-hidden="true" />
              Danh sách môn học
            </Link>
            <div className="subject-doc-heading">
              <span
                className="adl-subject"
                data-tone={toneOf(activeSubject.major_id)}
              >
                <span className="adl-subject-code">{activeSubject.code}</span>
              </span>
              <h2 className="subject-doc-title">{activeSubject.name}</h2>
              {documents.total !== undefined && (
                <span className="subject-doc-count">
                  {`${documents.total} tài liệu`}
                </span>
              )}
            </div>
            <p className="subject-doc-hint">
              Dùng ô tìm kiếm và phân trang bên dưới khi môn có nhiều tệp, hoặc
              bấm Hỏi đáp toàn môn để AI tra cứu trên toàn bộ tài liệu của môn.
            </p>
          </div>
          <div className="subject-doc-banner-actions">
            <Button
              onClick={() => void askSubject(activeSubject)}
              disabled={!!pending}
            >
              <ChatAskIcon size={16} />
              {pending === `subject:${activeSubject.id}`
                ? "Đang tạo…"
                : "Hỏi đáp toàn môn"}
            </Button>
            <Button variant="outline" onClick={() => setParams({})}>
              Tất cả môn học
            </Button>
          </div>
        </section>
      )}
      <section
        className="panel collection-surface"
        aria-busy={documents.refreshing}
      >
        <div className="collection-toolbar">
          {!personalOnly && (
            <div
              className="segmented"
              role="group"
              aria-label="Phạm vi tài liệu"
            >
              <button
                aria-pressed={!mine}
                className={!mine ? "selected" : ""}
                onClick={() => setMine(false)}
              >
                {student && <Files size={16} aria-hidden="true" />} Tất cả
              </button>
              <button
                aria-pressed={mine}
                className={mine ? "selected" : ""}
                onClick={() => setMine(true)}
              >
                {student && <UserRound size={16} aria-hidden="true" />} Của tôi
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
                <PaperSelect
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
                </PaperSelect>
              </>
            )}
            {student && (
              <>
                <label className="sr-only" htmlFor="file-type-filter">
                  Loại tệp
                </label>
                <PaperSelect
                  id="file-type-filter"
                  className="compact-select"
                  value={fileType ?? ""}
                  onChange={(event) =>
                    setFileType(
                      (event.target.value ||
                        undefined) as DocumentFilters["file_type"],
                    )
                  }
                >
                  <option value="">PDF và Word</option>
                  <option value="PDF">PDF</option>
                  <option value="DOC">DOC</option>
                  <option value="DOCX">DOCX</option>
                </PaperSelect>
              </>
            )}
            <label className="sr-only" htmlFor="status-filter">
              Lọc trạng thái
            </label>
            <PaperSelect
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
            </PaperSelect>
            <Button
              variant="ghost"
              onClick={documents.reload}
              title="Làm mới tài liệu"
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
            aria-live="polite"
            data-testid="library-result-count"
          >
            {documents.total !== undefined
              ? `${documents.total} tài liệu${filtered ? " phù hợp" : ""}`
              : documents.error
                ? "Chưa tải được số kết quả"
                : "Đang tải…"}
          </p>
          {student && filtered && !!visible?.length && (
            <Button
              className="student-clear-filters"
              variant="ghost"
              onClick={clearFilters}
            >
              <X size={15} aria-hidden="true" /> Xóa bộ lọc
            </Button>
          )}
        </div>
        {!personalOnly &&
          user.role !== "ADMIN" &&
          selectedDocs.length > 0 &&
          selectedSubject && (
            <div
              className="doc-multiselect-bar"
              role="region"
              aria-label="Hỏi đáp trên bộ tài liệu đã chọn"
            >
              <span className="doc-multiselect-text">
                <strong>{`Đã chọn ${selectedDocs.length} tài liệu`}</strong>
                <span>{` · ${selectedSubject.code} — ${selectedSubject.name}`}</span>
              </span>
              <div className="doc-multiselect-actions">
                {visible && (
                  <button
                    type="button"
                    className="doc-multiselect-link"
                    onClick={() => {
                      const matching = visible
                        .filter(
                          (item) =>
                            item.processing_status === "READY" &&
                            item.subject_id === selectedSubject.id,
                        )
                        .map((item) => ({
                          id: item.id,
                          subjectId: item.subject_id!,
                        }));
                      setSelectedDocs((prev) => {
                        const map = new Map(prev.map((p) => [p.id, p]));
                        matching.forEach((m) => map.set(m.id, m));
                        return Array.from(map.values());
                      });
                    }}
                  >
                    Chọn hết môn này
                  </button>
                )}
                <button
                  type="button"
                  className="doc-multiselect-link"
                  onClick={() => setSelectedDocs([])}
                >
                  Bỏ chọn
                </button>
                <Button
                  disabled={!!pending}
                  onClick={() => void askSelectedDocs()}
                >
                  <ChatAskIcon size={15} />
                  {pending === `multi:${selectedSubject.id}`
                    ? "Đang tạo…"
                    : `Hỏi chung ${selectedDocs.length} tài liệu`}
                </Button>
              </div>
            </div>
          )}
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
            <table
              className={cn(
                "document-library-table",
                student ? "doc-papers" : "ledger-3d",
              )}
            >
              <thead>
                <tr>
                  <th>Tài liệu</th>
                  <th>Phạm vi</th>
                  <th>Trạng thái</th>
                  {!student && <th>Ngày tải lên</th>}
                  <th className={student ? "text-left" : "text-right"}>
                    Thao tác
                  </th>
                </tr>
              </thead>
              <tbody>
                {visible.map((document, index) => {
                  const subject = subjects.data?.find(
                    (item) => item.id === document.subject_id,
                  );
                  return (
                    <tr
                      key={document.id}
                      className={cn(
                        student ? undefined : "ldl-row ledger-row",
                        "document-clickable-row",
                      )}
                      data-tone={
                        !student && subject
                          ? toneOf(subject.major_id)
                          : undefined
                      }
                      style={
                        student
                          ? ({ "--i": Math.min(index, 8) } as CSSProperties)
                          : undefined
                      }
                      onClick={(event) => {
                        if (
                          (event.target as HTMLElement).closest(
                            "button, a, input, select, summary, details",
                          )
                        ) {
                          return;
                        }
                        openDocument(document);
                      }}
                    >
                      <td className={student ? undefined : "ldl-file-cell"}>
                        {student && (
                          // A sheaf of paper: binder clip, folded corner and
                          // a tab in the subject's major colour. Decoration
                          // only; the same facts are read out in the cells.
                          <span className="paper-deco" aria-hidden="true">
                            <span className="paper-clip" />
                            <span className="paper-fold" />
                            <span
                              className="paper-tab"
                              data-tone={
                                subject ? toneOf(subject.major_id) : undefined
                              }
                              data-label={
                                subject?.code ??
                                (document.visibility === "PRIVATE"
                                  ? "Riêng tư"
                                  : "Chung")
                              }
                            />
                          </span>
                        )}
                        <div className="flex gap-3 items-center">
                          {!personalOnly &&
                            user.role !== "ADMIN" &&
                            document.subject_id &&
                            document.processing_status === "READY" && (
                              <input
                                type="checkbox"
                                className="doc-multi-checkbox"
                                checked={selectedDocs.some(
                                  (item) => item.id === document.id,
                                )}
                                disabled={
                                  selectedDocs.length > 0 &&
                                  selectedSubjectId !== document.subject_id
                                }
                                title={
                                  selectedDocs.length > 0 &&
                                  selectedSubjectId !== document.subject_id
                                    ? "Chỉ gộp các tài liệu trong cùng một môn học"
                                    : `Chọn ${document.file_name} để hỏi chung`
                                }
                                aria-label={`Chọn ${document.file_name} để hỏi chung`}
                                onChange={() => toggleSelectDoc(document)}
                              />
                            )}
                          {student ? (
                            <DocumentFileSymbol
                              format={documentFormat(document.file_name)}
                            />
                          ) : (
                            <span
                              className="adl-file"
                              data-format={documentFormat(document.file_name)}
                              aria-hidden="true"
                            >
                              {documentFormat(document.file_name)}
                            </span>
                          )}
                          <div className="document-file-metadata">
                            <button
                              type="button"
                              className="document-file-name document-open-trigger"
                              title={document.file_name}
                              onClick={() => openDocument(document)}
                            >
                              {document.file_name}
                            </button>
                            <p className="document-file-details">
                              {formatBytes(document.file_size)}
                              {student && (
                                <>
                                  {" · "}
                                  <span className="sr-only">Ngày tải lên </span>
                                  {formatDate(document.created_at)}
                                </>
                              )}
                              {document.uploader_id === user.id
                                ? " · Của bạn"
                                : ""}
                              {student &&
                                document.subject_id &&
                                ` · ${subject?.code ?? "Môn học"}`}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td>
                        {student ? (
                          <StudentDocumentScope
                            document={document}
                            subject={subject?.name}
                          />
                        ) : (
                          <StaffDocumentScope
                            document={document}
                            subject={subject}
                          />
                        )}
                      </td>
                      <td className={student ? undefined : "ldl-status-cell"}>
                        <DocumentStatus status={document.processing_status} />
                        {(!student ||
                          document.processing_status !== "READY" ||
                          (document.processing_attempts ?? 0) > 1) && (
                          <DocumentProcessingDetails document={document} />
                        )}
                      </td>
                      {!student && (
                        <td className="muted whitespace-nowrap ldl-date-cell">
                          {formatDate(document.created_at)}
                        </td>
                      )}
                      <td className={student ? undefined : "ldl-actions-cell"}>
                        <div className="row-actions collection-row-actions justify-end">
                          {document.processing_status === "FAILED" &&
                            (document.uploader_id === user.id ||
                              user.role === "ADMIN") && (
                              <Button
                                className="document-retry"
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
                              className="document-ask"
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
                            title="Tải xuống"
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
                              title="Xóa tài liệu"
                              aria-label={`Xóa ${document.file_name}`}
                            >
                              <Trash2 size={16} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            art={filtered ? "search" : "documents"}
            title={
              filtered
                ? "Không có tài liệu phù hợp"
                : "Chưa có tài liệu trong danh sách"
            }
            description={
              filtered
                ? "Thử tên khác hoặc xóa bộ lọc để xem lại danh sách."
                : "Tải PDF hoặc Word lên để đọc, theo dõi xử lý và bắt đầu hỏi đáp."
            }
          >
            {filtered ? (
              <Button variant="outline" onClick={clearFilters}>
                Xóa bộ lọc
              </Button>
            ) : (
              <Button onClick={() => setUploading(true)}>
                Tải tài liệu đầu tiên
              </Button>
            )}
          </EmptyState>
        )}
        {(!student || documents.total !== 0) && (
          <PaginationControls
            total={documents.total}
            offset={documents.offset}
            limit={documents.limit}
            onOffsetChange={documents.setOffset}
            loading={documents.refreshing}
            noun="tài liệu"
          />
        )}
      </section>
      {preview.source && (
        <SourcePreview
          enhanced
          openWhenPending
          source={preview.source}
          url={preview.url}
          content={preview.content}
          pending={preview.pending}
          error={preview.error}
          contentPending={preview.contentPending}
          contentError={preview.contentError}
          readerUserId={user.id}
          onClose={preview.close}
          onReturnFocus={preview.restoreFocus}
          onDownload={() => {
            if (preview.source) void preview.open(preview.source, true);
          }}
          onLoadContent={() => void preview.loadContent()}
        />
      )}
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
