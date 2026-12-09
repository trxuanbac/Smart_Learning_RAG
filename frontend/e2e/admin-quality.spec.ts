/** Synthetic UI-only measurements; never calls a real provider or database. */
import { expect, test, type Page } from "@playwright/test";
import type { AdminQualitySnapshot } from "../src/api/adminQualityApi";

const snapshot: AdminQualitySnapshot = {
  window: {
    start: "2026-11-01T00:00:00Z",
    end: "2026-11-05T00:00:00Z",
    timezone: "UTC",
    end_exclusive: true,
  },
  system: { users: 4, documents: 2, scope: "ALL_TIME" },
  questions: 5,
  answers: {
    total: 5,
    rated: 2,
    helpful: 1,
    unhelpful: 1,
    answers_with_sources: 4,
    source_links: 6,
    cited_answers: 3,
    citation_sample_count: 4,
    helpful_rate: 0.5,
    feedback_reasons: { INCORRECT: 1 },
  },
  latency: { sample_count: 4, average_ms: 120, p95_ms: 210 },
  tokens: {
    input_tokens: 100,
    output_tokens: 50,
    input_sample_count: 4,
    output_sample_count: 4,
    estimated_cost_usd: null,
    cost_status: "NO_VERIFIED_PRICING",
  },
  quality: {
    faithfulness: null,
    correctness: null,
    sample_count: 0,
    status: "CHAT_ANSWERS_NOT_HUMAN_SCORED",
  },
  sources: { failed_documents: 1, scope: "DOCUMENTS_CREATED_IN_WINDOW" },
  monitoring: {
    request_count: 5,
    success_count: 4,
    failure_count: 1,
    error_rate: 0.2,
    errors: { TIMEOUT: 1 },
    latency: { sample_count: 5, average_ms: 110, p95_ms: 220 },
    providers: [
      {
        provider: "gemini",
        model: "synthetic-isolated-fixture-model",
        request_count: 5,
        failure_count: 1,
        latency: { sample_count: 5, average_ms: 110, p95_ms: 220 },
      },
    ],
    retention: { record_limit: 2000, retained_records: 1, dropped_records: 0 },
    counting_policy: "Observed adapter calls",
  },
  daily: [
    {
      date: "2026-11-02",
      answers: 3,
      rated: 1,
      unhelpful: 0,
      provider_requests: 3,
      provider_failures: 0,
    },
    {
      date: "2026-11-03",
      answers: 2,
      rated: 1,
      unhelpful: 1,
      provider_requests: 2,
      provider_failures: 1,
    },
  ],
  policies: [],
};

async function setup(page: Page) {
  await page.addInitScript(() =>
    sessionStorage.setItem(
      "smart-learning-rag.access-token",
      "quality-ui-fixture",
    ),
  );
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/auth/me"))
      return route.fulfill({
        json: {
          id: "fixture-admin",
          full_name: "Quản trị kiểm thử",
          email: "fixture@example.test",
          role: "ADMIN",
          is_active: true,
          created_at: "",
          updated_at: "",
        },
      });
    if (path.endsWith("/admin/quality"))
      return route.fulfill({ json: snapshot });
    return route.fulfill({
      status: 503,
      json: { detail: "Isolated UI fixture only" },
    });
  });
}

for (const width of [1440, 820, 390]) {
  test(`quality dashboard synthetic measurements stay readable at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 1000 });
    await setup(page);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto("/admin/quality");
    await expect(
      page.getByRole("heading", { name: "Chất lượng AI", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("synthetic-isolated-fixture-model"),
    ).toBeVisible();
    await expect(
      page.getByText(/Không hiển thị nội dung hội thoại/),
    ).toBeVisible();
    await expect(
      page.getByRole("img", {
        name: /2026-11-02: 3 câu trả lời, 3 lượt AI, 0 lỗi/,
      }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.getByLabel("Từ ngày (UTC)").fill("2026-11-01");
    await page.getByLabel("Đến hết ngày (UTC)").fill("2026-11-04");
    const filtered = page.waitForRequest(
      (request) =>
        new URL(request.url()).pathname.endsWith("/admin/quality") &&
        new URL(request.url()).searchParams.get("start") ===
          "2026-11-01T00:00:00.000Z",
    );
    await page.getByRole("button", { name: "Áp dụng", exact: true }).click();
    const request = await filtered;
    expect(new URL(request.url()).searchParams.get("end")).toBe(
      "2026-11-05T00:00:00.000Z",
    );
    await expect(
      page.getByText("synthetic-isolated-fixture-model"),
    ).toBeVisible();
    await page.screenshot({
      path: `../docs/verification/master-upgrade-2026-11-04/phase5/synthetic-admin-quality-${width}.png`,
      fullPage: true,
    });
    expect(errors).toEqual([]);
  });
}
