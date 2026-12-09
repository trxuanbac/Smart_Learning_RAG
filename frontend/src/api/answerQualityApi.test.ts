import { afterEach, expect, test, vi } from "vitest";
import { answerQualityApi, type QualityReviewInput } from "./answerQualityApi";
import { tokenStore } from "../utils/tokenStore";

afterEach(() => {
  tokenStore.clear();
  vi.unstubAllGlobals();
});
test("quality reads and reviews use the authenticated research boundary with exact null values and encoded identities", async () => {
  tokenStore.set("test-session-token");
  const fetch = vi.fn(
    async () =>
      new Response("{}", { headers: { "content-type": "application/json" } }),
  );
  vi.stubGlobal("fetch", fetch);
  await answerQualityApi.get("run/with space");
  const input: QualityReviewInput = {
    expected_revision: 4,
    assessment: {
      criteria: {
        correctness: 0,
        faithfulness: null,
        relevance: null,
        completeness: null,
        refusal: null,
      },
      behavior: null,
      claims_complete: false,
      claims: [],
    },
    decision: "DRAFT",
    verified_against_sources: false,
    notes: "",
  };
  await answerQualityApi.review("run/with space", "Q / tiếng Việt?", input);
  const calls = fetch.mock.calls as unknown as [string, RequestInit][];
  expect(calls[0][0]).toMatch(
    /\/api\/v1\/research\/runs\/run%2Fwith%20space\/quality$/,
  );
  expect(new Headers(calls[0][1].headers).get("Authorization")).toBe(
    "Bearer test-session-token",
  );
  expect(calls[1][0]).toMatch(
    /\/quality\/reviews\/Q%20%2F%20ti%E1%BA%BFng%20Vi%E1%BB%87t%3F$/,
  );
  expect(calls[1][1].method).toBe("PUT");
  expect(JSON.parse(String(calls[1][1].body))).toEqual(input);
  expect(calls[0][0]).not.toContain("test-session-token");
});

test("explicit judge calls and report exports retain their real HTTP contracts", async () => {
  const fetch = vi.fn(async (url: string) =>
    url.endsWith(".csv")
      ? new Response("question_id,correctness\nQ001,0", {
          headers: { "content-type": "text/csv" },
        })
      : new Response("{}", { headers: { "content-type": "application/json" } }),
  );
  vi.stubGlobal("fetch", fetch);
  await answerQualityApi.judge("run", "Q001", 8);
  const blob = await answerQualityApi.export("run", "csv");
  const calls = fetch.mock.calls as unknown as [string, RequestInit][];
  expect(calls[0][1].method).toBe("POST");
  expect(JSON.parse(String(calls[0][1].body))).toEqual({
    expected_revision: 8,
    allow_external_processing: true,
  });
  expect(calls[1][0]).toMatch(/\/quality\/export.csv$/);
  expect(blob.type).toBe("text/csv");
  expect(blob.size).toBe("question_id,correctness\nQ001,0".length);
});
