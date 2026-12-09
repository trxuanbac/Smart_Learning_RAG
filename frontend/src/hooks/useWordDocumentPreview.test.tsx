import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { documentApi } from "../api/documentApi";
import { renderWordPreview } from "../utils/renderWordPreview";
import { useWordDocumentPreview } from "./useWordDocumentPreview";

vi.mock("../api/documentApi", () => ({
  documentApi: { download: vi.fn(), content: vi.fn() },
}));
vi.mock("../utils/renderWordPreview", () => ({ renderWordPreview: vi.fn() }));
const html = "<html><body><p>Tiếng Việt — English</p></body></html>";
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((yes) => {
    resolve = yes;
  });
  return { promise, resolve };
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(documentApi.download).mockResolvedValue(
    new Blob(["synthetic DOCX bytes"]),
  );
  vi.mocked(renderWordPreview).mockResolvedValue(html);
});

test("StrictMode replay shares one original request and one render", async () => {
  const { result } = renderHook(
    () => useWordDocumentPreview("docx-id", "Bài giảng.docx"),
    { reactStrictMode: true },
  );
  await waitFor(() => expect(result.current.html).toBe(html));
  expect(documentApi.download).toHaveBeenCalledExactlyOnceWith("docx-id");
  expect(renderWordPreview).toHaveBeenCalledTimes(1);
});

test("StrictMode does not hide a denied request behind an automatic second request", async () => {
  vi.mocked(documentApi.download).mockRejectedValueOnce(
    new Error("Không có quyền truy cập."),
  );
  const { result } = renderHook(
    () => useWordDocumentPreview("docx-id", "Bài giảng.docx"),
    { reactStrictMode: true },
  );
  await waitFor(() =>
    expect(result.current.error).toBe("Không có quyền truy cập."),
  );
  expect(result.current.html).toBe("");
  expect(result.current.pending).toBe(false);
  expect(documentApi.download).toHaveBeenCalledTimes(1);
  act(() => result.current.retry());
  await waitFor(() => expect(result.current.html).toBe(html));
  expect(result.current.error).toBe("");
  expect(documentApi.download).toHaveBeenCalledTimes(2);
});

test("a closed pending source is not parsed or displayed later", async () => {
  const file = deferred<Blob>();
  vi.mocked(documentApi.download).mockReturnValue(file.promise);
  const { unmount } = renderHook(
    () => useWordDocumentPreview("docx-id", "Bài giảng.docx"),
    { reactStrictMode: true },
  );
  unmount();
  await act(async () => file.resolve(new Blob(["late closed source"])));
  expect(renderWordPreview).not.toHaveBeenCalled();
});

test("oversized files fail before download and malformed DOCX errors are readable", async () => {
  const { result, rerender } = renderHook(
    ({ size }) => useWordDocumentPreview("docx-id", "Bài giảng.docx", size),
    { initialProps: { size: 26 * 1024 * 1024 } },
  );
  await waitFor(() => expect(result.current.error).toMatch(/25 MB/));
  expect(documentApi.download).not.toHaveBeenCalled();
  vi.mocked(renderWordPreview).mockRejectedValue(
    new Error(
      "JSZip cannot find End of Central Directory https://example.invalid/internal",
    ),
  );
  rerender({ size: 20 });
  await waitFor(() =>
    expect(result.current.error).toMatch(/Không đọc được bản xem DOCX/),
  );
  expect(result.current.error).not.toMatch(/JSZip|https:/);
});
