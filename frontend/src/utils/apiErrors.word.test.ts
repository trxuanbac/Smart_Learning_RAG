import { expect, test } from "vitest";
import { apiErrorDetail } from "./apiErrors";

test.each([
  "Không thể đọc tài liệu Word. Hãy kiểm tra tệp DOC hoặc DOCX.",
  "Máy chủ chưa bật tải tài liệu Word.",
  "Chỉ tài liệu Word có nội dung theo đoạn.",
  "Tài liệu chưa sẵn sàng để xem nội dung.",
  "Không thể đọc nội dung Word. Hãy tải tệp gốc hoặc thử lại sau.",
])("shows the owned Word upload explanation: %s", (detail) => {
  expect(apiErrorDetail(400, { detail }, "/documents")).toBe(detail);
});

test("explains bounded input size without exposing unknown converter output", () => {
  expect(
    apiErrorDetail(
      400,
      { detail: "Document exceeds 20 MB limit" },
      "/documents",
    ),
  ).toBe("Tệp tải lên vượt quá giới hạn 20 MB.");
  expect(
    apiErrorDetail(400, { detail: "/private/converter-output" }, "/documents"),
  ).not.toContain("/private");
});
