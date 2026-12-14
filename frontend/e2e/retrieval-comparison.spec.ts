/** UI fixtures only: all APIs intercepted; no model calls or research writes. */
import { expect, test } from "@playwright/test";
import { tmpdir } from "node:os";

const strategy = {
  hit_at_1: 0,
  hit_at_3: 1,
  hit_at_5: 1,
  mrr: 0.5,
  average_latency_ms: 10,
  latency_p50_ms: 10,
  latency_p95_ms: 12,
  out_of_scope_candidate_false_positives: 1,
  out_of_scope_candidate_false_positive_rate: 1,
};
const report = {
  verification_status: "IMPORTED_UNVERIFIED",
  manifest: {
    created_at_utc: "2026-10-24T00:00:00Z",
    dataset_sha256: "a".repeat(64),
    configuration_sha256: "b".repeat(64),
    embedding_model: "fixture-only-not-research",
    configuration: {
      top_k: 5,
      chunk_size: 500,
      chunk_overlap: 100,
      score_threshold: null,
      lexical_max_chunks: 5000,
    },
    documents: {
      "fixture-doc": {
        document_name: "Tên tài liệu kiểm thử dài ".repeat(5) + ".pdf",
        sha256: "c".repeat(64),
        page_count: 2,
        chunk_count: 2,
      },
    },
  },
  summary: {
    total_questions: 2,
    scored_questions: 1,
    out_of_scope_questions: 1,
    latency_question_count: 2,
    strategies: {
      vector: strategy,
      hybrid: { ...strategy, hit_at_1: 1, mrr: 1 },
    },
    paired_differences: {
      hit_at_1: 1,
      hit_at_3: 0,
      hit_at_5: 0,
      mrr: 0.5,
      average_latency_ms: 0,
      reciprocal_rank_improved: 1,
      reciprocal_rank_worsened: 0,
      reciprocal_rank_tied: 0,
    },
  },
  paired_results: [
    {
      question_id: "fixture-only",
      question:
        "<script>not executed</script> " +
        "Câu hỏi rất dài dùng kiểm thử. ".repeat(5),
      question_type: "DEFINITION",
      vector_reciprocal_rank: 0.5,
      hybrid_reciprocal_rank: 1,
      hybrid_minus_vector_latency_ms: 0,
    },
  ],
};

for (const viewport of [
  { width: 1440, height: 1000 },
  { width: 390, height: 844 },
]) {
  test(`ADMIN imports unverified observations without horizontal overflow at ${viewport.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.addInitScript(() =>
      sessionStorage.setItem(
        "smart-learning-rag.access-token",
        "comparison-browser-fixture",
      ),
    );
    let imports = 0;
    await page.route("**/api/v1/**", async (route) => {
      const path = new URL(route.request().url()).pathname.replace(
        "/api/v1",
        "",
      );
      if (path === "/auth/me")
        return route.fulfill({
          json: {
            id: "fixture-user",
            full_name: "Người kiểm thử",
            role: "ADMIN",
          },
        });
      if (
        path === "/research/retrieval-comparisons/inspect" &&
        route.request().method() === "POST"
      ) {
        imports += 1;
        return route.fulfill({ json: report });
      }
      if (route.request().method() !== "GET")
        throw new Error(`Unexpected mutation ${path}`);
      return route.fulfill({ json: [] });
    });
    await page.goto("/admin/research");
    const panel = page.getByRole("region", {
      name: "So sánh vector và hybrid",
      exact: true,
    });
    await expect(panel.getByText("Chưa có báo cáo so sánh.")).toBeVisible();
    await expect(
      panel.getByRole("button", { name: "Kiểm tra báo cáo" }),
    ).toBeDisabled();
    await panel.getByLabel("Báo cáo so sánh JSON").setInputFiles({
      name: "retrieval_comparison_bundle.json",
      mimeType: "application/json",
      buffer: Buffer.from("fixture-only"),
    });
    await panel.getByRole("button", { name: "Kiểm tra báo cáo" }).click();
    await expect(
      panel.getByText(/Báo cáo nhập ngoài, chưa xác minh nguồn chạy/),
    ).toBeVisible();
    await expect(
      panel.getByRole("table", { name: "Chỉ số trên cùng bộ câu hỏi" }),
    ).toBeVisible();
    await panel
      .getByText("Dấu vân tay và điều kiện so sánh", { exact: true })
      .click();
    await expect(
      panel.getByText("a".repeat(64), { exact: true }),
    ).toBeVisible();
    await panel
      .getByText("Đối chiếu từng câu hỏi (2)", { exact: true })
      .click();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await panel.getByLabel("Kết quả truy xuất theo cặp câu hỏi").focus();
    await expect(
      panel.getByLabel("Kết quả truy xuất theo cặp câu hỏi"),
    ).toBeFocused();
    expect(imports).toBe(1);
    await page.screenshot({
      path: `${tmpdir()}/smart-learning-rag-comparison-${viewport.width}.png`,
      fullPage: true,
    });
    await panel
      .getByRole("button", { name: "Xóa báo cáo khỏi màn hình" })
      .click();
    await expect(panel.getByRole("table")).toHaveCount(0);
  });
}
