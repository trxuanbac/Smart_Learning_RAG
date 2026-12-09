import { useOptionalAuth } from "../../contexts/AuthContext";
import { Maximize2, Minimize2, RefreshCw } from "lucide-react";
import { lazy, Suspense, type RefObject } from "react";
import type { Document } from "../../types/domain";
import { isWordDocument } from "../../utils/documentFormat";
import { Button, buttonClass } from "../ui/Button";
import "../chat-upgrades.css";

const PdfDocumentViewer = lazy(() =>
  import("../PdfDocumentViewer").then((module) => ({
    default: module.PdfDocumentViewer,
  })),
);
const WordDocumentViewer = lazy(() =>
  import("../WordDocumentViewer").then((module) => ({
    default: module.WordDocumentViewer,
  })),
);

export function AdminOriginalPreview({
  document,
  url,
  pending,
  error,
  onRetry,
  expanded = false,
  onToggleExpanded,
  readingToggleRef,
  toolbarContainer,
  readerUserId,
}: {
  document: Document;
  url: string | null;
  pending: boolean;
  error: string;
  onRetry: () => void;
  onDownload: () => void;
  downloadPending: boolean;
  expanded?: boolean;
  onToggleExpanded?: () => void;
  readingToggleRef?: RefObject<HTMLButtonElement | null>;
  toolbarContainer?: HTMLElement | null;
  readerUserId?: string;
}) {
  const optionalAuth = useOptionalAuth();
  const effectiveReaderUserId = readerUserId ?? optionalAuth?.currentUser?.id;
  const toolbarActions = onToggleExpanded && (
    <button
      ref={readingToggleRef}
      type="button"
      className={`${buttonClass("ghost")} admin-doc-reading-toggle`}
      aria-label={
        expanded ? "Thu gọn khung tài liệu" : "Mở rộng khung tài liệu"
      }
      title={expanded ? "Thu gọn khung tài liệu" : "Mở rộng khung tài liệu"}
      aria-pressed={expanded}
      onClick={onToggleExpanded}
    >
      {expanded ? (
        <Minimize2 size={16} aria-hidden="true" />
      ) : (
        <Maximize2 size={16} aria-hidden="true" />
      )}
      <span>{expanded ? "Thu gọn" : "Mở rộng"}</span>
    </button>
  );
  if (isWordDocument(document.file_name)) {
    return (
      <div className="admin-doc-original-preview admin-doc-word-preview">
        <Suspense
          fallback={
            <p role="status" className="admin-doc-original-state">
              Đang tải trình đọc Word…
            </p>
          }
        >
          <WordDocumentViewer
            key={document.id}
            documentId={document.id}
            documentName={document.file_name}
            fileSize={document.file_size}
            readerUserId={effectiveReaderUserId}
            expanded={expanded}
            toolbarActions={toolbarActions}
            toolbarContainer={toolbarContainer}
          />
        </Suspense>
      </div>
    );
  }

  return (
    <div className="admin-doc-original-preview" aria-busy={pending}>
      {pending && (
        <p className="admin-doc-original-state" role="status">
          Đang tải tệp PDF gốc…
        </p>
      )}
      {error && (
        <div
          className="admin-doc-original-state admin-doc-original-error"
          role="alert"
        >
          <h3>Không xem được nội dung gốc</h3>
          <p>{error}</p>
          <Button variant="outline" onClick={onRetry}>
            <RefreshCw size={16} aria-hidden="true" />
            Thử tải lại
          </Button>
        </div>
      )}
      {url && (
        <Suspense
          fallback={
            <p className="admin-doc-original-state" role="status">
              Đang tải trình đọc PDF…
            </p>
          }
        >
          <PdfDocumentViewer
            url={url}
            initialPage={1}
            documentId={document.id}
            readerUserId={effectiveReaderUserId}
            readingIntent="BROWSE"
            continuous
            toolbarContainer={toolbarContainer}
            expanded={expanded}
            toolbarActions={toolbarActions}
          />
        </Suspense>
      )}
      <p className="admin-doc-original-help">
        Lăn chuột hoặc vuốt để đọc các trang. Chọn Vừa trang để xem trọn trang,
        hoặc mở rộng khung để đọc dễ hơn.
      </p>
    </div>
  );
}
