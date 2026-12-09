import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef, useState, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { documentApi } from "../../api/documentApi";
import type { Document } from "../../types/domain";
import { DocumentDetailDrawer } from "./DocumentDetailDrawer";

vi.mock("../../api/documentApi", () => ({
  documentApi: {
    download: vi.fn(),
    content: vi.fn(),
    preview: vi.fn(),
    previewPage: vi.fn(),
  },
}));
// PDF.js requires browser canvas/worker APIs; browser coverage uses the real renderer.
vi.mock("../PdfDocumentViewer", () => ({
  PdfDocumentViewer: ({
    url,
    initialPage,
    toolbarActions,
  }: {
    url: string;
    initialPage: number;
    toolbarActions?: ReactNode;
  }) => (
    <div role="region" aria-label={`PDF gốc trang ${initialPage}`}>
      {url}
      {toolbarActions}
    </div>
  ),
}));

function fixture(overrides: Partial<Document> = {}): Document {
  return {
    id: "first-document",
    uploader_id: "owner",
    uploader: {
      id: "owner",
      full_name: "Nguyễn An",
      email: "an@example.test",
      role: "STUDENT",
      is_active: false,
    },
    subject_id: null,
    file_name: "Bài giảng.pdf",
    mime_type: "application/pdf",
    file_size: 2048,
    visibility: "PRIVATE",
    processing_status: "READY",
    created_at: "2026-10-28T00:00:00Z",
    updated_at: "2026-10-28T00:00:00Z",
    ...overrides,
  };
}

