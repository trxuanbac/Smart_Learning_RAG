import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { useDocumentProcessing } from "./useDocumentProcessing";
import { documentApi } from "../api/documentApi";
import type { Document } from "../types/domain";

vi.mock("../api/documentApi", () => ({
  documentApi: { listPage: vi.fn(), get: vi.fn() },
}));

test("a metadata refresh started under another account cannot enter the new account's library", async () => {
  const item: Document = {
    id: "old",
    uploader_id: "a",
    file_name: "Private.pdf",
    visibility: "PRIVATE",
    subject_id: null,
    mime_type: "application/pdf",
    file_size: 10,
    processing_status: "FAILED",
    created_at: "",
    updated_at: "",
  };
  vi.mocked(documentApi.listPage)
    .mockResolvedValueOnce({ items: [item], total: 1, offset: 0, limit: 20 })
    .mockResolvedValue({ items: [], total: 0, offset: 0, limit: 20 });
  let resolve!: (item: Document) => void;
  vi.mocked(documentApi.get).mockReturnValue(
    new Promise((done) => {
      resolve = done;
    }),
  );
  const { result, rerender } = renderHook(
    ({ owner }) => useDocumentProcessing({}, owner),
    { initialProps: { owner: "a" } },
  );
  await waitFor(() => expect(result.current.data?.[0].id).toBe("old"));
  let request!: Promise<void>;
  act(() => {
    request = result.current.refresh("old");
  });
  rerender({ owner: "b" });
  await waitFor(() => expect(result.current.data).toEqual([]));
  await act(async () => {
    resolve(item);
    await request;
  });
  expect(result.current.data).toEqual([]);
});
