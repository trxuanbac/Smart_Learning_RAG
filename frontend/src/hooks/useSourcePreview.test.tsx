import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useSourcePreview } from "./useSourcePreview";
import type { WordDocumentContent } from "../types/domain";
import { saveBlob } from "../utils/format";
vi.mock("../utils/format", () => ({ saveBlob: vi.fn() }));

afterEach(() => vi.unstubAllGlobals());
function urls() {
  vi.stubGlobal("URL", {
    createObjectURL: vi.fn(() => "blob:test-preview"),
    revokeObjectURL: vi.fn(),
  });
}
const first = { document_id: "d1", document_name: "PDF 1", page_number: 1 };

it("does not display bytes of a previous document under a new document name while loading", async () => {
  urls();
  let resolveNext!: (blob: Blob) => void;
  const load = vi
    .fn()
    .mockResolvedValueOnce(new Blob(["PDF 1"]))
    .mockImplementationOnce(
      () =>
        new Promise<Blob>((resolve) => {
          resolveNext = resolve;
        }),
    );
  const { result } = renderHook(() => useSourcePreview(load));
  await act(() => result.current.open(first));
  let pending!: Promise<void>;
  act(() => {
    pending = result.current.open({
      document_id: "d2",
      document_name: "PDF 2",
      page_number: 2,
    });
  });
  expect(result.current.url).toBeNull();
  expect(result.current.source?.document_id).toBe("d2");
  await act(async () => {
    resolveNext(new Blob(["PDF 2"]));
    await pending;
  });
  expect(result.current.url).toBe("blob:test-preview");
});

it("changes page/excerpt in the same authorized PDF without downloading its bytes again", async () => {
  urls();
  const load = vi.fn().mockResolvedValue(new Blob(["PDF"]));
  const { result } = renderHook(() => useSourcePreview(load));
  await act(() => result.current.open(first));
  await act(() =>
    result.current.open({
      ...first,
      page_number: 3,
      text: "Nguồn khác trên cùng PDF",
    }),
  );
  expect(load).toHaveBeenCalledTimes(1);
  expect(result.current.source?.page_number).toBe(3);
  expect(result.current.url).toBe("blob:test-preview");
});

it("downloading another document does not relabel the open evidence preview", async () => {
  urls();
  const load = vi.fn().mockResolvedValue(new Blob(["PDF"]));
  const { result } = renderHook(() => useSourcePreview(load));
  await act(() => result.current.open(first));
  await act(() =>
    result.current.open(
      { document_id: "d2", document_name: "PDF 2", page_number: 7 },
      true,
    ),
  );
  expect(result.current.source).toEqual(first);
  expect(result.current.url).toBe("blob:test-preview");
});

it("retries the failed download rather than opening the currently viewed document", async () => {
  urls();
  const load = vi
    .fn()
    .mockResolvedValueOnce(new Blob(["first"]))
    .mockRejectedValueOnce(new Error("Tải PDF thất bại"))
    .mockResolvedValueOnce(new Blob(["second"]));
  const { result } = renderHook(() => useSourcePreview(load));
  await act(() => result.current.open(first));
  await act(() =>
    result.current.open(
      { document_id: "d2", document_name: "PDF 2", page_number: 7 },
      true,
    ),
  );
  expect(result.current.error).toBe("Tải PDF thất bại");
  await act(() => result.current.retry());
  expect(load.mock.calls.map((call) => call[0])).toEqual(["d1", "d2", "d2"]);
  expect(saveBlob).toHaveBeenLastCalledWith(expect.any(Blob), "PDF 2");
  expect(result.current.source).toEqual(first);
  expect(result.current.error).toBe("");
});

const word = {
  document_id: "word",
  document_name: "Notes.doc",
  page_number: 1,
};
function wordContent(document_id: string): WordDocumentContent {
  return {
    document_id,
    document_name: `${document_id}.doc`,
    location_type: "SEGMENT",
    segments: [{ segment_number: 1, text: "Original Word text" }],
  };
}

it("uses one authorized Word text response for different cited segments and clears it before opening a different document", async () => {
  urls();
  let complete!: (content: WordDocumentContent) => void;
  const load = vi.fn();
  const loadWord = vi
    .fn()
    .mockResolvedValueOnce(wordContent("word"))
    .mockImplementationOnce(
      () =>
        new Promise<WordDocumentContent>((resolve) => {
          complete = resolve;
        }),
    );
  const { result } = renderHook(() => useSourcePreview(load, loadWord));
  await act(() => result.current.open(word));
  expect(loadWord).not.toHaveBeenCalled();
  await act(() => result.current.loadContent());
  await act(() => result.current.open({ ...word, page_number: 3 }));
  await act(() => result.current.loadContent());
  expect(loadWord).toHaveBeenCalledTimes(1);
  expect(load).not.toHaveBeenCalled();
  expect(result.current.source?.page_number).toBe(3);
  expect(result.current.url).toBeNull();
  let pending!: Promise<void>;
  act(() => {
    void result.current.open({
      document_id: "new",
      document_name: "New.docx",
      page_number: 1,
    });
  });
  expect(result.current.content).toBeNull();
  act(() => {
    pending = result.current.loadContent();
  });
  await act(async () => {
    complete(wordContent("new"));
    await pending;
  });
  expect(result.current.content?.document_id).toBe("new");
});

