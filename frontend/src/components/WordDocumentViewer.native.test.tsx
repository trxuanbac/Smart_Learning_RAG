import { StrictMode } from "react";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { documentApi } from "../api/documentApi";
import { useWordDocumentPreview } from "../hooks/useWordDocumentPreview";
import { WordDocumentViewer } from "./WordDocumentViewer";

vi.mock("../api/documentApi", () => ({
  documentApi: {
    preview: vi.fn(),
    previewPage: vi.fn(),
    download: vi.fn(),
    content: vi.fn(),
  },
}));
vi.mock("../hooks/useWordDocumentPreview", () => ({
  useWordDocumentPreview: vi.fn(() => ({
    html: "<html><body>Approximate Word</body></html>",
    content: null,
    pending: false,
    error: "",
    legacy: false,
    retry: vi.fn(),
  })),
}));
const native = (document_id = "a", count = 30) => ({
  document_id,
  document_name: `${document_id}.docx`,
  preview_id: "a".repeat(64),
  renderer: "LIBREOFFICE" as const,
  original_layout_verified: false as const,
  page_count: count,
  pages: Array.from({ length: count }, (_, index) => ({
    page_number: index + 1,
    width: 793.733,
    height: 1122.533,
    pixel_width: 1191,
    pixel_height: 1684,
  })),
});
const create = vi.fn();
const revoke = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useWordDocumentPreview).mockReturnValue({
    html: "<html><body>Approximate Word</body></html>",
    content: null,
    pending: false,
    error: "",
    legacy: false,
    retry: vi.fn(),
  });
  let counter = 0;
  create.mockImplementation(() => `blob:word-native-${++counter}`);
  Object.defineProperty(URL, "createObjectURL", {
    value: create,
    configurable: true,
  });
  Object.defineProperty(URL, "revokeObjectURL", {
    value: revoke,
    configurable: true,
  });
  vi.mocked(documentApi.preview).mockImplementation(async (id) => native(id));
  vi.mocked(documentApi.previewPage).mockResolvedValue(
    new Blob(["synthetic PNG"], { type: "image/png" }),
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const ready = async () => {
  const page = await screen.findByRole("spinbutton", { name: "Trang Word" });
  await waitFor(() => expect(page).toBeEnabled());
  return page;
};

test("native Word uses 96dpi geometry unchanged and loads only neighboring authenticated pages in StrictMode", async () => {
  const { unmount } = render(
    <StrictMode>
      <WordDocumentViewer documentId="a" documentName="a.docx" />
    </StrictMode>,
  );
  const page = await ready();
  await screen.findByRole("img", { name: "Trang Word 1 / 30" });
  expect(documentApi.preview).toHaveBeenCalledTimes(1);
  expect(useWordDocumentPreview).not.toHaveBeenCalled();
  expect(document.querySelector("iframe")).toBeNull();
  expect(screen.getByLabelText("Tỷ lệ Word")).toHaveTextContent(/^100%$/);
  const first = document.querySelector<HTMLElement>('[data-word-page="1"]')!;
  expect(first.style.width).toBe("793.733px");
  expect(first.style.height).toBe("1122.533px");
  expect(documentApi.previewPage).toHaveBeenCalledTimes(2);
  fireEvent.change(page, { target: { value: "20" } });
  await screen.findByRole("img", { name: "Trang Word 20 / 30" });
  expect(documentApi.previewPage).toHaveBeenCalledTimes(5);
  expect(
    vi
      .mocked(documentApi.previewPage)
      .mock.calls.slice(2)
      .map((call) => call[1]),
  ).toEqual([19, 20, 21]);
  expect(screen.getAllByRole("img").length).toBeLessThanOrEqual(3);
  await waitFor(() =>
    expect(revoke).toHaveBeenCalledWith("blob:word-native-1"),
  );
  unmount();
  await act(async () => {});
  expect(revoke).toHaveBeenCalledTimes(create.mock.calls.length);
});

test("native zoom and header portal retain current page while expansion restores 100%", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const { rerender, unmount } = render(
    <WordDocumentViewer
      documentId="a"
      documentName="a.docx"
      toolbarContainer={host}
    />,
  );
  try {
    const page = await ready();
    fireEvent.change(page, { target: { value: "5" } });
    await screen.findByRole("img", { name: "Trang Word 5 / 30" });
    await userEvent.click(
      within(host).getByRole("button", { name: "Phóng to Word" }),
    );
    expect(within(host).getByLabelText("Tỷ lệ Word")).toHaveTextContent("125%");
    expect(
      document.querySelector<HTMLElement>('[data-word-page="5"]')!.style.width,
    ).toBe(`${793.733 * 1.25}px`);
    rerender(
      <WordDocumentViewer
        documentId="a"
        documentName="a.docx"
        toolbarContainer={host}
        expanded
      />,
    );
    expect(within(host).getByLabelText("Tỷ lệ Word")).toHaveTextContent("100%");
    expect(page).toHaveValue(5);
    await userEvent.click(
      within(host).getByRole("button", { name: "Thông tin bản xem Word" }),
    );
    const info = screen.getByRole("dialog", { name: "Thông tin bản xem Word" });
    expect(info).toHaveTextContent("LibreOffice");
    expect(info).toHaveTextContent("Microsoft Word");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(info).not.toBeInTheDocument());
  } finally {
    unmount();
    host.remove();
  }
});

