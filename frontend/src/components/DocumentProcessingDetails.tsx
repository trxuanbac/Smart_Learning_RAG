import type { Document } from "../types/domain";
import { ChunkIcon, EmbedIcon, HourglassIcon } from "./icons/TopicIcons";

/** The stage's own icon: cutting passages, building vectors, or waiting. */
function StageIcon({ stage }: { stage?: string | null }) {
  if (stage === "CHUNKING") return <ChunkIcon size={14} live />;
  if (stage === "EMBEDDING" || stage === "STORING")
    return <EmbedIcon size={14} live />;
  return <HourglassIcon size={14} live />;
}

const stageLabels: Record<string, string> = {
  QUEUED: "Đang chờ xử lý",
  CLEANUP: "Dọn dữ liệu xử lý dở",
  LOADING: "Đọc tài liệu",
  OCR: "Nhận dạng chữ OCR",
  CLEANING: "Chuẩn hóa văn bản",
  CHUNKING: "Chia đoạn văn bản",
  EMBEDDING: "Tạo vector tìm kiếm",
  STORING: "Lưu dữ liệu tìm kiếm",
  SAVING: "Hoàn tất tài liệu",
};

export function DocumentProcessingDetails({
  document,
}: {
  document: Document;
}) {
  const active =
    document.processing_status === "UPLOADED" ||
    document.processing_status === "PROCESSING";
  const stage = active
    ? ((Object.hasOwn(stageLabels, document.processing_stage ?? "")
        ? stageLabels[document.processing_stage ?? ""]
        : undefined) ??
      (document.processing_status === "UPLOADED"
        ? "Đang chờ xử lý"
        : "Đang xử lý tài liệu"))
    : "";
  const failure =
    document.processing_status === "FAILED"
      ? document.processing_error ||
        "Không xử lý được tài liệu. Bạn có thể thử xử lý lại hoặc kiểm tra tệp gốc."
      : "";
  if (!stage && !failure && !document.processing_attempts) return null;
  return (
    <div
      className="mt-2 max-w-64 break-words text-xs leading-relaxed"
      aria-live="polite"
    >
      {stage && (
        <p className="muted processing-stage">
          <StageIcon stage={document.processing_stage} />
          {stage}
        </p>
      )}
      {!!document.processing_attempts && (
        <p className="muted">Lần xử lý {document.processing_attempts}</p>
      )}
      {failure && <p className="mt-1 text-destructive">{failure}</p>}
    </div>
  );
}
