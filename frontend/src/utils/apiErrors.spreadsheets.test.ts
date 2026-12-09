import { expect, it } from "vitest";
import { apiErrorDetail } from "./apiErrors";

it.each([
  "Chọn file CSV UTF-8 hoặc XLSX để nhập bộ câu hỏi.",
  "XLSX không hợp lệ: phải dùng đúng tám cột chính thức, không trùng hoặc đổi tên.",
  "XLSX không hợp lệ: không nhập công thức; hãy dán giá trị hoặc văn bản thuần.",
  "XLSX không hợp lệ: tệp phải có nội dung và không vượt quá 5 MB.",
  "XLSX không hợp lệ: chỉ hỗ trợ một worksheet, không bỏ qua sheet khác.",
])("shows an application-owned spreadsheet recovery message: %s", (detail) => {
  expect(
    apiErrorDetail(400, { detail }, "/research/datasets/d1/questions/import"),
  ).toBe(detail);
});

it("hides arbitrary details even when prefixed with a known XLSX error label", () => {
  const detail = "XLSX không hợp lệ: /private/runtime/secret-key";
  expect(
    apiErrorDetail(400, { detail }, "/research/datasets/d1/questions/import"),
  ).not.toContain("secret-key");
});

it("limits spreadsheet explanations to research routes", () => {
  const detail = "XLSX không hợp lệ: thiếu dòng tiêu đề.";
  expect(apiErrorDetail(400, { detail }, "/documents")).not.toBe(detail);
});
