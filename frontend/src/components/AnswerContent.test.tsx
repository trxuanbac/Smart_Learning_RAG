import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { createPortal } from "react-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MessageList } from "./MessageList";
import { documentApi } from "../api/documentApi";
import type { Message, MessageSource } from "../types/domain";
vi.mock("../api/documentApi", () => ({
  documentApi: { download: vi.fn(), content: vi.fn() },
}));
// Canvas/worker rendering needs a browser; preserve the real source and header wiring here.
vi.mock("./PdfDocumentViewer", () => ({
  PdfDocumentViewer: ({
    url,
    initialPage,
    excerpt,
    toolbarContainer,
  }: {
    url: string;
    initialPage: number;
    excerpt: string;
    toolbarContainer?: HTMLElement | null;
  }) => (
    <>
      {toolbarContainer &&
        createPortal(
          <button type="button">Công cụ PDF dùng chung</button>,
          toolbarContainer,
        )}
      <div
        role="region"
        aria-label={`PDF đã xác thực, trang ${initialPage}`}
        data-blob-url={url}
        data-excerpt={excerpt}
      />
    </>
  ),
}));
const source: MessageSource = {
  id: "s1",
  document_id: "document-first",
  document_chunk_id: "sql-chunk",
  chunk_id: "11111111-1111-4111-8111-111111111111",
  document_name: "Giáo trình.pdf",
  page_number: 7,
  rank: 2,
  score: 0.81,
  text: "Bằng chứng gốc.",
};
const message: Message = {
  id: "m",
  conversation_id: "c",
  role: "ASSISTANT",
  content: "",
  created_at: "",
  sources: [source],
};
function show(content: string, sources = [source]) {
  return render(
    <MessageList
      messages={[{ ...message, content, sources }]}
      pendingQuestion=""
    />,
  );
}
beforeEach(() => vi.resetAllMocks());
afterEach(() => vi.unstubAllGlobals());
it("keeps Word original closed until citation activation and loads extraction only on request", async () => {
  const wordSource = {
    ...source,
    document_name: "Bài giảng.docx",
    page_number: 2,
  };
  vi.mocked(documentApi.content).mockResolvedValue({
    document_id: source.document_id,
    document_name: wordSource.document_name,
    location_type: "SEGMENT",
    segments: [
      { segment_number: 2, text: "Đoạn trích không phải trang Word." },
    ],
  });
  show(`[Nguồn](source:${source.chunk_id})`, [wordSource]);
  expect(screen.queryByRole("dialog")).toBeNull();
  const citation = screen.getByRole("button", {
    name: "Xem nguồn Bài giảng.docx, đoạn 2",
  });
  citation.focus();
  fireEvent.click(citation);
  await screen.findByRole("dialog");
  expect(documentApi.content).not.toHaveBeenCalled();
  expect(documentApi.download).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Tải Word gốc" })).toBeEnabled();
  fireEvent.click(screen.getByText("Văn bản trích xuất dùng cho tìm kiếm"));
  await screen.findByTestId("word-evidence-highlight");
  expect(documentApi.content).toHaveBeenCalledWith(source.document_id);
  fireEvent.click(screen.getByRole("button", { name: "Đóng tài liệu" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(citation).toHaveFocus();
});
it("renders semantic Markdown, GFM tables and code with local overflow regions", () => {
  const { container } = show(
    "## Nội dung chính\n\n**Mạng máy tính**\n\n- LAN\n- WAN\n\n| Loại | Phạm vi |\n| --- | --- |\n| LAN | Nội bộ |\n\n```txt\nđoạn mã dài\n```",
  );
  expect(
    screen.getByRole("heading", { name: "Nội dung chính", level: 2 }),
  ).toBeInTheDocument();
  expect(container.querySelector("strong")).toHaveTextContent("Mạng máy tính");
  expect(screen.getAllByRole("listitem")).toHaveLength(2);
  expect(screen.getByRole("table").parentElement).toHaveClass(
    "answer-table-scroll",
  );
  expect(container.querySelector("pre")).toHaveClass("answer-code-scroll");
});
it("never executes HTML, loads remote images or exposes unsafe URL schemes", () => {
  const { container } = show(
    '<script>alert(1)</script>\n\n<img src="https://evil.test/track" onerror="alert(1)">\n\n![tracking](https://evil.test/pixel)\n\n[js](javascript:alert%281%29) [data](data:text/html,test) [file](file:///secret) [custom](unsafe:open) [relative](/admin) [protocol](//evil.test)\n\n[Hướng dẫn](https://example.org/docs)',
  );
  expect(container.querySelector("script, img, object, embed")).toBeNull();
  expect(screen.getAllByRole("link")).toHaveLength(1);
  expect(screen.getByRole("link", { name: "Hướng dẫn" })).toHaveAttribute(
    "href",
    "https://example.org/docs",
  );
  expect(screen.getByRole("link", { name: "Hướng dẫn" })).toHaveAttribute(
    "target",
    "_blank",
  );
  expect(screen.getByRole("link", { name: "Hướng dẫn" })).toHaveAttribute(
    "rel",
    "noopener noreferrer",
  );
});
it("resolves a known chunk to the authenticated PDF and original page after source reordering", async () => {
  vi.mocked(documentApi.download).mockResolvedValue(
    new Blob(["%PDF"], { type: "application/pdf" }),
  );
  const revoke = vi.fn();
  vi.stubGlobal(
    "URL",
    Object.assign(URL, {
      createObjectURL: vi.fn(() => "blob:answer"),
      revokeObjectURL: revoke,
    }),
  );
  const other = {
    ...source,
    id: "s2",
    chunk_id: "22222222-2222-4222-8222-222222222222",
    document_id: "other",
    document_name: "Khác.pdf",
    page_number: 2,
    rank: 1,
  };
  const content = `[Trang gốc](source:${source.chunk_id})`;
  const { rerender } = show(content, [source, other]);
  rerender(
    <MessageList
      messages={[
        { ...message, content, sources: [other, { ...source, rank: 7 }] },
      ]}
      pendingQuestion=""
    />,
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Xem nguồn Giáo trình.pdf, trang 7" }),
  );
  const reader = await screen.findByRole("region", {
    name: "PDF đã xác thực, trang 7",
  });
  expect(reader).toHaveAttribute("data-blob-url", "blob:answer");
  expect(reader).toHaveAttribute("data-excerpt", source.text);
  const dialog = screen.getByRole("dialog", { name: source.document_name });
  const header = dialog.querySelector(".document-viewer-header")!;
  expect(
    within(header as HTMLElement).getByRole("heading", {
      name: source.document_name,
    }),
  ).toHaveAttribute("title", source.document_name);
  expect(
    within(header as HTMLElement).getByRole("button", {
      name: "Công cụ PDF dùng chung",
    }),
  ).toBeVisible();
  expect(dialog.querySelector("iframe")).toBeNull();
  expect(documentApi.download).toHaveBeenCalledWith("document-first");
  fireEvent.click(screen.getByRole("button", { name: "Đóng tài liệu" }));
  await waitFor(() => expect(revoke).toHaveBeenCalledWith("blob:answer"));
});
it("shows a trusted page label when the model uses a raw chunk ID as link text", () => {
  show(`[${source.chunk_id}](source:${source.chunk_id})`);
  expect(
    screen.getByRole("button", {
      name: `Xem nguồn ${source.document_name}, trang ${source.page_number}`,
    }),
  ).toHaveTextContent("Trang 7");
  expect(screen.queryByText(source.chunk_id!)).not.toBeInTheDocument();
});
it.each([
  ["uppercase source scheme", `[Nguồn](SOURCE:${source.chunk_id})`],
  [
    "percent-encoded chunk identity",
    `[Nguồn](source:%31${source.chunk_id!.slice(1)})`,
  ],
  [
    "titled Markdown citation",
    `[Nguồn](SOURCE:%31${source.chunk_id!.slice(1)} "Tên do AI đặt")`,
  ],
  [
    "reference Markdown citation",
    `[Nguồn][reference]\n\n[reference]: SOURCE:%31${source.chunk_id!.slice(1)}`,
  ],
])("opens the trusted PDF for a %s", async (_variant, content) => {
  vi.mocked(documentApi.download).mockResolvedValue(new Blob(["%PDF"]));
  vi.stubGlobal(
    "URL",
    Object.assign(URL, {
      createObjectURL: vi.fn(() => "blob:canonical-source"),
      revokeObjectURL: vi.fn(),
    }),
  );
  show(content);
  const citation = screen.getByRole("button", {
    name: "Xem nguồn Giáo trình.pdf, trang 7",
  });
  expect(citation).toHaveTextContent("Trang 7");
  fireEvent.click(citation);
  const reader = await screen.findByRole("region", {
    name: "PDF đã xác thực, trang 7",
  });
  expect(reader).toHaveAttribute("data-blob-url", "blob:canonical-source");
  expect(reader).toHaveAttribute("data-excerpt", source.text);
  expect(documentApi.download).toHaveBeenCalledExactlyOnceWith(
    "document-first",
  );
});
it("keeps unknown and malformed encoded citations unavailable in all Markdown link forms", () => {
  show(
    '[Bịa](SOURCE:foreign "Title") [Bịa qua tham chiếu][foreign] [Sai UTF-8](source:%E0%A4%A) [Sai escape](source:%ZZ)\n\n[foreign]: SOURCE:%66oreign',
  );
  expect(screen.getAllByText(/Nguồn không còn khả dụng/)).toHaveLength(4);
  expect(
    screen.queryByRole("button", {
      name: "Xem nguồn Giáo trình.pdf, trang 7",
    }),
  ).not.toBeInTheDocument();
  expect(screen.queryByRole("link")).not.toBeInTheDocument();
  expect(documentApi.download).not.toHaveBeenCalled();
});
it("keeps unknown or deleted chunks unavailable without falling back to another source", () => {
  show(
    `[Thiếu nguồn](source:99999999-9999-4999-8999-999999999999) [Mất chunk](source:sql-chunk)`,
    [{ ...source, chunk_id: null }],
  );
  expect(screen.getByText("Thiếu nguồn")).toBeInTheDocument();
  expect(screen.getAllByText(/Nguồn không còn khả dụng/)).toHaveLength(2);
  expect(
    screen.queryByRole("button", { name: "Thiếu nguồn" }),
  ).not.toBeInTheDocument();
  expect(screen.queryByRole("link")).not.toBeInTheDocument();
  expect(documentApi.download).not.toHaveBeenCalled();
});
it("can activate a cited source while its card is hidden, and retries PDF access errors", async () => {
  vi.mocked(documentApi.download)
    .mockRejectedValueOnce(new Error("Bạn không có quyền."))
    .mockResolvedValue(new Blob(["pdf"]));
  vi.stubGlobal(
    "URL",
    Object.assign(URL, {
      createObjectURL: vi.fn(() => "blob:hidden"),
      revokeObjectURL: vi.fn(),
    }),
  );
  const sources = Array.from({ length: 5 }, (_, i) => ({
    ...source,
    id: `s${i}`,
    chunk_id: `chunk-${i}`,
    document_id: `doc-${i}`,
    document_name: `Nguồn ${i}.pdf`,
    page_number: i + 1,
    rank: i + 1,
  }));
  show("Nội dung [Nguồn cuối](source:chunk-4).", sources);
  expect(screen.queryByText("Nguồn 4.pdf")).not.toBeInTheDocument();
  fireEvent.click(
    screen.getByRole("button", { name: "Xem nguồn Nguồn 4.pdf, trang 5" }),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Bạn không có quyền.",
  );
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Thử mở lại nguồn" }));
  const reader = await screen.findByRole("region", {
    name: "PDF đã xác thực, trang 5",
  });
  expect(reader).toHaveAttribute("data-blob-url", "blob:hidden");
  expect(reader).toHaveAttribute("data-excerpt", source.text);
  fireEvent.click(screen.getByRole("button", { name: "Đóng tài liệu" }));
  fireEvent.click(screen.getByRole("button", { name: "Xem tất cả 5 nguồn" }));
  expect(screen.getByText("Nguồn 4.pdf")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Thu gọn nguồn" })).toHaveAttribute(
    "aria-expanded",
    "true",
  );
});
it("keeps user messages literal and does not create interactive sources from user Markdown", () => {
  const content = `## Câu hỏi **thô** [Nguồn](source:${source.chunk_id})`;
  render(
    <MessageList
      messages={[{ ...message, role: "USER", content }]}
      pendingQuestion=""
    />,
  );
  expect(screen.getByText(content)).toBeInTheDocument();
  expect(
    screen.queryByRole("heading", { name: /Câu hỏi/ }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Nguồn" }),
  ).not.toBeInTheDocument();
});
it("restores keyboard focus to the activated citation when the PDF closes", async () => {
  const userEvent = (await import("@testing-library/user-event")).default;
  vi.mocked(documentApi.download).mockResolvedValue(new Blob(["pdf"]));
  vi.stubGlobal(
    "URL",
    Object.assign(URL, {
      createObjectURL: vi.fn(() => "blob:focus"),
      revokeObjectURL: vi.fn(),
    }),
  );
  show(`[Đọc trang 7](source:${source.chunk_id})`);
  const citation = screen.getByRole("button", {
    name: "Xem nguồn Giáo trình.pdf, trang 7",
  });
  await userEvent.click(citation);
  await screen.findByRole("region", { name: "PDF đã xác thực, trang 7" });
  await userEvent.keyboard("{Escape}");
  await waitFor(() => expect(citation).toHaveFocus());
});
