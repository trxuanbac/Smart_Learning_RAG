import { afterEach, expect, it, vi } from "vitest";
import { researchApi } from "./researchApi";
import { tokenStore } from "../utils/tokenStore";

afterEach(() => {
  vi.unstubAllGlobals();
  tokenStore.clear();
});

it("downloads XLSX as an authenticated blob from the selected dataset endpoint", async () => {
  tokenStore.set("synthetic-test-token");
  const fetcher = vi.fn().mockResolvedValue(
    new Response("PK-test", {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      },
    }),
  );
  vi.stubGlobal("fetch", fetcher);
  const result = await researchApi.questionsXlsx("dataset / 1");
  expect(result.size).toBe(7);
  expect(result.type).toBe(
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  );
  const [url, options] = fetcher.mock.calls[0];
  expect(url).toMatch(
    /\/research\/datasets\/dataset%20%2F%201\/questions\.xlsx$/,
  );
  expect(options.headers.get("Authorization")).toBe(
    "Bearer synthetic-test-token",
  );
  expect(url).not.toContain("synthetic-test-token");
});

it("uploads the original XLSX bytes and optimistic revision without fake CSV conversion", async () => {
  const fetcher = vi.fn().mockResolvedValue(new Response("{}"));
  vi.stubGlobal("fetch", fetcher);
  const file = new File(["PK-test"], "questions.xlsx", {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  await researchApi.importQuestions("dataset-1", file, 3);
  const [url, options] = fetcher.mock.calls[0];
  expect(url).toMatch(/\/research\/datasets\/dataset-1\/questions\/import$/);
  expect(options.headers.has("Content-Type")).toBe(false);
  expect(options.body.get("expected_revision")).toBe("3");
  expect(options.body.get("file")).toBe(file);
});