test("moving native Word controls between header hosts preserves the same page, raster and zoom", async () => {
  const first = document.createElement("div");
  const second = document.createElement("div");
  document.body.append(first, second);
  const { rerender, unmount } = render(
    <WordDocumentViewer
      documentId="a"
      documentName="a.docx"
      toolbarContainer={first}
    />,
  );
  try {
    const page = await ready();
    fireEvent.change(page, { target: { value: "5" } });
    const raster = await screen.findByRole("img", {
      name: "Trang Word 5 / 30",
    });
    await userEvent.click(
      within(first).getByRole("button", { name: "Phóng to Word" }),
    );
    const requests = vi.mocked(documentApi.previewPage).mock.calls.length;
    rerender(
      <WordDocumentViewer
        documentId="a"
        documentName="a.docx"
        toolbarContainer={second}
      />,
    );
    expect(within(first).queryByRole("toolbar")).toBeNull();
    expect(
      within(second).getByRole("spinbutton", { name: "Trang Word" }),
    ).toHaveValue(5);
    expect(within(second).getByLabelText("Tỷ lệ Word")).toHaveTextContent(
      /^125%$/,
    );
    expect(screen.getByRole("img", { name: "Trang Word 5 / 30" })).toBe(raster);
    expect(documentApi.preview).toHaveBeenCalledTimes(1);
    expect(documentApi.previewPage).toHaveBeenCalledTimes(requests);
    expect(useWordDocumentPreview).not.toHaveBeenCalled();
  } finally {
    unmount();
    first.remove();
    second.remove();
  }
});

test("legacy DOC exposes only meaningful text-view actions in the shared controls", async () => {
  vi.mocked(documentApi.preview).mockRejectedValue(
    new Error("Bản xem phân trang chưa khả dụng"),
  );
  vi.mocked(useWordDocumentPreview).mockReturnValue({
    html: "",
    content: {
      document_id: "a",
      document_name: "a.doc",
      location_type: "SEGMENT",
      segments: [{ segment_number: 1, text: "Nội dung DOC tiếng Việt." }],
    },
    pending: false,
    error: "",
    legacy: true,
    retry: vi.fn(),
  });
  render(<WordDocumentViewer documentId="a" documentName="a.doc" />);
  await userEvent.click(
    await screen.findByRole("button", { name: "Xem bản văn bản gần đúng" }),
  );
  expect(screen.queryByRole("spinbutton")).toBeNull();
  expect(
    screen.queryByRole("button", {
      name: /Vừa chiều ngang|Vừa trang|Trang Word/,
    }),
  ).toBeNull();
  expect(screen.queryByText("Văn bản DOC")).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Phóng to Word" }));
  expect(screen.getByLabelText("Tỷ lệ Word")).toHaveTextContent(/^125%$/);
  expect(
    document.querySelector<HTMLElement>(".word-document-text")!.style.zoom,
  ).toBe("1.25");
  await userEvent.click(
    screen.getByRole("button", { name: "Thông tin bản xem Word" }),
  );
  expect(
    screen.getByRole("dialog", { name: "Thông tin bản xem Word" }),
  ).toHaveTextContent("vị trí đoạn không phải số trang Word");
});

for (const failure of [
  new Error("Máy chủ chưa tạo được bản xem."),
  Object.assign(new Error("Bạn không có quyền xem tài liệu."), { status: 403 }),
]) {
  test(`a native failure requires explicit opt-in before approximate Word (${failure.message})`, async () => {
    vi.mocked(documentApi.preview).mockRejectedValue(failure);
    render(<WordDocumentViewer documentId="a" documentName="a.docx" />);
    await screen.findByRole("alert");
    expect(useWordDocumentPreview).not.toHaveBeenCalled();
    expect(document.querySelector("iframe")).toBeNull();
    await userEvent.click(
      screen.getByRole("button", { name: "Xem bản văn bản gần đúng" }),
    );
    expect(useWordDocumentPreview).toHaveBeenCalled();
    expect(screen.getByTitle("Bản xem Word — a.docx")).toBeInTheDocument();
  });
}

