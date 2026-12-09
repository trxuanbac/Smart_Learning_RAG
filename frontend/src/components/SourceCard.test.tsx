import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { createPortal } from "react-dom";
import { afterEach, expect, it, vi } from "vitest";
import { SourceCard } from "./SourceCard";
import { documentApi } from "../api/documentApi";
vi.mock("../api/documentApi", () => ({ documentApi: { download: vi.fn() } }));
// PDF.js canvas/worker behavior is covered by real-browser tests; verify reader wiring here.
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
const source = {
  id: "s",
  document_id: "d",
  document_chunk_id: "c",
  chunk_id: "c",
  document_name: "AI.pdf",
  page_number: 3,
  score: 0.864,
  rank: 1,
  text: "Đoạn trích thực tế do backend trả về.",
};
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
it("opens only an authenticated PDF blob at the cited original page and releases it", async () => {
  vi.mocked(documentApi.download).mockResolvedValue(
    new Blob(["%PDF-fixture"], { type: "application/pdf" }),
  );
  const create = vi.fn(() => "blob:test-pdf");
  const revoke = vi.fn();
  vi.stubGlobal(
    "URL",
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke }),
  );
  render(<SourceCard source={source} />);
  fireEvent.click(screen.getByRole("button", { name: "Xem nguồn AI.pdf" }));
  await waitFor(() => expect(documentApi.download).toHaveBeenCalledWith("d"));
  const reader = await screen.findByRole("region", {
    name: "PDF đã xác thực, trang 3",
  });
  expect(reader).toHaveAttribute("data-blob-url", "blob:test-pdf");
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
  fireEvent.click(screen.getByRole("button", { name: "Đóng tài liệu" }));
  await waitFor(() => expect(revoke).toHaveBeenCalledWith("blob:test-pdf"));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});
it("shows server evidence and handles denied source access without opening a PDF", async () => {
  vi.mocked(documentApi.download).mockRejectedValue(
    new Error("Bạn không có quyền."),
  );
  render(<SourceCard source={source} />);
  expect(screen.getByText(source.text)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Xem nguồn AI.pdf" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Bạn không có quyền.",
  );
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});
it("shows the backend rank and similarity without presenting an answer probability", () => {
  render(<SourceCard source={{ ...source, rank: 8 }} />);
  expect(screen.getByText("Nguồn 8")).toBeInTheDocument();
  expect(
    screen.getByText("Trang 3 · Điểm tương đồng 0.86"),
  ).toBeInTheDocument();
  expect(screen.queryByText(/Độ liên quan|%/)).not.toBeInTheDocument();
});
