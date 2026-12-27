import * as Dialog from "@radix-ui/react-dialog";
import { Check, Eye, FileText, Info, RefreshCw, Trash2 } from "lucide-react";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type RefObject,
} from "react";
import { documentApi } from "../../api/documentApi";
import { useSourcePreview } from "../../hooks/useSourcePreview";
import type { Document, DocumentVisibility, Subject } from "../../types/domain";
import { documentFormat, isWordDocument } from "../../utils/documentFormat";
import { formatBytes, formatDate } from "../../utils/format";
import { roleLabel } from "../../utils/roles";
import { DocumentViewerHeader } from "../document-viewer/DocumentViewerHeader";
import { DocumentProcessingDetails } from "../DocumentProcessingDetails";
import { DocumentStatus, visibilityLabel } from "../DocumentStatus";
import { Button } from "../ui/Button";
import { ErrorNotice } from "../ui/Feedback";
import { PaperSelect } from "../ui/PaperSelect";
import { AdminOriginalPreview } from "./AdminOriginalPreview";

interface DocumentDetailDrawerProps {
  document: Document | null;
  subject?: Subject;
  subjects?: Subject[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDownload: (document: Document) => void;
  onRetry: (document: Document) => void;
  onDelete: (document: Document) => void;
  onUpdateMetadata?: (
    document: Document,
    payload: { visibility: DocumentVisibility; subject_id: string | null },
  ) => void;
  pendingId?: string;
  returnFocusRef?: RefObject<HTMLElement | null>;
  error?: string;
  notice?: string;
}

export function DocumentDetailDrawer(props: DocumentDetailDrawerProps) {
  const { document, open, onOpenChange } = props;
  return (
    <Dialog.Root open={open && !!document} onOpenChange={onOpenChange}>
      {open && document && (
        <DocumentDetailContent
          key={document.id}
          {...props}
          document={document}
        />
      )}
    </Dialog.Root>
  );
}

/** A new open or document ID owns fresh mode, requests and blob URLs. */
function DocumentDetailContent({
  document,
  subject,
  subjects = [],
  onOpenChange,
  onDownload,
  onRetry,
  onDelete,
  onUpdateMetadata,
  pendingId,
  returnFocusRef,
  error,
  notice,
}: Omit<DocumentDetailDrawerProps, "document" | "open"> & {
  document: Document;
}) {
  const pending = !!pendingId;
  const [mode, setMode] = useState<"information" | "original">("information");
  const [expanded, setExpanded] = useState(false);
  const [draftVisibility, setDraftVisibility] = useState<DocumentVisibility>(
    document.visibility,
  );
  const [draftSubjectId, setDraftSubjectId] = useState<string>(
    document.subject_id ?? "",
  );
  useEffect(() => {
    setDraftVisibility(document.visibility);
    setDraftSubjectId(document.subject_id ?? "");
  }, [document.id, document.visibility, document.subject_id]);
  const normalizedDraftSubject =
    draftVisibility === "PRIVATE" ? null : draftSubjectId || null;
  const hasMetadataChanges =
    draftVisibility !== document.visibility ||
    normalizedDraftSubject !== (document.subject_id ?? null);
  const metadataValid =
    draftVisibility !== "SUBJECT" || Boolean(draftSubjectId);

  function submitMetadata(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!onUpdateMetadata || !hasMetadataChanges || !metadataValid || pending)
      return;
    onUpdateMetadata(document, {
      visibility: draftVisibility,
      subject_id: normalizedDraftSubject,
    });
  }
  const preview = useSourcePreview(documentApi.download);
  const informationTab = useRef<HTMLButtonElement>(null);
  const originalTab = useRef<HTMLButtonElement>(null);
  const readingToggle = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const tabsId = useId();
  const original = mode === "original";
  const [toolbarContainer, setToolbarContainer] =
    useState<HTMLDivElement | null>(null);

  function activate(next: typeof mode) {
    if (next === mode) return;
    setMode(next);
    if (next === "original") {
      originalTab.current?.focus();
      void preview.open({
        document_id: document.id,
        document_name: document.file_name,
        page_number: 1,
      });
    } else {
      setExpanded(false);
      preview.close();
    }
  }

  function navigateTabs(event: KeyboardEvent<HTMLButtonElement>) {
    const tabs = [informationTab.current, originalTab.current];
    const index = tabs.indexOf(event.currentTarget);
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? 1
          : event.key === "ArrowRight" || event.key === "ArrowLeft"
            ? 1 - index
            : null;
    if (next === null) return;
    event.preventDefault();
    tabs[next]?.focus();
  }

