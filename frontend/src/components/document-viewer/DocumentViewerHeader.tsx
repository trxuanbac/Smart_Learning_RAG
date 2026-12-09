import { Download, FileText, FileType2, X } from "lucide-react";
import type { ReactNode } from "react";
import { isWordDocument } from "../../utils/documentFormat";
import "./document-viewer.css";

type Props = {
  documentName: string;
  title?: ReactNode;
  toolbarRef?: (element: HTMLDivElement | null) => void;
  actions?: ReactNode;
  onDownload?: () => void;
  downloadPending?: boolean;
  downloadLabel?: string;
  onClose: () => void;
  closeLabel?: string;
  className?: string;
};

/** One compact document identity and action bar shared by PDF and Word readers. */
export function DocumentViewerHeader({
  documentName,
  title,
  toolbarRef,
  actions,
  onDownload,
  downloadPending = false,
  downloadLabel = "Tải tệp gốc",
  onClose,
  closeLabel = "Đóng tài liệu",
  className = "",
}: Props) {
  const word = isWordDocument(documentName);
  const FormatIcon = word ? FileText : FileType2;
  return (
    <header className={`document-viewer-header ${className}`}>
      <div className="document-viewer-identity" title={documentName}>
        <span
          className={`document-viewer-format ${word ? "is-word" : "is-pdf"}`}
          title={word ? "Word" : "PDF"}
        >
          <FormatIcon size={19} aria-hidden="true" />
          <span className="sr-only">{word ? "Word" : "PDF"}</span>
        </span>
        <div className="document-viewer-title">
          {title ?? <h2 title={documentName}>{documentName}</h2>}
        </div>
      </div>
      <div className="document-viewer-toolbar-host" ref={toolbarRef} />
      <div className="document-viewer-header-actions">
        {actions}
        {onDownload && (
          <button
            type="button"
            className="document-viewer-icon"
            title={downloadLabel}
            aria-label={downloadLabel}
            disabled={downloadPending}
            onClick={onDownload}
          >
            <Download size={17} aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          className="document-viewer-icon"
          title={closeLabel}
          aria-label={closeLabel}
          onClick={onClose}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>
    </header>
  );
}
