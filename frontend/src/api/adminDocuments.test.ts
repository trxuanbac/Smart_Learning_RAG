import { afterEach, expect, test, vi } from "vitest";
import { documentApi } from "./documentApi";
import { userApi } from "./userApi";

afterEach(() => vi.unstubAllGlobals());
function pageResponse() {
  return new Response("[]", {
    status: 200,
    headers: { "X-Total-Count": "47", "Content-Type": "application/json" },
  });
}
test("admin document paging serializes shared/date/type predicates while retaining array/header pagination", async () => {
  const fetcher = vi.fn().mockResolvedValue(pageResponse());
  vi.stubGlobal("fetch", fetcher);
  const page = await documentApi.listPage({
    shared_only: true,
    file_type: "DOCX",
    date_from: "2026-10-01",
    offset: 20,
    limit: 20,
  } as Parameters<typeof documentApi.listPage>[0]);
  const url = new URL(String(fetcher.mock.calls[0][0]), "http://localhost");
  expect(url.pathname).toBe("/api/v1/documents");
  expect(url.searchParams.get("shared_only")).toBe("true");
  expect(url.searchParams.get("file_type")).toBe("DOCX");
  expect(url.searchParams.get("date_from")).toBe("2026-10-01");
  expect(page).toEqual({ items: [], total: 47, offset: 20, limit: 20 });
});
test("private owner directory uses a paged admin API rather than the document page length", async () => {
  const fetcher = vi.fn().mockResolvedValue(pageResponse());
  vi.stubGlobal("fetch", fetcher);
  const page = await documentApi.privateOwnersPage({
    q: "Bắc",
    offset: 20,
    limit: 20,
  });
  const url = new URL(String(fetcher.mock.calls[0][0]), "http://localhost");
  expect(url.pathname).toBe("/api/v1/documents/private-owners");
  expect(url.searchParams.get("q")).toBe("Bắc");
  expect(page.total).toBe(47);
});
test("admin owner picker searches one user page and reads its filtered total", async () => {
  const fetcher = vi.fn().mockResolvedValue(pageResponse());
  vi.stubGlobal("fetch", fetcher);
  const page = await userApi.listPage({
    q: "same@example.test",
    offset: 0,
    limit: 20,
  });
  const url = new URL(String(fetcher.mock.calls[0][0]), "http://localhost");
  expect(url.pathname).toBe("/api/v1/users");
  expect(url.searchParams.get("q")).toBe("same@example.test");
  expect(page.total).toBe(47);
});
