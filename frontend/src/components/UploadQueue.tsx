import { CircleHelp, Check, FileText, LoaderCircle, X } from "lucide-react";
import type { UploadQueueItem } from "../hooks/useDocumentUploadQueue";
import { formatBytes } from "../utils/format";

function statusLabel(item: UploadQueueItem): string {
  if (item.status === "UPLOADING") return "Đang tải lên…";
  if (item.status === "ACCEPTED") {
    if (item.reused) {
      if (item.document?.processing_status === "FAILED")
        return "Đã có · Xử lý thất bại";
      if (item.document?.processing_status === "READY")
        return "Đã có · Sẵn sàng hỏi đáp";
      return "Đã có trong thư viện";
    }
    if (item.document?.processing_status === "READY")
      return "Đã lưu · Sẵn sàng hỏi đáp";
    if (item.document?.processing_status === "FAILED")
      return "Đã lưu · Xử lý thất bại";
    return "Đã lưu";
  }
  if (item.status === "FAILED") return "Chưa tải được";
  if (item.status === "UNKNOWN") return "Chưa xác nhận";
  if (item.status === "INVALID") return "Tệp chưa hợp lệ";
  return "Chờ tải lên";
}

/** Per-file acceptance stays distinct from background document processing. */
export function UploadQueue({
  items,
  pending,
  onRemove,
}: {
  items: UploadQueueItem[];
  pending: boolean;
  onRemove: (key: string) => void;
}) {
  return (
    <ul className="upload-queue" aria-label="Các tệp đã chọn">
      {items.map((item) => (
        <li
          className={`upload-queue-row upload-queue-${item.status.toLowerCase()}`}
          key={item.key}
        >
          <FileText
            size={20}
            className="upload-queue-icon"
            aria-hidden="true"
          />
          <div className="upload-queue-file">
            <span className="upload-queue-name" title={item.file.name}>
              {item.file.name}
            </span>
            <span className="upload-queue-size">
              {formatBytes(item.file.size)}
            </span>
            {item.document && item.document.file_name !== item.file.name && (
              <span className="upload-queue-saved-name">
                Tên đã lưu: {item.document.file_name}
              </span>
            )}
            {item.error && (
              <span
                className={
                  item.status === "UNKNOWN"
                    ? "upload-queue-uncertain-help"
                    : "upload-queue-error"
                }
              >
                {item.error}
              </span>
            )}
            {item.reused && item.document?.processing_status === "FAILED" && (
              <span className="upload-queue-error">
                Thử xử lý lại từ danh sách tài liệu; tệp gốc đã được lưu trước
                đó.
              </span>
            )}
          </div>
          <span className="upload-queue-state">
            {item.status === "ACCEPTED" && (
              <Check size={15} aria-hidden="true" />
            )}
            {item.status === "UPLOADING" && (
              <LoaderCircle size={15} aria-hidden="true" />
            )}
            {item.status === "UNKNOWN" && (
              <CircleHelp size={15} aria-hidden="true" />
            )}
            {statusLabel(item)}
          </span>
          {item.status !== "ACCEPTED" && (
            <button
              type="button"
              className="icon-button upload-queue-remove"
              disabled={pending}
              onClick={() => onRemove(item.key)}
              aria-label={`Bỏ ${item.file.name}`}
            >
              <X size={16} aria-hidden="true" />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