for (const changes of [
  { pages: [] },
  { document_id: "other" },
  { preview_id: "invalid" },
  { original_layout_verified: true },
  {
    pages: [
      {
        page_number: 1,
        width: -1,
        height: 100,
        pixel_width: 2,
        pixel_height: 2,
      },
    ],
    page_count: 1,
  },
]) {
  test(`corrupt native metadata cannot create a successful reader (${JSON.stringify(changes)})`, async () => {
    vi.mocked(documentApi.preview).mockResolvedValue({
      ...native(),
      ...changes,
    } as ReturnType<typeof native>);
    render(<WordDocumentViewer documentId="a" documentName="a.docx" />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /bản xem|nguồn|trang/i,
    );
    expect(documentApi.previewPage).not.toHaveBeenCalled();
    expect(useWordDocumentPreview).not.toHaveBeenCalled();
  });
}

test("native retry recovers metadata without silently invoking the HTML renderer", async () => {
  vi.mocked(documentApi.preview).mockRejectedValueOnce(
    new Error("Chưa tạo được bản xem"),
  );
  render(<WordDocumentViewer documentId="a" documentName="a.docx" />);
  await screen.findByRole("alert");
  await userEvent.click(
    screen.getByRole("button", { name: "Thử xem lại Word" }),
  );
  await ready();
  await screen.findByRole("img", { name: "Trang Word 1 / 30" });
  expect(documentApi.preview).toHaveBeenCalledTimes(2);
  expect(useWordDocumentPreview).not.toHaveBeenCalled();
});

test("switching documents aborts stale native metadata and never displays the old document", async () => {
  let finish!: (value: ReturnType<typeof native>) => void;
  vi.mocked(documentApi.preview).mockImplementation((id) =>
    id === "a"
      ? new Promise((resolve) => {
          finish = resolve;
        })
      : Promise.resolve(native(id)),
  );
  const { rerender, unmount } = render(
    <WordDocumentViewer documentId="a" documentName="a.docx" />,
  );
  await waitFor(() => expect(documentApi.preview).toHaveBeenCalledTimes(1));
  const oldSignal = vi.mocked(documentApi.preview).mock.calls[0][1]!;
  rerender(<WordDocumentViewer documentId="b" documentName="b.doc" />);
  await ready();
  await waitFor(() => expect(oldSignal.aborted).toBe(true));
  await act(async () => {
    finish(native("a"));
  });
  await screen.findByRole("img", { name: "Trang Word 1 / 30" });
  expect(
    vi
      .mocked(documentApi.previewPage)
      .mock.calls.every((call) => call[0] === "b"),
  ).toBe(true);
  unmount();
  await act(async () => {});
});

test("late native image responses after close never create object URLs", async () => {
  const pending: ((blob: Blob) => void)[] = [];
  vi.mocked(documentApi.previewPage).mockImplementation(
    () => new Promise((resolve) => pending.push(resolve)),
  );
  const { unmount } = render(
    <StrictMode>
      <WordDocumentViewer documentId="a" documentName="a.docx" />
    </StrictMode>,
  );
  await ready();
  await waitFor(() => expect(pending).toHaveLength(2));
  const signals = vi
    .mocked(documentApi.previewPage)
    .mock.calls.map((call) => call[3]!);
  unmount();
  await act(async () => {});
  expect(signals.every((signal) => signal.aborted)).toBe(true);
  await act(async () =>
    pending.forEach((resolve) =>
      resolve(new Blob(["PNG"], { type: "image/png" })),
    ),
  );
  expect(create).not.toHaveBeenCalled();
});

