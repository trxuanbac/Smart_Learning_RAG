import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PdfDocumentViewer } from "./PdfDocumentViewer";

const pdfMock = vi.hoisted(() => ({ getDocument: vi.fn() }));
vi.mock("pdfjs-dist", () => ({
  GlobalWorkerOptions: {},
  getDocument: pdfMock.getDocument,
}));
type Dimensions = { width: number; height: number };
let viewport = { width: 820, height: 620 };
let resize: () => void;
let documentTask: {
  promise: Promise<unknown>;
  destroy: ReturnType<typeof vi.fn>;
};
let pages: ReturnType<typeof createPage>[];
let getPage: ReturnType<typeof vi.fn>;
const excerpt = "Máy chủ lưu trữ dữ liệu";
function createPage({ width, height }: Dimensions) {
  return {
    getViewport: vi.fn(({ scale }: { scale: number }) => ({
      width: width * scale,
      height: height * scale,
      convertToViewportPoint: (x: number, y: number) => [x * scale, y * scale],
    })),
    render: vi.fn(
      (): { promise: Promise<void>; cancel: ReturnType<typeof vi.fn> } => ({
        promise: Promise.resolve(),
        cancel: vi.fn(),
      }),
    ),
    getTextContent: vi.fn(async () => ({
      items: [
        {
          str: excerpt,
          width: 200,
          height: 12,
          transform: [1, 0, 0, 1, 20, 40],
        },
      ],
    })),
  };
}
beforeEach(() => {
  viewport = { width: 820, height: 620 };
  pages = Array.from({ length: 73 }, (_, index) =>
    createPage(
      index === 0 ? { width: 1000, height: 500 } : { width: 500, height: 1000 },
    ),
  );
  getPage = vi.fn(async (page: number) => pages[page - 1]);
  documentTask = {
    promise: Promise.resolve({ numPages: 73, getPage }),
    destroy: vi.fn(),
  };
  pdfMock.getDocument.mockReturnValue(documentTask);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      ok: true,
      arrayBuffer: async () => new ArrayBuffer(8),
    })),
  );
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private callback: () => void) {}
      observe(target: Element) {
        if (target.classList.contains("pdf-page-scroll"))
          resize = this.callback;
      }
      disconnect() {}
    },
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
    {} as CanvasRenderingContext2D,
  );
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(
    function (this: HTMLElement) {
      return (this as HTMLElement).classList.contains("pdf-page-scroll")
        ? viewport.width
        : 0;
    },
  );
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(
    function (this: HTMLElement) {
      return (this as HTMLElement).classList.contains("pdf-page-scroll")
        ? viewport.height
        : 0;
    },
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
async function ready() {
  await screen.findByRole("button", { name: "Vừa trang PDF" });
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Phóng to PDF" })).toBeEnabled(),
  );
}
function scrollArea() {
  return document.querySelector<HTMLDivElement>(".pdf-page-scroll")!;
}
function canvas(page: number) {
  return screen.getByLabelText<HTMLCanvasElement>(`Nội dung PDF trang ${page}`);
}
function size(page: number) {
  return {
    width: Number.parseFloat(canvas(page).style.width),
    height: Number.parseFloat(canvas(page).style.height),
  };
}