  return (
    <Dialog.Portal>
      <Dialog.Overlay className="dialog-overlay" />
      <Dialog.Content
        ref={dialogRef}
        className={`admin-doc-drawer${original ? " admin-doc-drawer-original" : ""}${expanded ? " admin-doc-drawer-expanded" : ""}`}
        onEscapeKeyDown={(event) => {
          if (expanded) {
            event.preventDefault();
            setExpanded(false);
            const target =
              readingToggle.current ??
              dialogRef.current?.querySelector<HTMLButtonElement>(
                ".document-viewer-more",
              );
            target?.focus({ preventScroll: true });
          }
        }}
        onCloseAutoFocus={(event) => {
          if (returnFocusRef?.current?.isConnected) {
            event.preventDefault();
            returnFocusRef.current.focus({ preventScroll: true });
          }
        }}
      >
        <DocumentViewerHeader
          documentName={document.file_name}
          title={
            <Dialog.Title title={document.file_name}>
              {document.file_name}
            </Dialog.Title>
          }
          toolbarRef={setToolbarContainer}
          onDownload={() => onDownload(document)}
          downloadPending={pending}
          onClose={() => onOpenChange(false)}
          closeLabel="Đóng chi tiết tài liệu"
          actions={
            <div
              role="tablist"
              aria-label="Chế độ tài liệu"
              className="admin-doc-viewer-tabs"
              hidden={expanded}
            >
              <button
                ref={informationTab}
                type="button"
                role="tab"
                className="document-viewer-icon"
                title="Thông tin tài liệu"
                id={`${tabsId}-information-tab`}
                aria-controls={`${tabsId}-information-panel`}
                aria-selected={!original}
                tabIndex={original ? -1 : 0}
                onKeyDown={navigateTabs}
                onClick={() => activate("information")}
              >
                <Info size={17} aria-hidden="true" />
                <span className="sr-only">Thông tin</span>
              </button>
              <button
                ref={originalTab}
                type="button"
                role="tab"
                className="document-viewer-icon"
                title="Nội dung gốc"
                id={`${tabsId}-original-tab`}
                aria-controls={`${tabsId}-original-panel`}
                aria-selected={original}
                tabIndex={original ? 0 : -1}
                onKeyDown={navigateTabs}
                onClick={() => activate("original")}
              >
                <FileText size={17} aria-hidden="true" />
                <span className="sr-only">Nội dung gốc</span>
              </button>
            </div>
          }
        />
        <Dialog.Description className="sr-only">
          Xem thông tin, nội dung tệp gốc và trạng thái xử lý.
        </Dialog.Description>
        <div className="admin-doc-drawer-body" aria-busy={pending}>
          {error && <ErrorNotice message={error} />}
          {notice && (
            <p className="success-notice" role="status">
              {notice}
            </p>
          )}
          <div
            role="tabpanel"
            id={`${tabsId}-information-panel`}
            aria-labelledby={`${tabsId}-information-tab`}
            tabIndex={0}
            hidden={original}
          >
            <section className="admin-doc-drawer-section admin-doc-drawer-information-summary">
              <p className="admin-doc-file-meta">
                {documentFormat(document.file_name)} ·{" "}
                {formatBytes(document.file_size)}
              </p>
              <Button
                variant="outline"
                className="admin-doc-original-action"
                onClick={() => activate("original")}
              >
                <Eye size={16} aria-hidden="true" />
                Xem nội dung gốc
              </Button>
            </section>
            <section
              className="admin-doc-drawer-section"
              aria-label="Người tải lên"
            >
              <h3>Người tải lên</h3>
              <div className="admin-doc-drawer-owner">
                <p className="admin-doc-owner-name">
                  {document.uploader?.full_name ??
                    "Chưa có thông tin người tải"}
                </p>
                <p className="admin-doc-owner-email">
                  {document.uploader?.email ?? document.uploader_id}
                </p>
              </div>
              <dl className="admin-doc-drawer-metadata">
                <div>
                  <dt>Vai trò hiện tại</dt>
                  <dd>
                    {document.uploader
                      ? roleLabel[document.uploader.role]
                      : "Chưa có thông tin"}
                  </dd>
                </div>
                {document.uploader && (
                  <div>
                    <dt>Tài khoản</dt>
                    <dd>
                      {document.uploader.is_active
                        ? "Đang hoạt động"
                        : "Đã vô hiệu hóa"}
                    </dd>
                  </div>
                )}
              </dl>
              <p className="admin-doc-drawer-help">
                Vai trò được hiển thị là vai trò hiện tại của người tải lên.
              </p>
            </section>
            <section
              className="admin-doc-drawer-section"
              aria-label="Thông tin tài liệu"
            >
              <h3>Thông tin tài liệu</h3>
              <dl className="admin-doc-drawer-metadata">
                <div>
                  <dt>Phạm vi</dt>
                  <dd>{visibilityLabel[document.visibility]}</dd>
                </div>
                <div>
                  <dt>Môn học</dt>
                  <dd>
                    {subject
                      ? `${subject.code} · ${subject.name}`
                      : (document.subject_id ?? "Không gắn môn học")}
                  </dd>
                </div>
                <div>
                  <dt>Định dạng</dt>
                  <dd>{documentFormat(document.file_name)}</dd>
                </div>
                <div>
                  <dt>Kích thước tệp gốc</dt>
                  <dd>{formatBytes(document.file_size)}</dd>
                </div>
                <div>
                  <dt>Ngày tải lên</dt>
                  <dd>{formatDate(document.created_at)}</dd>
                </div>
                <div>
                  <dt>Cập nhật lần cuối</dt>
                  <dd>{formatDate(document.updated_at)}</dd>
                </div>
                <div>
                  <dt>Mã tài liệu</dt>
                  <dd>{document.id}</dd>
                </div>
              </dl>
              {onUpdateMetadata && (
                <form
                  className="admin-doc-metadata-editor"
                  aria-label="Chỉnh sửa phạm vi và môn học"
                  onSubmit={submitMetadata}
                >
                  <div className="admin-doc-metadata-fields">
                    <label className="admin-doc-metadata-field">
                      <span>Đổi phạm vi chia sẻ</span>
                      <PaperSelect
                        aria-label="Đổi phạm vi chia sẻ"
                        value={draftVisibility}
                        disabled={pending}
                        onChange={(event) => {
                          const next = event.target.value as DocumentVisibility;
                          setDraftVisibility(next);
                          if (next === "PRIVATE") setDraftSubjectId("");
                        }}
                      >
                        <option value="PRIVATE">
                          {visibilityLabel.PRIVATE}
                        </option>
                        <option value="SUBJECT">
                          {visibilityLabel.SUBJECT}
                        </option>
                        <option value="PUBLIC">{visibilityLabel.PUBLIC}</option>
                      </PaperSelect>
                    </label>
                    <label className="admin-doc-metadata-field">
                      <span>
                        Đổi môn học
                        {draftVisibility === "SUBJECT" ? " *" : ""}
                      </span>
                      <PaperSelect
                        aria-label="Đổi môn học"
                        value={
                          draftVisibility === "PRIVATE" ? "" : draftSubjectId
                        }
                        disabled={pending || draftVisibility === "PRIVATE"}
                        onChange={(event) =>
                          setDraftSubjectId(event.target.value)
                        }
                      >
                        <option value="">
                          {draftVisibility === "PRIVATE"
                            ? "Không gắn môn học (Riêng tư)"
                            : draftVisibility === "SUBJECT"
                              ? "— Chọn môn học —"
                              : "Không gắn môn học (Công khai chung)"}
                        </option>
                        {subjects.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.code} · {item.name}
                          </option>
                        ))}
                      </PaperSelect>
                    </label>
                  </div>
                  <div className="admin-doc-metadata-actions">
                    <p className="admin-doc-drawer-help">
                      Giữ nguyên tệp gốc và dữ liệu vector đã nhúng.
                    </p>
                    <Button
                      type="submit"
                      disabled={
                        pending || !hasMetadataChanges || !metadataValid
                      }
                    >
                      <Check size={15} aria-hidden="true" />
                      Lưu thay đổi
                    </Button>
                  </div>
                </form>
              )}
            </section>
            <section
              className="admin-doc-drawer-section"
              aria-label="Xử lý tài liệu"
            >
              <h3>Xử lý tài liệu</h3>
              <DocumentStatus status={document.processing_status} />
              <DocumentProcessingDetails document={document} detailed />
              <p className="admin-doc-drawer-help">
                Tải tệp gốc không phụ thuộc vào trạng thái xử lý hoặc kết quả
                trích xuất văn bản.
              </p>
              {isWordDocument(document.file_name) && (
                <p className="admin-doc-drawer-help">
                  Số trang vật lý của tệp Word chưa được xác minh. Văn bản trích
                  xuất dùng vị trí đoạn và có thể khác bố cục tệp gốc.
                </p>
              )}
            </section>
          </div>
          <div
            role="tabpanel"
            id={`${tabsId}-original-panel`}
            aria-labelledby={`${tabsId}-original-tab`}
            className="admin-doc-original-panel"
            tabIndex={0}
            hidden={!original}
          >
            {original && (
              <AdminOriginalPreview
                document={document}
                url={preview.url}
                pending={preview.pending}
                error={preview.error}
                onRetry={() => void preview.retry()}
                onDownload={() => onDownload(document)}
                downloadPending={pending}
                expanded={expanded}
                onToggleExpanded={() => setExpanded((value) => !value)}
                readingToggleRef={readingToggle}
                toolbarContainer={toolbarContainer}
              />
            )}
          </div>
        </div>
        <footer className="admin-doc-drawer-footer" hidden={original}>
          {document.processing_status === "FAILED" && (
            <Button
              variant="outline"
              disabled={pending}
              onClick={() => onRetry(document)}
            >
              <RefreshCw size={16} aria-hidden="true" />
              Thử xử lý lại
            </Button>
          )}
          <Button
            variant="danger"
            disabled={pending}
            onClick={() => onDelete(document)}
          >
            <Trash2 size={16} aria-hidden="true" />
            Xóa tài liệu
          </Button>
        </footer>
      </Dialog.Content>
    </Dialog.Portal>
  );
}