test("an invalid page image has an explicit retry and never becomes a blank success", async () => {
  render(<WordDocumentViewer documentId="a" documentName="a.docx" />);
  await ready();
  fireEvent.error(
    await screen.findByRole("img", { name: "Trang Word 1 / 30" }),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent("trang 1");
  await userEvent.click(
    screen.getByRole("button", { name: "Thử tải lại trang Word 1" }),
  );
  await screen.findByRole("img", { name: "Trang Word 1 / 30" });
  expect(
    vi
      .mocked(documentApi.previewPage)
      .mock.calls.filter((call) => call[1] === 1),
  ).toHaveLength(2);
  expect(useWordDocumentPreview).not.toHaveBeenCalled();
});

test("native navigation clamps input and scroll tracking updates the nearby image window", async () => {
  render(<WordDocumentViewer documentId="a" documentName="a.docx" />);
  const page = await ready();
  const scroller = screen.getByRole("region", {
    name: "Các trang Word — a.docx",
  });
  Object.defineProperty(scroller, "clientHeight", { value: 400 });
  document
    .querySelectorAll<HTMLElement>("[data-word-page]")
    .forEach((element, index) => {
      Object.defineProperty(element, "offsetTop", { value: 16 + index * 1140 });
      Object.defineProperty(element, "offsetHeight", { value: 1122.533 });
    });
  scroller.scrollTop = 2400;
  fireEvent.scroll(scroller);
  await waitFor(() => expect(page).toHaveValue(3));
  await screen.findByRole("img", { name: "Trang Word 3 / 30" });
  await userEvent.click(
    screen.getByRole("button", { name: "Trang Word trước" }),
  );
  expect(page).toHaveValue(2);
  expect(scroller.scrollTop).toBe(1140);
  fireEvent.change(page, { target: { value: "999" } });
  expect(page).toHaveValue(30);
  expect(
    screen.getByRole("button", { name: "Trang Word tiếp theo" }),
  ).toBeDisabled();
  fireEvent.change(page, { target: { value: "-5" } });
  expect(page).toHaveValue(1);
  expect(
    screen.getByRole("button", { name: "Trang Word trước" }),
  ).toBeDisabled();
});

test("native fit-width uses CSS-pixel page widths and queued observations cannot override manual 100%", async () => {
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
    <WordDocumentViewer documentId="a" documentName="a.docx" />,
  );
  await ready();
  const scroller = screen.getByRole("region", {
    name: "Các trang Word — a.docx",
  });
  Object.defineProperty(scroller, "clientWidth", { value: 800 });
  await userEvent.click(
    screen.getByRole("button", { name: "Vừa chiều ngang Word" }),
  );
  expect(screen.getByLabelText("Tỷ lệ Word")).toHaveTextContent(/^97%$/);
  const queued = callbacks.at(-1)!;
  rerender(
    <WordDocumentViewer documentId="a" documentName="a.docx" expanded />,
  );
  expect(screen.getByLabelText("Tỷ lệ Word")).toHaveTextContent(/^100%$/);
  act(() => queued());
  expect(screen.getByLabelText("Tỷ lệ Word")).toHaveTextContent(/^100%$/);
  await userEvent.click(
    screen.getByRole("button", { name: "Vừa chiều ngang Word" }),
  );
  const anotherQueued = callbacks.at(-1)!;
  await userEvent.click(
    screen.getByRole("button", { name: "Kích thước gốc Word" }),
  );
  act(() => anotherQueued());
  expect(screen.getByLabelText("Tỷ lệ Word")).toHaveTextContent(/^100%$/);
});

test("non-PNG page responses remain errors with explicit recovery", async () => {
  vi.mocked(documentApi.previewPage).mockResolvedValue(
    new Blob(["<svg>untrusted</svg>"], { type: "image/svg+xml" }),
  );
  render(<WordDocumentViewer documentId="a" documentName="a.docx" />);
  await ready();
  const alerts = await screen.findAllByRole("alert");
  expect(alerts[0]).toHaveTextContent("không hợp lệ");
  expect(create).not.toHaveBeenCalled();
  expect(screen.queryAllByRole("img")).toHaveLength(0);
  expect(useWordDocumentPreview).not.toHaveBeenCalled();
});

test("a raster whose actual dimensions do not match native metadata is rejected", async () => {
  render(<WordDocumentViewer documentId="a" documentName="a.docx" />);
  await ready();
  const image = await screen.findByRole("img", { name: "Trang Word 1 / 30" });
  Object.defineProperty(image, "naturalWidth", { value: 1 });
  Object.defineProperty(image, "naturalHeight", { value: 1 });
  fireEvent.load(image);
  expect(await screen.findByRole("alert")).toHaveTextContent("ảnh trang 1");
  expect(revoke).toHaveBeenCalledWith("blob:word-native-1");
});

test("switching after a user chose approximate rendering restores native-first for the new document", async () => {
  vi.mocked(documentApi.preview).mockRejectedValueOnce(
    new Error("Unavailable"),
  );
  const { rerender } = render(
    <WordDocumentViewer documentId="a" documentName="a.docx" />,
  );
  await screen.findByRole("alert");
  await userEvent.click(
    screen.getByRole("button", { name: "Xem bản văn bản gần đúng" }),
  );
  expect(screen.getByTitle("Bản xem Word — a.docx")).toBeInTheDocument();
  rerender(<WordDocumentViewer documentId="b" documentName="b.doc" />);
  await ready();
  await screen.findByRole("img", { name: "Trang Word 1 / 30" });
  expect(document.querySelector("iframe")).toBeNull();
  expect(documentApi.preview).toHaveBeenLastCalledWith(
    "b",
    expect.any(AbortSignal),
  );
});
