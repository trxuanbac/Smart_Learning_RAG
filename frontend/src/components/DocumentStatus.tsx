import type {
  DocumentProcessingStatus,
  DocumentVisibility,
  ConversationScope,
} from "../types/domain";
export const statusLabel: Record<DocumentProcessingStatus, string> = {
  UPLOADED: "Đã tải lên",
  PROCESSING: "Đang xử lý",
  READY: "Sẵn sàng",
  FAILED: "Xử lý thất bại",
};
export const visibilityLabel: Record<DocumentVisibility, string> = {
  PRIVATE: "Riêng tư",
  SUBJECT: "Theo môn học",
  PUBLIC: "Công khai",
};
export const scopeLabel: Record<ConversationScope, string> = {
  DOCUMENT: "Một tài liệu",
  SUBJECT: "Môn học",
  PRIVATE_DOCUMENT: "Tài liệu riêng tư",
};
export function DocumentStatus({
  status,
}: {
  status: DocumentProcessingStatus;
}) {
  return (
    <span className={`badge status-${status.toLowerCase()}`}>
      <span className="status-dot" />
      {statusLabel[status]}
    </span>
  );
}
