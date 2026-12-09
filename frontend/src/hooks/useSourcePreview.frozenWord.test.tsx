import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { apiRequest } from "../api/http";
import { useSourcePreview } from "./useSourcePreview";
import type { WordDocumentContent } from "../types/domain";
const source = {
  document_id: "document",
  document_name: "Frozen.docx",
  page_number: 2,
};
afterEach(() => vi.unstubAllGlobals());
test("a frozen/custom source without a verified Word loader never falls back to the live document endpoint", async () => {
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  const { result } = renderHook(() =>
    useSourcePreview(async () => new Blob(), null),
  );
  await act(async () => result.current.open(source));
  await act(async () => result.current.loadContent());
  expect(fetcher).not.toHaveBeenCalled();
  expect(result.current.content).toBeNull();
  expect(result.current.contentError).toContain("bản chụp nguồn");
});
test("an injected frozen Word loader reads only its authenticated research scope", async () => {
  const fetcher = vi.fn(
    async (_url: RequestInfo | URL) =>
      new Response(
        JSON.stringify({
          document_id: "document",
          document_name: "Frozen.docx",
          location_type: "SEGMENT",
          segments: [{ segment_number: 2, text: "Frozen evidence." }],
        }),
        { headers: { "content-type": "application/json" } },
      ),
  );
  vi.stubGlobal("fetch", fetcher);
  const { result } = renderHook(() =>
    useSourcePreview(
      async () => new Blob(),
      (id) =>
        apiRequest<WordDocumentContent>(
          `/research/runs/frozen-run/sources/${id}/content`,
        ),
    ),
  );
  await act(async () => result.current.open(source));
  await act(async () => result.current.loadContent());
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(fetcher.mock.calls[0][0]).toMatch(
    /\/research\/runs\/frozen-run\/sources\/document\/content$/,
  );
  expect(result.current.content?.segments[0].text).toBe("Frozen evidence.");
});
