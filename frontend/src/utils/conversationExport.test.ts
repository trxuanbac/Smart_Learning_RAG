import { expect, test } from "vitest";
import {
  buildConversationExport,
  safeExportFilename,
} from "./conversationExport";
import type { ConversationDetail } from "../types/domain";

const detail: ConversationDetail = {
  id: "c1",
  user_id: "private-user",
  title: "Ôn tập",
  scope: "SUBJECT",
  subject_id: "s1",
  document_id: null,
  created_at: "2026-10-23",
  updated_at: "2026-10-23",
  messages: [
    {
      id: "m1",
      conversation_id: "c1",
      role: "ASSISTANT",
      content: "Có căn cứ.",
      created_at: "2026-10-23",
      sources: [
        {
          id: "source1",
          document_id: "d1",
          document_chunk_id: "chunk1",
          chunk_id: "chunk1",
          document_name: "Bài học.pdf",
          page_number: 3,
          score: 0.9,
          rank: 1,
          text: "Đoạn trích được phép đọc.",
        },
      ],
    },
  ],
};

test("Markdown export includes readable source filenames, pages and excerpts", () => {
  const output = buildConversationExport(detail, "markdown");
  expect(output.content).toContain("# Ôn tập");
  expect(output.content).toContain("Bài học.pdf — trang 3");
  expect(output.content).toContain("Đoạn trích được phép đọc.");
  expect(output.mimeType).toBe("text/markdown;charset=utf-8");
  expect(output.filename).toMatch(/\.md$/);
});

test("JSON export allowlists readable fields and never serializes extra private metadata", () => {
  const poisoned = {
    ...detail,
    access_token: "secret-token",
    file_path: "/private/local.pdf",
    messages: detail.messages.map((message) => ({
      ...message,
      api_key: "secret-key",
      sources: message.sources.map((source) => ({
        ...source,
        file_path: "/secret/path",
      })),
    })),
  };
  const output = buildConversationExport(poisoned, "json");
  const parsed = JSON.parse(output.content);
  expect(parsed.messages[0].sources[0]).toEqual({
    document_name: "Bài học.pdf",
    page_number: 3,
    excerpt: "Đoạn trích được phép đọc.",
  });
  expect(output.content).not.toMatch(
    /secret|private-user|file_path|api_key|document_chunk_id|score/,
  );
});

test("export filenames remove path syntax, controls and reserved names", () => {
  expect(
    safeExportFilename('../../ CON<>:"/\\|?*\u0000  ', "json"),
    // eslint-disable-next-line no-control-regex -- asserts the NUL control character was stripped
  ).not.toMatch(/[/\\<>:"|?*\u0000]/);
  expect(safeExportFilename("CON", "markdown")).toBe("hoi-thoai.md");
  expect(safeExportFilename(" ", "json")).toBe("hoi-thoai.json");
  expect(
    safeExportFilename("x".repeat(300), "json").length,
  ).toBeLessThanOrEqual(125);
  expect(
    new TextEncoder().encode(safeExportFilename("📚".repeat(200), "json"))
      .length,
  ).toBeLessThanOrEqual(200);
});
