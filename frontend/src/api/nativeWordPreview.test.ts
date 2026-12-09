import { afterEach, expect, test, vi } from "vitest";
import { documentApi } from "./documentApi";
import { tokenStore } from "../utils/tokenStore";

afterEach(() => {
  vi.unstubAllGlobals();
  tokenStore.clear();
});

test("native metadata and page bytes use the authenticated API with the preview version and caller cancellation", async () => {
  tokenStore.set("synthetic-native-word-token");
  const previewId = "a".repeat(64);
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(
      new Response(JSON.stringify({ preview_id: previewId }), {
        headers: { "Content-Type": "application/json" },
      }),
    )
    .mockResolvedValueOnce(
      new Response(new Uint8Array([137, 80, 78, 71]), {
        headers: { "Content-Type": "image/png" },
      }),
    );
  vi.stubGlobal("fetch", fetcher);
  const controller = new AbortController();
  await documentApi.preview("native-word", controller.signal);
  const page = await documentApi.previewPage(
    "native-word",
    2,
    previewId,
    controller.signal,
  );
  expect(page.type).toBe("image/png");
  const bytes = await new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = reject;
    reader.readAsArrayBuffer(page);
  });
  expect(new Uint8Array(bytes)).toEqual(new Uint8Array([137, 80, 78, 71]));
  const urls = fetcher.mock.calls.map(
    (call) => new URL(String(call[0]), "http://localhost"),
  );
  expect(urls[0].pathname).toBe("/api/v1/documents/native-word/preview");
  expect(urls[1].pathname).toBe(
    "/api/v1/documents/native-word/preview/pages/2",
  );
  expect(urls[1].searchParams.get("preview_id")).toBe(previewId);
  for (const [url, options] of fetcher.mock.calls) {
    expect(String(url)).not.toContain("synthetic-native-word-token");
    expect(options.headers.get("Authorization")).toBe(
      "Bearer synthetic-native-word-token",
    );
    expect(options.signal.aborted).toBe(false);
  }
  controller.abort();
  expect(fetcher.mock.calls.every((call) => call[1].signal.aborted)).toBe(true);
});

test("native page permission errors retain status and do not return an image blob", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ detail: "Forbidden" }), {
        status: 403,
        headers: { "Content-Type": "application/json" },
      }),
    ),
  );
  await expect(
    documentApi.previewPage("native-word", 1, "b".repeat(64)),
  ).rejects.toMatchObject({
    status: 403,
    message: "Bạn không có quyền thực hiện thao tác này.",
  });
});