it("does not reopen a closed Word preview when its pending response arrives", async () => {
  let complete!: (content: WordDocumentContent) => void;
  const loadWord = vi.fn(
    () =>
      new Promise<WordDocumentContent>((resolve) => {
        complete = resolve;
      }),
  );
  const { result } = renderHook(() => useSourcePreview(vi.fn(), loadWord));
  await act(() => result.current.open(word));
  let pending!: Promise<void>;
  act(() => {
    pending = result.current.loadContent();
  });
  act(() => result.current.close());
  await act(async () => {
    complete(wordContent("word"));
    await pending;
  });
  expect(result.current.content).toBeNull();
  expect(result.current.pending).toBe(false);
  expect(result.current.contentPending).toBe(false);
  expect(result.current.source).toBeNull();
});

it("rejects a Word content response for a different document", async () => {
  const { result } = renderHook(() =>
    useSourcePreview(vi.fn(), vi.fn().mockResolvedValue(wordContent("other"))),
  );
  await act(() => result.current.open(word));
  await act(() => result.current.loadContent());
  expect(result.current.content).toBeNull();
  expect(result.current.contentError).toBe(
    "Nội dung nguồn không khớp tài liệu đã chọn.",
  );
});

it("opens original Word metadata without extraction or a transformed blob", async () => {
  urls();
  const load = vi.fn();
  const loadWord = vi.fn();
  const { result } = renderHook(() => useSourcePreview(load, loadWord));
  await act(() => result.current.open(word));
  expect(result.current.source).toEqual(word);
  expect(result.current.content).toBeNull();
  expect(result.current.pending).toBe(false);
  expect(result.current.contentPending).toBe(false);
  expect(loadWord).not.toHaveBeenCalled();
  expect(load).not.toHaveBeenCalled();
  expect(URL.createObjectURL).not.toHaveBeenCalled();
});

it("can download exact original bytes when optional extraction fails", async () => {
  const original = new Blob(["Original Word bytes"], {
    type: "application/msword",
  });
  const load = vi.fn().mockResolvedValue(original);
  const loadWord = vi
    .fn()
    .mockRejectedValue(new Error("Trích xuất không sẵn sàng"));
  const { result } = renderHook(() => useSourcePreview(load, loadWord));
  await act(() => result.current.open(word));
  await act(() => result.current.loadContent());
  expect(result.current.contentError).toBe("Trích xuất không sẵn sàng");
  expect(result.current.error).toBe("");
  await act(() => result.current.open(word, true));
  expect(saveBlob).toHaveBeenLastCalledWith(original, word.document_name);
  expect(result.current.source).toEqual(word);
  expect(result.current.contentError).toBe("Trích xuất không sẵn sàng");
});

it("loading extracted text and original download do not cancel one another", async () => {
  let complete!: (content: WordDocumentContent) => void;
  const original = new Blob(["original"]);
  const loadWord = vi.fn(
    () =>
      new Promise<WordDocumentContent>((resolve) => {
        complete = resolve;
      }),
  );
  const { result } = renderHook(() =>
    useSourcePreview(vi.fn().mockResolvedValue(original), loadWord),
  );
  await act(() => result.current.open(word));
  let pending!: Promise<void>;
  act(() => {
    pending = result.current.loadContent();
  });
  await act(() => result.current.open(word, true));
  await act(async () => {
    complete(wordContent("word"));
    await pending;
  });
  expect(result.current.content?.document_id).toBe("word");
  expect(result.current.contentPending).toBe(false);
  expect(result.current.pending).toBe(false);
  expect(saveBlob).toHaveBeenLastCalledWith(original, word.document_name);
});

it("never shows optional extraction from a previously selected Word", async () => {
  let complete!: (content: WordDocumentContent) => void;
  const loadWord = vi.fn(
    () =>
      new Promise<WordDocumentContent>((resolve) => {
        complete = resolve;
      }),
  );
  const { result } = renderHook(() => useSourcePreview(vi.fn(), loadWord));
  await act(() => result.current.open(word));
  let pending!: Promise<void>;
  act(() => {
    pending = result.current.loadContent();
  });
  await act(() =>
    result.current.open({
      ...word,
      document_id: "different",
      document_name: "Different.docx",
    }),
  );
  await act(async () => {
    complete(wordContent("word"));
    await pending;
  });
  expect(result.current.content).toBeNull();
  expect(result.current.contentPending).toBe(false);
  expect(result.current.source?.document_id).toBe("different");
});
