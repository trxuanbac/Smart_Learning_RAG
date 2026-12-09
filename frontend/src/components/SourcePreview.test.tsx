import { fireEvent, render, screen, within } from "@testing-library/react";
import { createPortal } from "react-dom";
import { expect, it, vi } from "vitest";
import { SourcePreview } from "./SourcePreview";

vi.mock("./PdfDocumentViewer", () => ({
  PdfDocumentViewer: ({
    initialPage,
    excerpt,
    toolbarContainer,
  }: {
    initialPage: number;
    excerpt: string;
    toolbarContainer?: HTMLElement | null;
  }) => (
    <>
      {toolbarContainer &&
        createPortal(
          <button type="button">Công cụ PDF</button>,
          toolbarContainer,
        )}
      <div aria-label={`Trang PDF ${initialPage}`}>{excerpt}</div>
    </>
  ),
}));

const source = {
  document_id: "source-pdf",
  document_name: "Tài liệu học tập có tên dài.pdf",
  page_number: 7,
  text: "Đoạn chứng cứ giữ nguyên.",
};

it("keeps the filename, PDF controls, original download and close in one shared header", async () => {
  const download = vi.fn();
  const close = vi.fn();
  render(
    <SourcePreview
      source={source}
      url="blob:authenticated-pdf"
      enhanced
      onDownload={download}
      onClose={close}
    />,
  );
  const dialog = screen.getByRole("dialog", { name: source.document_name });
  const header = dialog.querySelector(".document-viewer-header");
  expect(header).not.toBeNull();
  expect(
    within(header as HTMLElement).getByRole("heading", {
      name: source.document_name,
    }),
  ).toBeVisible();
  expect(
    await within(header as HTMLElement).findByRole("button", {
      name: "Công cụ PDF",
    }),
  ).toBeVisible();
  expect(screen.getByLabelText("Trang PDF 7")).toHaveTextContent(source.text);
  fireEvent.click(
    within(header as HTMLElement).getByRole("button", { name: "Tải tệp gốc" }),
  );
  expect(download).toHaveBeenCalledOnce();
  fireEvent.click(
    within(header as HTMLElement).getByRole("button", {
      name: "Đóng tài liệu",
    }),
  );
  expect(close).toHaveBeenCalledOnce();
});

it("uses the same header for Word without replacing the original source or its segment reference", () => {
  const download = vi.fn();
  render(
    <SourcePreview
      source={{ ...source, document_name: "Bài học.docx", page_number: 3 }}
      url={null}
      onDownload={download}
      onClose={vi.fn()}
    />,
  );
  const dialog = screen.getByRole("dialog", { name: "Bài học.docx" });
  const header = dialog.querySelector(".document-viewer-header");
  expect(header).not.toBeNull();
  fireEvent.click(
    within(header as HTMLElement).getByRole("button", { name: "Tải tệp gốc" }),
  );
  expect(download).toHaveBeenCalledOnce();
  expect(screen.getByRole("heading", { name: "Tệp Word gốc" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Tải Word gốc" })).toBeVisible();
  expect(screen.getByText(/Đoạn 3 · Đối chiếu/)).toHaveClass("sr-only");
  expect(dialog.querySelector("iframe, canvas, img")).toBeNull();
});

it("preserves the basic PDF iframe and keeps the source location in its accessible description", () => {
  render(
    <SourcePreview
      source={source}
      url="blob:authenticated-pdf"
      onClose={vi.fn()}
    />,
  );
  const dialog = screen.getByRole("dialog", { name: source.document_name });
  expect(dialog).toHaveAccessibleDescription(
    "Trang 7 · Đối chiếu câu trả lời với tài liệu nguồn.",
  );
  expect(
    screen.getByTitle(`${source.document_name} — Trang 7`),
  ).toHaveAttribute("src", "blob:authenticated-pdf#page=7");
  expect(screen.getByText(/Đối chiếu câu trả lời/)).toHaveClass("sr-only");
});
