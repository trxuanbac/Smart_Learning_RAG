import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { useDocumentProcessing } from "./useDocumentProcessing";
import { documentApi } from "../api/documentApi";
import type { Document } from "../types/domain";
vi.mock("../api/documentApi", () => ({
  documentApi: { listPage: vi.fn(), get: vi.fn() },
}));
const row: Document = {
  id: "file",
  uploader_id: "owner",
  file_name: "Bài học.DOCX",
  mime_type:
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  file_size: 100,
  subject_id: null,
  visibility: "PRIVATE",
  processing_status: "PROCESSING",
  created_at: "2026-10-26T17:00:00Z",
  updated_at: "2026-10-26T17:00:00Z",
};
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(documentApi.listPage).mockResolvedValue({
    items: [],
    total: 0,
    offset: 0,
    limit: 20,
  });
});
test("private owner directory never requests the mixed private document collection", async () => {
  const { result } = renderHook(() =>
    useDocumentProcessing({ visibility: "PRIVATE" }, "admin", {
      enabled: false,
    }),
  );
  await act(async () => {});
  expect(documentApi.listPage).not.toHaveBeenCalled();
  expect(result.current.data).toBeUndefined();
  expect(result.current.loading).toBe(false);
});
test("URL-controlled document page uses its offset and size without resetting to the hook default", async () => {
  vi.mocked(documentApi.listPage).mockResolvedValue({
    items: [],
    total: 140,
    offset: 100,
    limit: 50,
  });
  const callback = vi.fn();
  const { result } = renderHook(() =>
    useDocumentProcessing({}, "admin", {
      offset: 100,
      limit: 50,
      onOffsetChange: callback,
    }),
  );
  await waitFor(() => expect(result.current.total).toBe(140));
  expect(documentApi.listPage).toHaveBeenCalledWith(
    expect.objectContaining({ offset: 100, limit: 50 }),
  );
  expect(result.current.offset).toBe(100);
  expect(result.current.limit).toBe(50);
  act(() => result.current.setOffset(50));
  expect(callback).toHaveBeenCalledWith(50);
});
test("polled or locally updated private records cannot enter shared-only results", async () => {
  const { result } = renderHook(() =>
    useDocumentProcessing({ shared_only: true }, "admin"),
  );
  await waitFor(() => expect(result.current.data).toEqual([]));
  act(() => result.current.upsert(row));
  expect(result.current.data).toEqual([]);
});
test("retained processing jobs obey file type and Vietnam date boundaries", async () => {
  const { result } = renderHook(() =>
    useDocumentProcessing(
      { file_type: "DOCX", date_from: "2026-10-27", date_to: "2026-10-27" },
      "admin",
    ),
  );
  await waitFor(() => expect(result.current.data).toEqual([]));
  act(() => result.current.upsert(row));
  expect(result.current.data?.map((d) => d.id)).toEqual(["file"]);
  act(() =>
    result.current.upsert({
      ...row,
      id: "before",
      created_at: "2026-10-26T16:59:59Z",
    }),
  );
  act(() =>
    result.current.upsert({
      ...row,
      id: "after",
      created_at: "2026-10-27T17:00:00Z",
    }),
  );
  act(() =>
    result.current.upsert({ ...row, id: "pdf", file_name: "Other.pdf" }),
  );
  expect(result.current.data?.map((d) => d.id)).toEqual(["file"]);
});
