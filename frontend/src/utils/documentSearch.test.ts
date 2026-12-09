import { expect, test } from "vitest";
import { findDocumentMatches, highlightDocumentText } from "./documentSearch";

test("search keeps Vietnamese accents, normalizes equivalent Unicode, and maps phrases to exact source offsets", () => {
  const text = "🧠 Trí tuệ nhân tạo. TRÍ   TUỆ\nNHÂN TẠO không đổi số 2026.";
  const matches = findDocumentMatches(text, "Trí tuệ nhân tạo");
  expect(matches).toHaveLength(2);
  expect(matches[0]).toEqual({ start: 3, end: 3 + "Trí tuệ nhân tạo".length });
  expect(text.slice(matches[1].start, matches[1].end)).toBe(
    "TRÍ   TUỆ\nNHÂN TẠO",
  );
  expect(findDocumentMatches(text, "tri tue nhan tao")).toHaveLength(0);
});
test("literal search handles repeated and overlapping phrases without treating user input as a regex", () => {
  expect(findDocumentMatches("aaaa C++ [1] C++", "aa")).toHaveLength(3);
  expect(findDocumentMatches("aaaa C++ [1] C++", "C++")).toHaveLength(2);
  expect(findDocumentMatches("text", "  ")).toEqual([]);
  expect(findDocumentMatches("a".repeat(100), "a", 4)).toHaveLength(4);
});
test("highlight spans stay escaped as text and preserve real DOM table/paragraph content", () => {
  const root = document.createElement("div");
  root.innerHTML =
    "<p>Máy <strong>chủ</strong> mạng</p><table><tbody><tr><td>Máy chủ mạng</td></tr></tbody></table><style>Máy chủ mạng</style>";
  const result = highlightDocumentText(root, "máy chủ mạng", 1);
  expect(result.matches).toHaveLength(2);
  expect(root.querySelectorAll("mark[data-document-search]")).toHaveLength(4);
  expect(root.querySelectorAll("mark.is-current")).toHaveLength(1);
  expect(root.querySelector("table td")?.textContent).toBe("Máy chủ mạng");
  result.clear();
  expect(root.querySelectorAll("mark")).toHaveLength(0);
  expect(root.querySelector("p strong")?.textContent).toBe("chủ");
});
