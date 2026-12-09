import { fireEvent, render, screen, within } from "@testing-library/react";
import { createPortal } from "react-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ChatEvidenceWorkspace } from "./ChatEvidenceWorkspace";
import { AnswerContent } from "./AnswerContent";
import { SourceCard } from "./SourceCard";

const preview = vi.hoisted(() => ({
  source: {
    document_id: "doc",
    document_name: "Bài giảng.pdf",
    page_number: 1,
  },
  url: null as string | null,
  pending: false,
  error: "Không có quyền mở nguồn.",
  open: vi.fn(),
  retry: vi.fn(),
  close: vi.fn(),
  restoreFocus: vi.fn(),
  content: null,
  contentPending: false,
  contentError: "",
  loadContent: vi.fn(),
}));

vi.mock("../hooks/useSourcePreview", () => ({
  useSourcePreview: () => preview,
}));

vi.mock("./PdfDocumentViewer", () => ({
  PdfDocumentViewer: ({
    initialPage,
    toolbarContainer,
  }: {
    initialPage: number;
    toolbarContainer?: HTMLElement | null;
  }) => (
    <>
      {toolbarContainer &&
        createPortal(
          <button type="button">Công cụ PDF</button>,
          toolbarContainer,
        )}
      <div aria-label={`Trang PDF ${initialPage}`} />
    </>
  ),
}));

beforeEach(() => {
  preview.source.document_name = "Bài giảng.pdf";
  preview.source.page_number = 1;
  preview.url = null;
  preview.error = "Không có quyền mở nguồn.";
  vi.clearAllMocks();
});

afterEach(() => vi.unstubAllGlobals());

it("announces a shared PDF failure once across answer and source cards", () => {
  const source = {
    id: "s",
    document_id: "doc",
    document_name: "Bài giảng.pdf",
    page_number: 1,
    chunk_id: "c",
    document_chunk_id: "db",
    text: "Đoạn tham chiếu.",
    score: 0.9,
    rank: 1,
  };
  render(
    <ChatEvidenceWorkspace>
      <AnswerContent content="Câu trả lời." sources={[source]} />
      <SourceCard source={source} />
      <SourceCard source={source} />
    </ChatEvidenceWorkspace>,
  );
  expect(screen.getAllByRole("alert")).toHaveLength(1);
  expect(screen.getByRole("button", { name: "Thử lại nguồn" })).toBeEnabled();
});

it("places evidence controls and filename in one shared header while preserving keyboard focus and close", async () => {
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  preview.url = "blob:authenticated-source";
  preview.error = "";
  preview.source.page_number = 4;
  render(<ChatEvidenceWorkspace>Hội thoại</ChatEvidenceWorkspace>);
  const panel = screen.getByRole("complementary", {
    name: "Đối chiếu nguồn PDF",
  });
  const header = panel.querySelector(".document-viewer-header");
  expect(header).not.toBeNull();
  const title = within(header as HTMLElement).getByRole("heading", {
    name: "Bài giảng.pdf",
  });
  expect(title).toHaveFocus();
  expect(title).toHaveAttribute("title", "Bài giảng.pdf");
  expect(
    await within(header as HTMLElement).findByRole("button", {
      name: "Công cụ PDF",
    }),
  ).toBeVisible();
  expect(screen.getByLabelText("Trang PDF 4")).toBeVisible();
  expect(screen.getByText("Trang 4 nguồn")).toHaveClass("sr-only");
  fireEvent.click(
    within(header as HTMLElement).getByRole("button", {
      name: "Tải PDF đang đối chiếu",
    }),
  );
  expect(preview.open).toHaveBeenCalledWith(preview.source, true);
  fireEvent.click(
    within(header as HTMLElement).getByRole("button", {
      name: "Đóng khung đối chiếu",
    }),
  );
  expect(preview.close).toHaveBeenCalledOnce();
  expect(preview.restoreFocus).toHaveBeenCalledOnce();
});

it("uses the same evidence header for Word and leaves segment content on explicit request", () => {
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  preview.source.document_name = "Bài học.docx";
  preview.source.page_number = 2;
  preview.error = "";
  render(<ChatEvidenceWorkspace>Hội thoại</ChatEvidenceWorkspace>);
  const panel = screen.getByRole("complementary", {
    name: "Đối chiếu nguồn Word",
  });
  const header = panel.querySelector(".document-viewer-header");
  expect(header).not.toBeNull();
  expect(
    within(header as HTMLElement).getByRole("heading", {
      name: "Bài học.docx",
    }),
  ).toBeVisible();
  fireEvent.click(
    within(header as HTMLElement).getByRole("button", { name: "Tải tệp gốc" }),
  );
  expect(preview.open).toHaveBeenCalledWith(preview.source, true);
  expect(preview.loadContent).not.toHaveBeenCalled();
  expect(screen.getByText("Đoạn 2 nguồn")).toHaveClass("sr-only");
  expect(screen.getByRole("button", { name: "Tải Word gốc" })).toBeVisible();
});
