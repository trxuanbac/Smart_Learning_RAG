import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { PdfDocumentViewer } from "./PdfDocumentViewer";
const mock = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock("pdfjs-dist", () => ({
  GlobalWorkerOptions: {},
  getDocument: mock.load,
}));
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});
test("PDF search indexes beyond the visible page, navigates real matches, warns about scan gaps and remembers only opted-in positions", async () => {
  vi.stubGlobal("crypto", {
    subtle: { digest: vi.fn(async () => new Uint8Array(32).buffer) },
  });
  const reads = ["Máy chủ mạng", "", "Máy chủ lưu trữ"].map((str) =>
    vi.fn(async () => ({
      items: str
        ? [{ str, width: 140, height: 12, transform: [1, 0, 0, 1, 20, 60] }]
        : [],
    })),
  );
  const pdf = {
    numPages: 3,
    fingerprints: ["fixture-version"],
    getPage: vi.fn(async (page: number) => ({
      getTextContent: reads[page - 1],
      getViewport: ({ scale }: { scale: number }) => ({
        width: 600 * scale,
        height: 800 * scale,
        convertToViewportPoint: (x: number, y: number) => [
          x * scale,
          y * scale,
        ],
      }),
      render: () => ({ promise: Promise.resolve(), cancel: vi.fn() }),
    })),
  };
  mock.load.mockReturnValue({
    promise: Promise.resolve(pdf),
    destroy: vi.fn(),
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(new Uint8Array(8))),
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
    {} as CanvasRenderingContext2D,
  );
  render(
    <PdfDocumentViewer
      url="blob:search-fixture"
      documentId="fixture-doc"
      readerUserId="fixture-reader"
      readingIntent="BROWSE"
      initialPage={1}
    />,
  );
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Phóng to PDF" })).toBeEnabled(),
  );
  expect(screen.getByLabelText("Tỷ lệ PDF")).toHaveTextContent("90%");
  expect(screen.getByRole("button", { name: "Vừa trang PDF" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Tìm trong tài liệu" }),
  );
  await userEvent.type(screen.getByRole("searchbox"), "máy chủ");
  await screen.findByText("1 / 2 · Trang 1");
  expect(screen.getByText(/1 trang không có lớp văn bản/)).toBeVisible();
  expect(await screen.findByTestId("pdf-search-highlight")).toHaveClass(
    "is-current",
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Kết quả tìm kiếm tiếp theo" }),
  );
  await waitFor(() =>
    expect(screen.getByRole("spinbutton", { name: "Trang PDF" })).toHaveValue(
      3,
    ),
  );
  await userEvent.keyboard("{Escape}");
  expect(screen.queryByRole("searchbox")).toBeNull();
  expect(localStorage.length).toBe(0);
  await userEvent.click(
    screen.getByRole("button", { name: "Vị trí đọc trên thiết bị" }),
  );
  await userEvent.click(
    screen.getByRole("checkbox", {
      name: "Ghi nhớ vị trí đọc trên thiết bị này",
    }),
  );
  await screen.findByText(/Trang PDF 3/);
  expect(localStorage.length).toBe(1);
  fireEvent.click(screen.getByRole("button", { name: "Đóng vị trí đọc" }));
});
