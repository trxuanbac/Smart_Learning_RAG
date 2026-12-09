import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { WordDocumentViewer } from "./WordDocumentViewer";

vi.mock("../api/documentApi", () => ({
  documentApi: {
    preview: vi
      .fn()
      .mockRejectedValue(new Error("Bản xem phân trang chưa khả dụng")),
    previewPage: vi.fn(),
  },
}));

// Fetching/parsing is covered separately; jsdom cannot lay out the Word frame.
vi.mock("../hooks/useWordDocumentPreview", () => ({
  useWordDocumentPreview: () => ({
    html: '<!doctype html><html><body><section class="word-document">Tiếng Việt</section></body></html>',
    content: null,
    pending: false,
    error: "",
    legacy: false,
    retry: () => {},
  }),
}));
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test("standalone approximate Word keeps preview limits in an information action without an extra label or note row", async () => {
  render(<WordDocumentViewer documentId="id" documentName="Tài liệu.docx" />);
  await userEvent.click(
    await screen.findByRole("button", { name: "Xem bản văn bản gần đúng" }),
  );
  expect(screen.queryByText("Bản xem Word")).toBeNull();
  expect(
    screen.queryByText(
      "Bố cục xem trước có thể khác ứng dụng Word. Số trang vật lý chưa được xác minh.",
    ),
  ).toBeNull();
  expect(screen.queryByRole("spinbutton")).toBeNull();
  await userEvent.click(
    screen.getByRole("button", { name: "Thông tin bản xem Word" }),
  );
  expect(
    screen.getByRole("dialog", { name: "Thông tin bản xem Word" }),
  ).toHaveTextContent("Số trang vật lý chưa được xác minh.");
});

test("queued width-fit observations cannot override 100% after expansion or a manual reset", async () => {
  const callbacks: (() => void)[] = [];
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: () => void) {
        callbacks.push(callback);
      }
      observe() {}
      disconnect() {}
    },
  );
  const { rerender } = render(
    <WordDocumentViewer documentId="id" documentName="Tài liệu.docx" />,
  );
  await userEvent.click(
    await screen.findByRole("button", { name: "Xem bản văn bản gần đúng" }),
  );
  const frame = screen.getByTitle<HTMLIFrameElement>(
    "Bản xem Word — Tài liệu.docx",
  );
  frame.contentDocument!.body.innerHTML =
    '<section class="word-document">Tiếng Việt</section>';
  Object.defineProperty(frame, "clientWidth", { value: 820 });
  Object.defineProperty(
    frame.contentDocument!.querySelector("section"),
    "offsetWidth",
    { value: 1000 },
  );
  fireEvent.load(frame);
  fireEvent.click(screen.getByRole("button", { name: "Vừa chiều ngang Word" }));
  await waitFor(() =>
    expect(screen.getByLabelText("Tỷ lệ Word")).toHaveTextContent(/^79%$/),
  );
  const queued = callbacks.at(-1)!;
  rerender(
    <WordDocumentViewer
      documentId="id"
      documentName="Tài liệu.docx"
      expanded
    />,
  );
  await waitFor(() =>
    expect(screen.getByLabelText("Tỷ lệ Word")).toHaveTextContent(/^100%$/),
  );
  act(() => queued());
  expect(screen.getByLabelText("Tỷ lệ Word")).toHaveTextContent(/^100%$/);
  expect(frame.contentDocument!.body.style.zoom).toBe("1");
  fireEvent.click(screen.getByRole("button", { name: "Vừa chiều ngang Word" }));
  const anotherQueued = callbacks.at(-1)!;
  fireEvent.click(screen.getByRole("button", { name: "Kích thước gốc Word" }));
  act(() => anotherQueued());
  expect(screen.getByLabelText("Tỷ lệ Word")).toHaveTextContent(/^100%$/);
});

test("a supplied header host owns compact controls and reveals Word limits only on request", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const { rerender, unmount } = render(
    <WordDocumentViewer
      documentId="id"
      documentName="Tài liệu.docx"
      toolbarContainer={host}
    />,
  );
  try {
    await userEvent.click(
      await screen.findByRole("button", { name: "Xem bản văn bản gần đúng" }),
    );
    const toolbar = within(host).getByRole("toolbar", {
      name: "Điều khiển Word",
    });
    expect(
      document.querySelector(".word-document-viewer"),
    ).not.toContainElement(toolbar);
    const frame = screen.getByTitle("Bản xem Word — Tài liệu.docx");
    expect(within(host).getByLabelText("Tỷ lệ Word")).toHaveTextContent(
      /^100%$/,
    );
    const information = within(host).getByRole("button", {
      name: "Thông tin bản xem Word",
    });
    await userEvent.click(information);
    const note = screen.getByRole("dialog", { name: "Thông tin bản xem Word" });
    expect(note).toHaveTextContent("Số trang vật lý chưa được xác minh.");
    await userEvent.keyboard("{Escape}");
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Thông tin bản xem Word" }),
      ).toBeNull(),
    );
    await waitFor(() => expect(information).toHaveFocus());
    await userEvent.click(
      within(host).getByRole("button", { name: "Phóng to Word" }),
    );
    expect(within(host).getByLabelText("Tỷ lệ Word")).toHaveTextContent(
      /^125%$/,
    );
    rerender(
      <WordDocumentViewer
        documentId="id"
        documentName="Tài liệu.docx"
        toolbarContainer={host}
        expanded
      />,
    );
    await waitFor(() =>
      expect(within(host).getByLabelText("Tỷ lệ Word")).toHaveTextContent(
        /^100%$/,
      ),
    );
    expect(screen.getByTitle("Bản xem Word — Tài liệu.docx")).toBe(frame);
  } finally {
    unmount();
    host.remove();
  }
});
