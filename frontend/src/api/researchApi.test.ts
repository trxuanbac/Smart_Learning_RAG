import { afterEach, expect, it, vi } from "vitest";
import { researchApi } from "./researchApi";
import { tokenStore } from "../utils/tokenStore";
afterEach(() => vi.unstubAllGlobals());
it("uploads CSV with the optimistic dataset revision and original file as multipart data", async () => {
  const fetcher = vi.fn().mockResolvedValue(new Response("{}"));
  vi.stubGlobal("fetch", fetcher);
  const file = new File(
    ['question_id,question\nq1,"nhiều\ndòng"'],
    "questions.csv",
    { type: "text/csv" },
  );
  await researchApi.importQuestions("dataset1", file, 7);
  const [url, options] = fetcher.mock.calls[0];
  expect(url).toMatch(/\/research\/datasets\/dataset1\/questions\/import$/);
  expect(options.headers.has("Content-Type")).toBe(false);
  expect(options.body.get("expected_revision")).toBe("7");
  expect(options.body.get("file")).toBe(file);
});
it("preserves null versus zero scores and sends no generated/reference answer fields", async () => {
  const fetcher = vi.fn().mockResolvedValue(new Response("{}"));
  vi.stubGlobal("fetch", fetcher);
  await researchApi.saveScore("r1", "Câu / 1", {
    correctness_score: 0,
    faithfulness_score: null,
    citation_score: 2,
    notes: "Đã đọc",
    expected_revision: 9,
  });
  expect(fetcher.mock.calls[0][0]).toMatch(
    /\/research\/runs\/r1\/scores\/C%C3%A2u%20%2F%201$/,
  );
  expect(fetcher.mock.calls[0][1].method).toBe("PUT");
  expect(JSON.parse(fetcher.mock.calls[0][1].body)).toEqual({
    correctness_score: 0,
    faithfulness_score: null,
    citation_score: 2,
    notes: "Đã đọc",
    expected_revision: 9,
  });
});
it("downloads artifacts and frozen PDF evidence through authenticated blob endpoints", async () => {
  tokenStore.set("research-token");
  const fetcher = vi.fn().mockImplementation(() =>
    Promise.resolve(
      new Response("actual-binary", {
        headers: { "Content-Type": "application/pdf" },
      }),
    ),
  );
  vi.stubGlobal("fetch", fetcher);
  const artifact = await researchApi.artifact("r1", "retrieval.png");
  expect(artifact.size).toBe(13);
  expect(artifact.type).toBe("application/pdf");
  await researchApi.sourcePdf("r1", "d1");
  expect(fetcher.mock.calls[0][0]).toMatch(
    /\/research\/runs\/r1\/artifacts\/retrieval.png$/,
  );
  expect(fetcher.mock.calls[1][0]).toMatch(
    /\/research\/runs\/r1\/documents\/d1\/file$/,
  );
  expect(fetcher.mock.calls[1][1].headers.get("Authorization")).toBe(
    "Bearer research-token",
  );
  expect(fetcher.mock.calls[1][0]).not.toContain("research-token");
});
it.each([
  "Chưa cấu hình OPENAI_API_KEY. Retrieval vẫn chạy được; đánh giá câu trả lời cần API key.",
  "Chưa cấu hình GEMINI_API_KEY. Retrieval vẫn chạy được; đánh giá câu trả lời cần API key.",
])(
  "shows only allowlisted research recovery messages and hides arbitrary server details: %s",
  async (detail) => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ detail }), { status: 400 }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            detail: "Đường dẫn lỗi nội bộ /private/runtime/secret",
          }),
          { status: 400 },
        ),
      );
    vi.stubGlobal("fetch", fetcher);
    await expect(
      researchApi.startRun({
        dataset_id: "ds",
        kind: "GENERATION",
        source_run_id: "r1",
        experiment_id: "c1",
      }),
    ).rejects.toThrow(detail);
    await expect(researchApi.datasets()).rejects.not.toThrow(
      "/private/runtime/secret",
    );
  },
);
