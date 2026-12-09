const missingCitations =
  "Câu trả lời chưa có trích dẫn nguồn hợp lệ. Vui lòng thử lại.";
const invalidCitations =
  "Không xác thực được trích dẫn nguồn của câu trả lời. Vui lòng thử lại.";
const incompleteSummary =
  "Bản tóm tắt chưa có trích dẫn cho từng tài liệu trong phạm vi. Vui lòng thử lại.";

const legacyMessages = new Map<string, string>([
  ["Language provider omitted required source citations", missingCitations],
  [
    "Language provider referenced a source outside the supplied context",
    invalidCitations,
  ],
  [
    "Language provider returned an invalid source destination",
    invalidCitations,
  ],
  ["Language provider exceeded the source citation limit", invalidCitations],
  [
    "Bản tóm tắt chưa có trích dẫn cho từng tài liệu trong phạm vi.",
    incompleteSummary,
  ],
]);
const safeMessages = new Set<string>([
  missingCitations,
  invalidCitations,
  incompleteSummary,
  "Bản tóm tắt vượt giới hạn ký tự cho phép. Hãy chọn ít trang hoặc tài liệu hơn.",
  "Không hoàn tất được câu trả lời. Vui lòng thử lại.",
  "Dịch vụ AI tạm thời không khả dụng. Vui lòng thử lại sau.",
  "Chưa xác thực được trích dẫn.",
  "Chưa kiểm tra được trích dẫn.",
  "Chưa kiểm tra được nguồn.",
]);

/** Translate exact application errors; unknown provider content stays private. */
export function chatErrorDetail(message: unknown): string | undefined {
  if (typeof message !== "string") return undefined;
  return (
    legacyMessages.get(message) ??
    (safeMessages.has(message) ? message : undefined)
  );
}