function drawer(document = fixture()) {
  const props = {
    document,
    open: true,
    onOpenChange: vi.fn(),
    onDownload: vi.fn(),
    onRetry: vi.fn(),
    onDelete: vi.fn(),
  };
  const result = render(<DocumentDetailDrawer {...props} />);
  return {
    ...result,
    props,
    update: (next: Partial<typeof props>) =>
      result.rerender(<DocumentDetailDrawer {...props} {...next} />),
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

// Load the real lazy reader before test interactions so module transformation
// under a busy suite does not consume the recovery control's readiness deadline.
beforeAll(async () => {
  await import("../WordDocumentViewer");
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(documentApi.preview).mockRejectedValue(
    new Error("Bộ dựng Word chưa sẵn sàng."),
  );
  vi.mocked(documentApi.download).mockResolvedValue(
    new Blob(["original PDF bytes"], { type: "application/pdf" }),
  );
  vi.stubGlobal(
    "URL",
    class extends URL {
      static createObjectURL = vi.fn(() => "blob:original-pdf");
      static revokeObjectURL = vi.fn();
    },
  );
});

test("expanded reading preserves the original and Escape returns to the same drawer", async () => {
  const view = drawer();
  await userEvent.click(screen.getByRole("tab", { name: "Nội dung gốc" }));
  const expand = await screen.findByRole("button", {
    name: "Mở rộng khung tài liệu",
  });
  await userEvent.click(expand);
  const dialog = screen.getByRole("dialog", { name: "Bài giảng.pdf" });
  expect(dialog).toHaveClass("admin-doc-drawer-expanded");
  expect(
    screen.getByRole("button", { name: "Thu gọn khung tài liệu" }),
  ).toHaveAttribute("aria-pressed", "true");
  expect(screen.queryByRole("tablist", { name: "Chế độ tài liệu" })).toBeNull();
  expect(documentApi.download).toHaveBeenCalledTimes(1);
  expect(URL.revokeObjectURL).not.toHaveBeenCalled();
  await userEvent.keyboard("{Escape}");
  expect(dialog).not.toHaveClass("admin-doc-drawer-expanded");
  expect(screen.getByRole("tab", { name: "Nội dung gốc" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  expect(
    screen.getByRole("button", { name: "Mở rộng khung tài liệu" }),
  ).toHaveFocus();
  expect(view.props.onOpenChange).not.toHaveBeenCalled();
  await userEvent.keyboard("{Escape}");
  expect(view.props.onOpenChange).toHaveBeenCalledWith(false);
});

test("collapse and reopen reset expanded mode without another source request while reading", async () => {
  const view = drawer();
  await userEvent.click(screen.getByRole("tab", { name: "Nội dung gốc" }));
  await userEvent.click(
    await screen.findByRole("button", { name: "Mở rộng khung tài liệu" }),
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Thu gọn khung tài liệu" }),
  );
  expect(screen.getByRole("dialog")).not.toHaveClass(
    "admin-doc-drawer-expanded",
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Mở rộng khung tài liệu" }),
  );
  view.update({ open: false });
  view.update({ open: true });
  expect(screen.getByRole("dialog")).not.toHaveClass(
    "admin-doc-drawer-expanded",
  );
  expect(screen.getByRole("tab", { name: "Thông tin" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  expect(documentApi.download).toHaveBeenCalledTimes(1);
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:original-pdf");
});
afterEach(() => vi.unstubAllGlobals());

test("metadata opens without fetching original bytes or extracted content", () => {
  drawer();
  expect(screen.getByRole("tab", { name: "Thông tin" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  expect(screen.getByRole("tab", { name: "Nội dung gốc" })).toHaveAttribute(
    "aria-selected",
    "false",
  );
  expect(
    screen.getByRole("button", { name: "Xem nội dung gốc" }),
  ).toBeEnabled();
  expect(screen.getByText("an@example.test")).toBeVisible();
  expect(documentApi.download).not.toHaveBeenCalled();
  expect(documentApi.content).not.toHaveBeenCalled();
  expect(URL.createObjectURL).not.toHaveBeenCalled();
});

test("explicit original action loads authenticated PDF starting on native page one", async () => {
  const file = deferred<Blob>();
  vi.mocked(documentApi.download).mockReturnValue(file.promise);
  drawer();
  await userEvent.click(
    screen.getByRole("button", { name: "Xem nội dung gốc" }),
  );
  expect(screen.getByRole("tab", { name: "Nội dung gốc" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  expect(screen.getByRole("status")).toHaveTextContent("Đang tải tệp PDF gốc");
  expect(documentApi.download).toHaveBeenCalledExactlyOnceWith(
    "first-document",
  );
  expect(documentApi.content).not.toHaveBeenCalled();
  await act(async () => file.resolve(new Blob(["original PDF"])));
  expect(
    await screen.findByRole("region", { name: "PDF gốc trang 1" }),
  ).toHaveTextContent("blob:original-pdf");
});

test("tab navigation moves focus without fetching until the original tab is activated", async () => {
  drawer();
  const information = screen.getByRole("tab", { name: "Thông tin" });
  const original = screen.getByRole("tab", { name: "Nội dung gốc" });
  information.focus();
  await userEvent.keyboard("{ArrowRight}");
  expect(original).toHaveFocus();
  expect(information).toHaveAttribute("aria-selected", "true");
  expect(documentApi.download).not.toHaveBeenCalled();
  await userEvent.keyboard("{Enter}");
  expect(
    await screen.findByRole("region", { name: "PDF gốc trang 1" }),
  ).toBeVisible();
  expect(documentApi.download).toHaveBeenCalledTimes(1);
  await userEvent.keyboard("{Home}");
  expect(information).toHaveFocus();
  await userEvent.keyboard(" ");
  expect(information).toHaveAttribute("aria-selected", "true");
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:original-pdf");
});

test.each(["UPLOADED", "PROCESSING", "READY", "FAILED"] as const)(
  "original PDF preview is available while processing status is %s",
  async (processing_status) => {
    drawer(fixture({ processing_status }));
    await userEvent.click(screen.getByRole("tab", { name: "Nội dung gốc" }));
    expect(
      await screen.findByRole("region", { name: "PDF gốc trang 1" }),
    ).toBeVisible();
    expect(documentApi.download).toHaveBeenCalledExactlyOnceWith(
      "first-document",
    );
  },
);

test("explicit approximate DOCX viewing fetches the original and keeps download available after an error", async () => {
  const file = deferred<Blob>();
  vi.mocked(documentApi.download).mockReturnValue(file.promise);
  const document = fixture({ file_name: "Bài giảng.docx" });
  const view = drawer(document);
  await userEvent.click(screen.getByRole("tab", { name: "Nội dung gốc" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Bộ dựng Word chưa sẵn sàng.",
  );
  const approximate = screen.getByRole("button", {
    name: "Xem bản văn bản gần đúng",
  });
  expect(approximate).toBeEnabled();
  expect(documentApi.download).not.toHaveBeenCalled();
  await userEvent.click(approximate);
  await screen.findByText("Đang tải tệp Word gốc…");
  expect(documentApi.download).toHaveBeenCalledExactlyOnceWith(
    "first-document",
  );
  expect(documentApi.content).not.toHaveBeenCalled();
  await act(async () =>
    file.reject(new Error("Bạn không có quyền xem tài liệu này.")),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Bạn không có quyền xem tài liệu này.",
  );
  await userEvent.click(screen.getByRole("button", { name: "Tải tệp gốc" }));
  expect(view.props.onDownload).toHaveBeenCalledExactlyOnceWith(document);
  expect(URL.createObjectURL).not.toHaveBeenCalled();
});

test("explicit approximate DOC opens extracted segments without claiming physical pages", async () => {
  vi.mocked(documentApi.content).mockResolvedValue({
    document_id: "first-document",
    document_name: "Bài giảng.doc",
    location_type: "SEGMENT",
    fidelity: "EXTRACTED_TEXT",
    physical_page_numbers_available: false,
    segments: [
      { segment_number: 1, text: "Địa chỉ IP quản trị là 10.20.30.40." },
    ],
  });
  const document = fixture({
    file_name: "Bài giảng.doc",
    mime_type: "application/msword",
  });
  const view = drawer(document);
  expect(documentApi.content).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole("tab", { name: "Nội dung gốc" }));
  await userEvent.click(
    await screen.findByRole("button", { name: "Xem bản văn bản gần đúng" }),
  );
  const text = await screen.findByRole("region", {
    name: "Văn bản DOC trích xuất",
  });
  expect(text).toHaveTextContent("Địa chỉ IP quản trị là 10.20.30.40.");
  expect(text).toHaveTextContent("Đoạn trích 1");
  expect(documentApi.content).toHaveBeenCalledExactlyOnceWith("first-document");
  expect(documentApi.download).not.toHaveBeenCalled();
  expect(screen.queryByRole("spinbutton", { name: "Trang Word" })).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Tải tệp gốc" }));
  expect(view.props.onDownload).toHaveBeenCalledExactlyOnceWith(document);
});

test("Word details use native page metadata by default without downloading or extracting the original", async () => {
  vi.mocked(documentApi.preview).mockResolvedValue({
    document_id: "first-document",
    document_name: "Bài giảng.docx",
    preview_id: "a".repeat(64),
    renderer: "LIBREOFFICE",
    original_layout_verified: false,
    page_count: 3,
    pages: [1, 2, 3].map((page_number) => ({
      page_number,
      width: 816,
      height: 1056,
      pixel_width: 2,
      pixel_height: 2,
    })),
  });
  vi.mocked(documentApi.previewPage).mockResolvedValue(
    new Blob(["synthetic page"], { type: "image/png" }),
  );
  drawer(fixture({ file_name: "Bài giảng.docx" }));
  await userEvent.click(screen.getByRole("tab", { name: "Nội dung gốc" }));
  expect(
    await screen.findByRole("img", { name: "Trang Word 1 / 3" }),
  ).toBeVisible();
  expect(screen.getByRole("spinbutton", { name: "Trang Word" })).toHaveValue(1);
  expect(screen.getByLabelText("Tỷ lệ Word")).toHaveTextContent("100%");
  expect(documentApi.download).not.toHaveBeenCalled();
  expect(documentApi.content).not.toHaveBeenCalled();
  expect(documentApi.previewPage).toHaveBeenCalledWith(
    "first-document",
    1,
    "a".repeat(64),
    expect.any(AbortSignal),
  );
});

test("returning to metadata drops an unfinished original response and fetches anew on next view", async () => {
  const first = deferred<Blob>();
  vi.mocked(documentApi.download).mockReturnValueOnce(first.promise);
  drawer();
  await userEvent.click(screen.getByRole("tab", { name: "Nội dung gốc" }));
  await userEvent.click(screen.getByRole("tab", { name: "Thông tin" }));
  await act(async () => first.resolve(new Blob(["late old PDF"])));
  expect(URL.createObjectURL).not.toHaveBeenCalled();
  expect(screen.queryByRole("region", { name: /PDF gốc/ })).toBeNull();
  await userEvent.click(screen.getByRole("tab", { name: "Nội dung gốc" }));
  expect(
    await screen.findByRole("region", { name: "PDF gốc trang 1" }),
  ).toBeVisible();
  expect(documentApi.download).toHaveBeenCalledTimes(2);
});

test("closing invalidates a pending PDF and reopening the same ID always starts with metadata", async () => {
  const first = deferred<Blob>();
  vi.mocked(documentApi.download).mockReturnValueOnce(first.promise);
  const view = drawer();
  await userEvent.click(screen.getByRole("tab", { name: "Nội dung gốc" }));
  view.update({ open: false });
  await act(async () => first.resolve(new Blob(["late closed PDF"])));
  expect(URL.createObjectURL).not.toHaveBeenCalled();
  view.update({ open: true });
  expect(screen.getByRole("tab", { name: "Thông tin" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  expect(screen.queryByRole("region", { name: /PDF gốc/ })).toBeNull();
  expect(documentApi.download).toHaveBeenCalledTimes(1);
});

test("switching IDs with the same filename revokes the old blob and resets metadata", async () => {
  const view = drawer();
  await userEvent.click(screen.getByRole("tab", { name: "Nội dung gốc" }));
  await screen.findByRole("region", { name: "PDF gốc trang 1" });
  view.update({ document: fixture({ id: "second-document" }) });
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:original-pdf");
  expect(screen.getByRole("tab", { name: "Thông tin" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  expect(screen.queryByRole("region", { name: /PDF gốc/ })).toBeNull();
  await userEvent.click(screen.getByRole("tab", { name: "Nội dung gốc" }));
  await screen.findByRole("region", { name: "PDF gốc trang 1" });
  expect(documentApi.download).toHaveBeenLastCalledWith("second-document");
});

test("a pending response for a switched document never creates or displays a stale blob", async () => {
  const first = deferred<Blob>();
  vi.mocked(documentApi.download).mockReturnValueOnce(first.promise);
  const view = drawer();
  await userEvent.click(screen.getByRole("tab", { name: "Nội dung gốc" }));
  view.update({ document: fixture({ id: "second-document" }) });
  await act(async () => first.resolve(new Blob(["late previous PDF"])));
  expect(URL.createObjectURL).not.toHaveBeenCalled();
  expect(screen.getByRole("tab", { name: "Thông tin" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
});

test.each([
  "Bạn không có quyền xem tài liệu này.",
  "Không tìm thấy tệp gốc.",
  "Tệp gốc không khớp thông tin toàn vẹn.",
])("original API error stays recoverable: %s", async (message) => {
  vi.mocked(documentApi.download).mockRejectedValueOnce(new Error(message));
  const document = fixture({ processing_status: "FAILED" });
  const view = drawer(document);
  await userEvent.click(screen.getByRole("tab", { name: "Nội dung gốc" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(message);
  await userEvent.click(screen.getByRole("button", { name: "Tải tệp gốc" }));
  expect(view.props.onDownload).toHaveBeenCalledExactlyOnceWith(document);
  await userEvent.click(screen.getByRole("button", { name: "Thử tải lại" }));
  expect(
    await screen.findByRole("region", { name: "PDF gốc trang 1" }),
  ).toBeVisible();
  expect(screen.queryByRole("alert")).toBeNull();
  expect(documentApi.download).toHaveBeenCalledTimes(2);
  await userEvent.click(screen.getByRole("tab", { name: "Thông tin" }));
  await userEvent.click(screen.getByRole("button", { name: "Thử xử lý lại" }));
  await userEvent.click(screen.getByRole("button", { name: "Xóa tài liệu" }));
  expect(view.props.onRetry).toHaveBeenCalledExactlyOnceWith(document);
  expect(view.props.onDelete).toHaveBeenCalledExactlyOnceWith(document);
});

test("closing an active PDF revokes its URL and returns focus to the document trigger", async () => {
  function Harness() {
    const [open, setOpen] = useState(false);
    const trigger = useRef<HTMLButtonElement>(null);
    return (
      <>
        <button ref={trigger} onClick={() => setOpen(true)}>
          Mở tài liệu
        </button>
        <DocumentDetailDrawer
          document={fixture()}
          open={open}
          onOpenChange={setOpen}
          onDownload={vi.fn()}
          onRetry={vi.fn()}
          onDelete={vi.fn()}
          returnFocusRef={trigger}
        />
      </>
    );
  }
  render(<Harness />);
  await userEvent.click(screen.getByRole("button", { name: "Mở tài liệu" }));
  await userEvent.click(screen.getByRole("tab", { name: "Nội dung gốc" }));
  await screen.findByRole("region", { name: "PDF gốc trang 1" });
  const dialog = screen.getByRole("dialog", { name: "Bài giảng.pdf" });
  await userEvent.click(
    within(dialog).getByRole("button", { name: "Đóng chi tiết tài liệu" }),
  );
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:original-pdf");
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Mở tài liệu" })).toHaveFocus(),
  );
});

test("one viewer header uses filename as title with original download and no repeated heading", async () => {
  drawer();
  const dialog = screen.getByRole("dialog", { name: "Bài giảng.pdf" });
  const header = dialog.querySelector(".document-viewer-header")!;
  expect(
    within(header as HTMLElement).getByRole("heading", {
      name: "Bài giảng.pdf",
    }),
  ).toHaveAttribute("title", "Bài giảng.pdf");
  expect(
    within(header as HTMLElement).getByRole("button", { name: "Tải tệp gốc" }),
  ).toBeEnabled();
  expect(screen.queryByText("Chi tiết tài liệu")).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("tab", { name: "Nội dung gốc" }));
  await screen.findByRole("region", { name: "PDF gốc trang 1" });
  expect(
    screen.getAllByRole("heading", { name: "Bài giảng.pdf" }),
  ).toHaveLength(1);
  expect(dialog.querySelector(".admin-doc-drawer-footer")).not.toBeVisible();
});