describe("PDF reading controls", () => {
  it("moves controls into the shared header without reloading the PDF or resetting the reading state", async () => {
    const header = document.createElement("div");
    const expandedHeader = document.createElement("div");
    document.body.append(header, expandedHeader);
    const { rerender, unmount } = render(
      <PdfDocumentViewer
        url="blob:document"
        initialPage={1}
        continuous
        toolbarContainer={header}
      />,
    );
    try {
      await ready();
      const navigation = within(header).getByRole("spinbutton", {
        name: "Trang PDF",
      });
      expect(scrollArea().closest(".pdf-document-viewer")).not.toContainElement(
        navigation,
      );
      fireEvent.change(navigation, { target: { value: "57" } });
      await waitFor(() => expect(canvas(57)).toBeVisible());
      fireEvent.click(
        within(header).getByRole("button", { name: "Phóng to PDF" }),
      );
      await waitFor(() => expect(size(57).width).toBe(375));
      const originalCanvas = canvas(57);
      rerender(
        <PdfDocumentViewer
          url="blob:document"
          initialPage={1}
          continuous
          toolbarContainer={expandedHeader}
        />,
      );
      expect(header).toBeEmptyDOMElement();
      expect(
        within(expandedHeader).getByRole("spinbutton", { name: "Trang PDF" }),
      ).toHaveValue(57);
      expect(
        within(expandedHeader).getByLabelText("Tỷ lệ PDF"),
      ).toHaveTextContent("75%");
      expect(canvas(57)).toBe(originalCanvas);
      expect(pdfMock.getDocument).toHaveBeenCalledOnce();
      expect(fetch).toHaveBeenCalledOnce();
      unmount();
      expect(expandedHeader).toBeEmptyDOMElement();
    } finally {
      unmount();
      header.remove();
      expandedHeader.remove();
    }
  });

  it("opens in Fit PDF Page mode by default on both page orientations and reflows through viewport resize", async () => {
    const { rerender } = render(
      <PdfDocumentViewer url="blob:document" initialPage={1} />,
    );
    await ready();
    await waitFor(() => expect(size(1)).toEqual({ width: 800, height: 400 }));
    expect(screen.getByLabelText("Tỷ lệ PDF")).toHaveTextContent(/^80%$/);
    expect(
      screen.getByRole("button", { name: "Vừa trang PDF" }),
    ).toHaveAttribute("aria-pressed", "true");
    viewport = { width: 360, height: 520 };
    act(() => resize());
    await waitFor(() => expect(size(1)).toEqual({ width: 340, height: 170 }));
    fireEvent.change(screen.getByRole("spinbutton", { name: "Trang PDF" }), {
      target: { value: "2" },
    });
    await waitFor(() => expect(size(2)).toEqual({ width: 250, height: 500 }));
    expect(screen.getByLabelText("Tỷ lệ PDF")).toHaveTextContent(/^50%$/);
    fireEvent.click(screen.getByRole("button", { name: "Phóng to PDF" }));
    await waitFor(() => expect(size(2).width).toBe(312.5));
    rerender(<PdfDocumentViewer url="blob:next-document" initialPage={2} />);
    await ready();
    await waitFor(() => expect(size(2)).toEqual({ width: 250, height: 500 }));
    expect(screen.getByLabelText("Tỷ lệ PDF")).toHaveTextContent(/^50%$/);
  });

  it("resets to Fit PDF Page on every expansion while retaining the page, reading offset and source session", async () => {
    const { rerender } = render(
      <PdfDocumentViewer
        url="blob:document"
        initialPage={1}
        continuous
        expanded={false}
      />,
    );
    await ready();
    fireEvent.change(screen.getByRole("spinbutton", { name: "Trang PDF" }), {
      target: { value: "57" },
    });
    await waitFor(() => expect(size(57).height).toBe(600));
    fireEvent.click(screen.getByRole("button", { name: "Phóng to PDF" }));
    await waitFor(() => expect(size(57).height).toBe(750));
    const pageTop = scrollArea().scrollTop;
    fireEvent.scroll(scrollArea(), { target: { scrollTop: pageTop + 150 } });
    rerender(
      <PdfDocumentViewer
        url="blob:document"
        initialPage={1}
        continuous
        expanded
      />,
    );
    await ready();
    await waitFor(() => expect(size(57)).toEqual({ width: 300, height: 600 }));
    expect(screen.getByLabelText("Tỷ lệ PDF")).toHaveTextContent(/^60%$/);
    expect(screen.getByRole("spinbutton", { name: "Trang PDF" })).toHaveValue(
      57,
    );
    const slot = document.querySelector<HTMLElement>('[data-pdf-page="57"]')!;
    // 150px into a zoomed 750px page is 120px into the fitted 600px page.
    const slots = Array.from(
      document.querySelectorAll<HTMLElement>(".pdf-page-slot"),
    );
    const top = slots
      .slice(0, slots.indexOf(slot))
      .reduce(
        (sum, page) => sum + Number.parseFloat(page.style.height) + 16,
        0,
      );
    expect(scrollArea().scrollTop).toBeCloseTo(top + 120);
    fireEvent.click(screen.getByRole("button", { name: "Phóng to PDF" }));
    await waitFor(() => expect(size(57).width).toBe(375));
    rerender(
      <PdfDocumentViewer
        url="blob:document"
        initialPage={1}
        continuous
        expanded={false}
      />,
    );
    await ready();
    expect(screen.getByLabelText("Tỷ lệ PDF")).toHaveTextContent(/^75%$/);
    rerender(
      <PdfDocumentViewer
        url="blob:document"
        initialPage={1}
        continuous
        expanded
      />,
    );
    await ready();
    await waitFor(() => expect(size(57).width).toBe(300));
    expect(screen.getByLabelText("Tỷ lệ PDF")).toHaveTextContent(/^60%$/);
    expect(screen.getByRole("spinbutton", { name: "Trang PDF" })).toHaveValue(
      57,
    );
    expect(pdfMock.getDocument).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("fits native landscape and portrait pages to both dimensions and reflows on viewport resize", async () => {
    render(<PdfDocumentViewer url="blob:document" initialPage={1} />);
    await ready();
    fireEvent.click(screen.getByRole("button", { name: "Vừa trang PDF" }));
    await waitFor(() => expect(size(1)).toEqual({ width: 800, height: 400 }));
    fireEvent.change(screen.getByRole("spinbutton", { name: "Trang PDF" }), {
      target: { value: "2" },
    });
    await waitFor(() => expect(size(2)).toEqual({ width: 300, height: 600 }));
    expect(screen.getByLabelText("Tỷ lệ PDF")).toHaveTextContent("60%");
    viewport.height = 420;
    act(() => resize());
    await waitFor(() => expect(size(2)).toEqual({ width: 200, height: 400 }));
    fireEvent.click(
      screen.getByRole("button", { name: "Vừa chiều ngang PDF" }),
    );
    await waitFor(() => expect(size(2)).toEqual({ width: 800, height: 1600 }));
  });
  it("re-rasterizes zoom, retains single-page defaults and only highlights the original evidence page", async () => {
    render(
      <PdfDocumentViewer
        url="blob:document"
        initialPage={1}
        excerpt={excerpt}
        toolbarActions={<button>Expand test</button>}
      />,
    );
    await ready();
    await screen.findByText(
      "Đã đánh dấu các dòng khớp đoạn tham chiếu trên trang PDF.",
    );
    expect(document.querySelectorAll("canvas")).toHaveLength(1);
    expect(screen.getByTestId("pdf-evidence-highlight")).toBeVisible();
    expect(screen.getByRole("button", { name: "Expand test" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Phóng to PDF" }));
    await waitFor(() => expect(size(1).width).toBe(1000));
    fireEvent.click(screen.getByRole("button", { name: "Trang PDF tiếp" }));
    await waitFor(() => expect(canvas(2)).toBeVisible());
    await waitFor(() =>
      expect(
        screen.queryByTestId("pdf-evidence-highlight"),
      ).not.toBeInTheDocument(),
    );
    expect(
      screen.queryByLabelText("Nội dung PDF trang 1"),
    ).not.toBeInTheDocument();
    expect(pdfMock.getDocument).toHaveBeenCalledTimes(1);
  });
  it("reads through pages using native scrolling, synchronizes navigation and unloads distant canvases", async () => {
    render(
      <PdfDocumentViewer url="blob:document" initialPage={1} continuous />,
    );
    await ready();
    const area = scrollArea();
    expect(area).toHaveAttribute("tabindex", "0");
    expect(document.querySelectorAll("canvas").length).toBeLessThanOrEqual(3);
    const first = document.querySelector<HTMLElement>('[data-pdf-page="1"]')!;
    fireEvent.scroll(area, {
      target: { scrollTop: Number.parseFloat(first.style.height) + 16 },
    });
    await waitFor(() =>
      expect(screen.getByRole("spinbutton", { name: "Trang PDF" })).toHaveValue(
        2,
      ),
    );
    fireEvent.change(screen.getByRole("spinbutton", { name: "Trang PDF" }), {
      target: { value: "57" },
    });
    await waitFor(() => expect(canvas(57)).toBeVisible());
    expect(area.scrollTop).toBeGreaterThan(10000);
    expect(
      screen.queryByLabelText("Nội dung PDF trang 1"),
    ).not.toBeInTheDocument();
    expect(document.querySelectorAll("canvas").length).toBeLessThanOrEqual(3);
    const oldTop = area.scrollTop;
    fireEvent.click(screen.getByRole("button", { name: "Phóng to PDF" }));
    await waitFor(() => expect(area.scrollTop).toBeGreaterThan(oldTop));
    expect(screen.getByRole("spinbutton", { name: "Trang PDF" })).toHaveValue(
      57,
    );
    fireEvent.click(screen.getByRole("button", { name: "Trang PDF tiếp" }));
    await waitFor(() =>
      expect(screen.getByRole("spinbutton", { name: "Trang PDF" })).toHaveValue(
        58,
      ),
    );
    expect(pdfMock.getDocument).toHaveBeenCalledTimes(1);
  });
  it("keeps the exact native scroll position when the next partially visible page becomes current", async () => {
    render(
      <PdfDocumentViewer url="blob:document" initialPage={1} continuous />,
    );
    await ready();
    const area = scrollArea();
    fireEvent.scroll(area, { target: { scrollTop: 150 } });
    expect(screen.getByRole("spinbutton", { name: "Trang PDF" })).toHaveValue(
      1,
    );
    expect(area.scrollTop).toBe(150);
    fireEvent.scroll(area, { target: { scrollTop: 450 } });
    await waitFor(() =>
      expect(screen.getByRole("spinbutton", { name: "Trang PDF" })).toHaveValue(
        2,
      ),
    );
    expect(area.scrollTop).toBe(450);
  });
  it("keeps navigation on a short first page and fits the entire current page after reading midway", async () => {
    viewport = { width: 360, height: 520 };
    render(
      <PdfDocumentViewer url="blob:document" initialPage={1} continuous />,
    );
    await ready();
    const area = scrollArea();
    fireEvent.click(screen.getByRole("button", { name: "Vừa trang PDF" }));
    await waitFor(() => expect(size(2).height).toBe(500));
    fireEvent.scroll(area, { target: { scrollTop: 0 } });
    expect(screen.getByRole("spinbutton", { name: "Trang PDF" })).toHaveValue(
      1,
    );
    fireEvent.change(screen.getByRole("spinbutton", { name: "Trang PDF" }), {
      target: { value: "57" },
    });
    await waitFor(() => expect(canvas(57)).toBeVisible());
    const pageTop = area.scrollTop;
    fireEvent.scroll(area, { target: { scrollTop: pageTop + 220 } });
    fireEvent.click(screen.getByRole("button", { name: "Vừa trang PDF" }));
    await waitFor(() => expect(area.scrollTop).toBe(pageTop));
    expect(screen.getByRole("spinbutton", { name: "Trang PDF" })).toHaveValue(
      57,
    );
    fireEvent.change(screen.getByRole("spinbutton", { name: "Trang PDF" }), {
      target: { value: "1" },
    });
    fireEvent.scroll(area, { target: { scrollTop: 0 } });
    expect(screen.getByRole("spinbutton", { name: "Trang PDF" })).toHaveValue(
      1,
    );
  });
  it("keeps the final page current when the browser clamps navigation below its top edge", async () => {
    viewport = { width: 820, height: 1200 };
    render(
      <PdfDocumentViewer url="blob:document" initialPage={1} continuous />,
    );
    await ready();
    fireEvent.change(screen.getByRole("spinbutton", { name: "Trang PDF" }), {
      target: { value: "73" },
    });
    await waitFor(() => expect(canvas(73)).toBeVisible());
    await ready();
    const slots = Array.from(
      document.querySelectorAll<HTMLElement>(".pdf-page-slot"),
    );
    const documentHeight = slots.reduce(
      (height, slot) => height + Number.parseFloat(slot.style.height) + 16,
      20,
    );
    const area = scrollArea();
    Object.defineProperty(area, "scrollHeight", { value: documentHeight });
    fireEvent.scroll(area, {
      target: { scrollTop: documentHeight - viewport.height },
    });
    await waitFor(() =>
      expect(screen.getByRole("spinbutton", { name: "Trang PDF" })).toHaveValue(
        73,
      ),
    );
  });
  it("cancels in-progress renderers and releases their backing stores on URL changes", async () => {
    let finish: () => void = () => {};
    const cancel = vi.fn(() => finish());
    pages[0].render.mockReturnValue({
      promise: new Promise<void>((resolve) => {
        finish = resolve;
      }),
      cancel,
    });
    const { rerender, unmount } = render(
      <PdfDocumentViewer url="blob:first" initialPage={1} />,
    );
    await waitFor(() => expect(pages[0].render).toHaveBeenCalled());
    const firstCanvas = canvas(1);
    rerender(
      <PdfDocumentViewer
        url="https://unsafe.example/file.pdf"
        initialPage={1}
      />,
    );
    await screen.findByRole("alert");
    await waitFor(() => expect(cancel).toHaveBeenCalled());
    await waitFor(() => expect(firstCanvas.width * firstCanvas.height).toBe(0));
    expect(documentTask.destroy).toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledTimes(1);
    unmount();
  });
  it("keeps each high-DPI canvas within twelve million pixels", async () => {
    vi.spyOn(window, "devicePixelRatio", "get").mockReturnValue(2);
    viewport = { width: 7000, height: 7000 };
    render(<PdfDocumentViewer url="blob:document" initialPage={2} />);
    await ready();
    fireEvent.click(
      screen.getByRole("button", { name: "Vừa chiều ngang PDF" }),
    );
    await waitFor(() =>
      expect(canvas(2).width * canvas(2).height).toBeGreaterThan(11_900_000),
    );
    expect(canvas(2).width * canvas(2).height).toBeLessThanOrEqual(12_000_000);
  });

  it("ignores a late PDF load from a previous source", async () => {
    let resolveOld: (value: unknown) => void = () => {};
    const oldGetPage = vi.fn(async () => pages[0]);
    const oldTask = {
      promise: new Promise((resolve) => {
        resolveOld = resolve;
      }),
      destroy: vi.fn(),
    };
    pdfMock.getDocument.mockReturnValueOnce(oldTask);
    const { rerender } = render(
      <PdfDocumentViewer url="blob:old" initialPage={1} />,
    );
    await waitFor(() => expect(pdfMock.getDocument).toHaveBeenCalledTimes(1));
    rerender(<PdfDocumentViewer url="blob:new" initialPage={2} />);
    await ready();
    await act(async () => {
      resolveOld({ numPages: 73, getPage: oldGetPage });
    });
    expect(canvas(2)).toBeVisible();
    expect(
      screen.queryByLabelText("Nội dung PDF trang 1"),
    ).not.toBeInTheDocument();
    expect(oldGetPage).not.toHaveBeenCalled();
    expect(oldTask.destroy).toHaveBeenCalledOnce();
  });

  it("keeps ambiguous evidence unmarked instead of guessing a line", async () => {
    const item = {
      str: excerpt,
      width: 200,
      height: 12,
      transform: [1, 0, 0, 1, 20, 40],
    };
    pages[0].getTextContent.mockResolvedValue({
      items: [item, { ...item, transform: [1, 0, 0, 1, 20, 80] }],
    });
    render(
      <PdfDocumentViewer
        url="blob:document"
        initialPage={1}
        excerpt={excerpt}
      />,
    );
    await screen.findByText(
      "Đoạn này xuất hiện nhiều lần; chưa đánh dấu để tránh nhầm vị trí.",
    );
    expect(
      screen.queryByTestId("pdf-evidence-highlight"),
    ).not.toBeInTheDocument();
  });
});
