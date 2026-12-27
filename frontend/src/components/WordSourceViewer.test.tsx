import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { WordSourceViewer } from "./WordSourceViewer";

const content = {
  document_id: "word-1",
  document_name: "Bài học.docx",
  location_type: "SEGMENT" as const,
  segments: [
    { segment_number: 1, text: "Nội dung mở đầu." },
    { segment_number: 2, text: "Trí tuệ nhân tạo giữ nguyên dấu tiếng Việt." },
    { segment_number: 3, text: "<script>alert('untrusted')</script>" },
  ],
};

it("prioritizes the unchanged original Word download and keeps extracted text collapsed", () => {
  const download = vi.fn();
  const { container } = render(
    <WordSourceViewer
      documentId="word-1"
      documentName={content.document_name}
      content={content}
      initialSegment={2}
      onDownload={download}
    />,
  );
  expect(screen.getByRole("heading", { name: "Tệp Word gốc" })).toBeVisible();
  expect(screen.getByText("Bài học.docx")).toBeVisible();
  expect(screen.getByText("DOCX")).toBeVisible();
  expect(screen.getByText("Số trang Word chưa được xác minh.")).toBeVisible();
  expect(
    screen.getByText(/không đổi nội dung hoặc chuyển định dạng/),
  ).toBeVisible();
  expect(container.querySelector("details")).not.toHaveAttribute("open");
  expect(
    screen.queryByRole("region", { name: "Nội dung trích xuất đoạn 2" }),
  ).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Tải Word gốc" }));
  expect(download).toHaveBeenCalledOnce();
  expect(container.querySelector("iframe, canvas, img")).toBeNull();
});

it("reveals searchable extraction only on request without claiming original pages or executing content", () => {
  const scroll = vi.fn();
  HTMLElement.prototype.scrollIntoView = scroll;
  const { container } = render(
    <WordSourceViewer
      documentId="word-1"
      documentName={content.document_name}
      content={content}
      initialSegment={2}
      onDownload={vi.fn()}
    />,
  );
  fireEvent.click(screen.getByText("Văn bản trích xuất dùng cho tìm kiếm"));
  expect(screen.getByLabelText("Mã đoạn")).toHaveValue(2);
  expect(screen.getByTestId("word-evidence-highlight")).toHaveTextContent(
    "Trí tuệ nhân tạo giữ nguyên dấu tiếng Việt.",
  );
  expect(screen.getByText(/không phải bản xem trang gốc/)).toBeVisible();
  expect(scroll).toHaveBeenCalled();
  expect(
    screen.getByText("<script>alert('untrusted')</script>"),
  ).toBeInTheDocument();
  expect(container.querySelector("script, iframe, canvas")).toBeNull();
  fireEvent.change(screen.getByLabelText("Mã đoạn"), {
    target: { value: "3" },
  });
  expect(
    screen.getByRole("region", { name: "Nội dung trích xuất đoạn 3" }),
  ).toBeVisible();
  expect(screen.getByTestId("word-evidence-highlight")).toHaveTextContent(
    "Trí tuệ nhân tạo",
  );
});

it("announces download progress and errors and disables repeated downloads", () => {
  const download = vi.fn();
  const { rerender } = render(
    <WordSourceViewer
      documentId="word-1"
      documentName={content.document_name}
      content={content}
      initialSegment={2}
      onDownload={download}
      pending
    />,
  );
  expect(
    screen.getByRole("button", { name: "Đang tải Word gốc…" }),
  ).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Đang tải Word gốc…" }));
  expect(download).not.toHaveBeenCalled();
  rerender(
    <WordSourceViewer
      documentId="word-1"
      documentName={content.document_name}
      content={content}
      initialSegment={2}
      onDownload={download}
      error="Không tải được tệp gốc."
    />,
  );
  expect(screen.getByRole("alert")).toHaveTextContent(
    "Không tải được tệp gốc.",
  );
  expect(screen.getByRole("button", { name: "Tải Word gốc" })).toBeEnabled();
});

it("collapses extraction when switching documents and locates the new citation", () => {
  const { container, rerender } = render(
    <WordSourceViewer
      documentId="word-1"
      documentName={content.document_name}
      content={content}
      initialSegment={2}
      onDownload={vi.fn()}
    />,
  );
  fireEvent.click(screen.getByText("Văn bản trích xuất dùng cho tìm kiếm"));
  expect(container.querySelector("details")).toHaveAttribute("open");
  rerender(
    <WordSourceViewer
      documentId="word-2"
      documentName="Khác.doc"
      content={{ ...content, document_id: "word-2", document_name: "Khác.doc" }}
      initialSegment={1}
      onDownload={vi.fn()}
    />,
  );
  expect(container.querySelector("details")).not.toHaveAttribute("open");
  fireEvent.click(screen.getByText("Văn bản trích xuất dùng cho tìm kiếm"));
  expect(screen.getByLabelText("Mã đoạn")).toHaveValue(1);
});

it("opens the original-only surface without extracting text until the user requests it", () => {
  const load = vi.fn();
  render(
    <WordSourceViewer
      documentId="word-1"
      documentName="Bài học.docx"
      content={null}
      initialSegment={2}
      onDownload={vi.fn()}
      onLoadContent={load}
    />,
  );
  expect(screen.getByRole("button", { name: "Tải Word gốc" })).toBeEnabled();
  expect(load).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Văn bản trích xuất dùng cho tìm kiếm"));
  expect(load).toHaveBeenCalledOnce();
});

it("keeps original download available during failed or pending text extraction", () => {
  const load = vi.fn();
  const { rerender } = render(
    <WordSourceViewer
      documentId="word-1"
      documentName="Bài học.docx"
      content={null}
      initialSegment={2}
      onDownload={vi.fn()}
      onLoadContent={load}
      contentPending
    />,
  );
  fireEvent.click(screen.getByText("Văn bản trích xuất dùng cho tìm kiếm"));
  expect(screen.getByRole("status")).toHaveTextContent(
    "Đang tải văn bản trích xuất…",
  );
  expect(screen.getByRole("button", { name: "Tải Word gốc" })).toBeEnabled();
  rerender(
    <WordSourceViewer
      documentId="word-1"
      documentName="Bài học.docx"
      content={null}
      initialSegment={2}
      onDownload={vi.fn()}
      onLoadContent={load}
      contentError="Không đọc được văn bản trích xuất."
    />,
  );
  expect(screen.getByRole("alert")).toHaveTextContent(
    "Không đọc được văn bản trích xuất.",
  );
  fireEvent.click(screen.getByRole("button", { name: "Thử lại trích xuất" }));
  expect(load).toHaveBeenCalledOnce();
  expect(screen.getByRole("button", { name: "Tải Word gốc" })).toBeEnabled();
});

it("locates and highlights the cited chunk passage inside the referenced Word segment", () => {
  const scroll = vi.fn();
  HTMLElement.prototype.scrollIntoView = scroll;
  const load = vi.fn();
  render(
    <WordSourceViewer
      documentId="word-1"
      documentName={content.document_name}
      content={content}
      initialSegment={2}
      excerpt={"[Chương 1 > Giới thiệu]\n\nnhân tạo giữ nguyên dấu"}
      onDownload={vi.fn()}
      onLoadContent={load}
    />,
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Định vị & tô sáng đoạn trích" }),
  );
  const mark = screen.getByTestId("word-chunk-mark");
  expect(mark).toHaveTextContent("nhân tạo giữ nguyên dấu");
  expect(scroll).toHaveBeenCalled();
});
