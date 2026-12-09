import { BookmarkCheck, X } from "lucide-react";
import type { useReadingProgress } from "../../hooks/useReadingProgress";

export function ReadingProgressPanel({
  open,
  onClose,
  memory,
  locatorLabel,
}: {
  open: boolean;
  onClose: () => void;
  memory: ReturnType<typeof useReadingProgress>;
  locatorLabel: string;
}) {
  if (!open) return null;
  return (
    <section
      className="reader-progress-panel"
      aria-label="Vị trí đọc trên thiết bị"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          event.preventDefault();
          onClose();
        }
      }}
    >
      <div className="reader-progress-heading">
        <BookmarkCheck size={16} />
        <strong>Vị trí đọc</strong>
        <button
          type="button"
          className="document-viewer-icon"
          aria-label="Đóng vị trí đọc"
          onClick={onClose}
        >
          <X size={16} />
        </button>
      </div>
      <p>
        Chỉ lưu trên trình duyệt và thiết bị này, riêng cho tài khoản, tài liệu
        và phiên bản tệp. Không đồng bộ sang thiết bị khác.
      </p>
      <label>
        <input
          type="checkbox"
          checked={memory.enabled}
          disabled={!memory.available}
          onChange={(event) => memory.enable(event.target.checked)}
        />
        Ghi nhớ vị trí đọc trên thiết bị này
      </label>
      {memory.error && <p role="alert">{memory.error}</p>}
      {memory.saved ? (
        <>
          <p>
            {locatorLabel} {memory.saved.position.page} ·{" "}
            {Math.round(memory.saved.position.zoom * 100)}% ·{" "}
            {new Date(memory.saved.updatedAt).toLocaleString("vi-VN")}
          </p>
          <div className="reader-progress-actions">
            <button
              type="button"
              disabled={memory.citationTarget}
              onClick={() => {
                memory.resume();
                onClose();
              }}
            >
              Tiếp tục đọc
            </button>
            <button type="button" onClick={memory.forget}>
              Xóa vị trí đã lưu
            </button>
          </div>
        </>
      ) : (
        <p>Chưa có vị trí đã lưu cho phiên bản này.</p>
      )}
      {memory.citationTarget && (
        <p>
          Đang mở nguồn tham chiếu: vị trí trích dẫn được ưu tiên, không thay
          bằng vị trí đã lưu.
        </p>
      )}
      <p>
        Tài liệu luôn mở ở 100%. Chọn Tiếp tục đọc để khôi phục vị trí và tỷ lệ
        đã lưu.
      </p>
    </section>
  );
}
