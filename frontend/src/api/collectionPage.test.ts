import { afterEach, expect, test, vi } from "vitest";
import { conversationApi } from "./conversationApi";
import { documentApi } from "./documentApi";

afterEach(() => vi.unstubAllGlobals());

test("document pages keep server totals and literal search in one authorized request", async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValue(
      new Response("[]", { headers: { "X-Total-Count": "57" } }),
    );
  vi.stubGlobal("fetch", fetcher);
  const controller = new AbortController();
  const page = await documentApi.listPage({
    q: "100%_\\",
    visibility: "PRIVATE",
    offset: 40,
    limit: 20,
    signal: controller.signal,
  });
  expect(page).toEqual({ items: [], total: 57, offset: 40, limit: 20 });
  const url = new URL(fetcher.mock.calls[0][0], "http://localhost");
  expect(url.searchParams.get("q")).toBe("100%_\\");
  expect(url.searchParams.get("visibility")).toBe("PRIVATE");
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(fetcher.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
});

test("conversation pages support scoped search without auto-fetching later pages", async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValue(
      new Response("[]", { headers: { "X-Total-Count": "1000" } }),
    );
  vi.stubGlobal("fetch", fetcher);
  expect(
    (
      await conversationApi.listPage({
        q: "Ôn tập",
        scope: "SUBJECT",
        limit: 1,
      })
    ).total,
  ).toBe(1000);
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(String(fetcher.mock.calls[0][0])).toContain("scope=SUBJECT");
});

test("rename sends only the title to the compatible PATCH route", async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValue(new Response('{"id":"c1","title":"New"}'));
  vi.stubGlobal("fetch", fetcher);
  await conversationApi.rename("c1", "New");
  expect(fetcher.mock.calls[0][0]).toBe("/api/v1/conversations/c1");
  expect(fetcher.mock.calls[0][1]).toMatchObject({
    method: "PATCH",
    body: '{"title":"New"}',
  });
});
