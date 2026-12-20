/** UI-only browser checks: every API request is intercepted; no user data is mutated. */
import { expect, test, type Page } from "@playwright/test";
import { textPdf } from "./pdfFixture";
import { chooseOption } from "./choose";
const dataset = {
  id: "ds",
  name: "Đánh giá cơ sở dữ liệu với bộ tài liệu có tên rất dài",
  document_ids: ["d1"],
  revision: 3,
  created_at: "",
  updated_at: "",
  questions: [
    {
      question_id: "Q001",
      question: "Khóa chính và khóa ngoại liên hệ như thế nào?",
      reference_answer:
        "Khóa chính định danh duy nhất bản ghi, khóa ngoại tham chiếu bản ghi của bảng khác.",
      expected_document_id: "d1",
      expected_document_name: `${"Tên tài liệu dài ".repeat(12)}.pdf`,
      expected_page_number: "5",
      question_type: "COMPARISON",
      notes: "Nhãn đã kiểm chứng trên PDF.",
    },
  ],
  validation: {
    valid: true,
    valid_rows: 1,
    invalid_rows: 0,
    question_type_counts: { COMPARISON: 1 },
    errors: [],
  },
};
const run = {
  id: "r1",
  dataset_id: "ds",
  dataset_revision: 3,
  kind: "RETRIEVAL",
  status: "COMPLETED",
  experiment_ids: ["c3", "c5"],
  experiment_id: null,
  source_run_id: null,
  created_at: "",
  started_at: null,
  finished_at: null,
  error: null,
  stage: null,
};
async function mockApi(page: Page, role: "ADMIN" | "STUDENT" | "LECTURER") {
  await page.addInitScript(() =>
    sessionStorage.setItem(
      "smart-learning-rag.access-token",
      "browser-test-token",
    ),
  );
  await page.route("**/api/v1/**", async (route) => {
    const headers = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "authorization,content-type",
    };
    const path = new URL(route.request().url()).pathname.replace("/api/v1", "");
    if (route.request().method() === "OPTIONS")
      return route.fulfill({ status: 204, headers });
    if (route.request().method() !== "GET")
      throw new Error(
        `Unexpected mutation: ${route.request().method()} ${path}`,
      );
    if (path === "/auth/me")
      return route.fulfill({
        headers,
        json: { id: "u1", full_name: "Người kiểm thử", role },
      });
    if (path === "/research/documents")
      return route.fulfill({
        headers,
        json: [
          {
            id: "d1",
            file_name: dataset.questions[0].expected_document_name,
            subject_id: "s1",
            subject_name: "Cơ sở dữ liệu",
            visibility: "PUBLIC",
            uploader_id: "u1",
            page_count: 80,
            file_size: 12000,
          },
        ],
      });
    if (path === "/research/configs")
      return route.fulfill({
        headers,
        json: [
          { experiment_id: "c3", chunk_size: 500, chunk_overlap: 50, top_k: 3 },
          {
            experiment_id: "c5",
            chunk_size: 1000,
            chunk_overlap: 100,
            top_k: 5,
          },
        ],
      });
    if (path === "/research/datasets")
      return route.fulfill({ headers, json: [dataset] });
    if (path === "/research/datasets/ds")
      return route.fulfill({ headers, json: dataset });
    if (path === "/research/runs")
      return route.fulfill({ headers, json: [run] });
    if (path === "/research/runs/r1")
      return route.fulfill({ headers, json: run });
    if (path === "/research/runs/r1/results")
      return route.fulfill({
        headers,
        json: {
          run,
          retrieval: [
            {
              experiment_id: "c3",
              chunk_size: 500,
              chunk_overlap: 50,
              top_k: 3,
              total_questions: 1,
              scored_questions: 1,
              hit_at_1: 0,
              hit_at_3: 1,
              hit_at_5: null,
              mrr: 0.5,
              average_latency_ms: 18.3,
            },
          ],
          ranking: [],
          generation: [],
          out_of_scope_results: [],
          manual_scores: null,
          citation: null,
          out_of_scope: null,
          performance: null,
          artifacts: [],
          model_information: { embedding_model: "Mô hình kiểm thử giao diện" },
        },
      });
    return route.fulfill({ headers, json: [] });
  });
}
for (const viewport of [
  { width: 1440, height: 1000 },
  { width: 390, height: 844 },
]) {
  test(`research URL restores measured results and contains overflow at ${viewport.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await mockApi(page, "ADMIN");
    await page.goto("/admin/research?dataset=ds&run=r1");
    await expect(
      page.getByRole("heading", { name: "Nghiên cứu RAG", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "So sánh cấu hình truy xuất" }),
    ).toBeVisible({ timeout: 15000 });
    await expect(
      page.getByRole("link", { name: "Nghiên cứu RAG" }),
    ).toBeVisible();
    await expect(
      page.getByRole("cell", { name: "Chưa đo", exact: true }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    if (viewport.width === 390) {
      const table = page.getByRole("region", {
        name: "So sánh cấu hình truy xuất",
        exact: true,
      });
      expect(
        await table.evaluate(
          (element) => element.scrollWidth > element.clientWidth,
        ),
      ).toBe(true);
      await table.focus();
      await expect(table).toBeFocused();
      await page.keyboard.press("ArrowRight");
      await expect
        .poll(() => table.evaluate((element) => element.scrollLeft))
        .toBeGreaterThan(0);
    }
    await chooseOption(page.getByLabel("Loại đánh giá"), "GENERATION");
    await expect(
      page.getByRole("button", { name: "Bắt đầu đánh giá" }),
    ).toBeDisabled();
    await chooseOption(page.getByLabel("Lượt truy xuất nguồn"), "r1");
    await chooseOption(page.getByLabel("Cấu hình đã đo"), "c3");
    await expect(
      page.getByRole("button", { name: "Bắt đầu đánh giá" }),
    ).toBeEnabled();
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "So sánh cấu hình truy xuất" }),
    ).toBeVisible({ timeout: 15000 });
    expect(errors).toEqual([]);
    await page.screenshot({
      path: `test-results/research-${viewport.width}.png`,
      fullPage: true,
    });
  });
}
for (const role of ["STUDENT", "LECTURER"] as const) {
  test(`${role} cannot navigate to research or see its admin menu`, async ({
    page,
  }) => {
    await mockApi(page, role);
    await page.goto("/admin/research");
    await expect(page).toHaveURL(new RegExp(`/${role.toLowerCase()}$`));
    await expect(
      page.getByRole("link", { name: "Nghiên cứu RAG" }),
    ).toHaveCount(0);
  });
}
test("manual scoring keeps generated answers immutable and submits nullable rubric cells at 390px", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockApi(page, "ADMIN");
  const generated = {
    ...run,
    id: "g1",
    kind: "GENERATION",
    experiment_id: "c5",
    source_run_id: "r1",
  };
  const answer = {
    question_id: "Q001",
    question: dataset.questions[0].question,
    reference_answer: dataset.questions[0].reference_answer,
    question_type: "COMPARISON",
    system_answer: "Câu trả lời đã sinh từ nguồn lưu trong lượt thử nghiệm.",
    experiment_id: "c5",
    latency_ms: 150,
    retrieval_latency_ms: 30,
    llm_latency_ms: 120,
    sources: [
      {
        document_id: "d1",
        document_name: dataset.questions[0].expected_document_name,
        chunk_id: "chunk1",
        chunk_index: 0,
        rank: 1,
        page_number: 5,
        score: 0.82,
        text: "Đoạn trích dùng để kiểm chứng câu trả lời.",
      },
    ],
  };
  let savedInput: unknown = null;
  const result = {
    run: generated,
    retrieval: [],
    ranking: [],
    generation: [answer],
    out_of_scope_results: [],
    manual_scores: {
      revision: 0,
      rows: [
        {
          question_id: answer.question_id,
          question_type: answer.question_type,
          reference_answer: answer.reference_answer,
          system_answer: answer.system_answer,
          correctness_score: null as number | null,
          faithfulness_score: null,
          citation_score: null,
          notes: "",
        },
      ],
      summary: { total_questions: 1 },
    },
    citation: {
      total_questions: 1,
      document_citation_accuracy: 1,
      page_citation_accuracy: 1,
    },
    out_of_scope: null,
    performance: {
      latency_ms: { count: 1, average_ms: 150, p50_ms: 150, p95_ms: 150 },
    },
    artifacts: [],
    model_information: null,
  };
  await page.route("**/api/v1/research/runs/g1**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const headers = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "authorization,content-type",
      "access-control-allow-methods": "GET,PUT,OPTIONS",
    };
    if (route.request().method() === "OPTIONS")
      return route.fulfill({ status: 204, headers });
    if (path.endsWith("/documents/d1/file")) {
      expect(route.request().headers().authorization).toBe(
        "Bearer browser-test-token",
      );
      return route.fulfill({
        headers,
        contentType: "application/pdf",
        body: textPdf(
          Array.from(
            { length: 5 },
            (_, index) => `Research source original physical page ${index + 1}`,
          ),
        ),
      });
    }
    if (route.request().method() === "PUT") {
      savedInput = route.request().postDataJSON();
      result.manual_scores = {
        ...result.manual_scores,
        revision: 1,
        rows: [
          {
            ...result.manual_scores.rows[0],
            correctness_score: 0,
            notes: "Đã kiểm chứng.",
          },
        ],
      };
      return route.fulfill({ headers, json: result });
    }
    return route.fulfill({
      headers,
      json: path.endsWith("/results") ? result : generated,
    });
  });
  await page.goto("/admin/research?dataset=ds&run=g1");
  await expect(
    page.getByRole("heading", {
      name: "Nghiên cứu RAG",
      level: 1,
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Chấm điểm thủ công", exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel("Độ đúng", { exact: true })).toHaveAttribute(
    "data-value",
    "",
  );
  await expect(
    page.getByText(answer.system_answer, { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("textbox", { name: "Câu trả lời thực tế" }),
  ).toHaveCount(0);
  await chooseOption(page.getByLabel("Độ đúng", { exact: true }), "0");
  await page
    .getByLabel("Ghi chú chấm điểm", { exact: true })
    .fill("Đã kiểm chứng.");
  await page.getByRole("button", { name: "Lưu điểm", exact: true }).click();
  await expect(
    page.getByText("Độ đúng: 1/1 đã chấm", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Chấm điểm thủ công", exact: true }),
  ).toHaveCount(1);
  expect(savedInput).toEqual({
    correctness_score: 0,
    faithfulness_score: null,
    citation_score: null,
    notes: "Đã kiểm chứng.",
    expected_revision: 0,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/research-scoring-390.png",
    fullPage: true,
  });
  // Standalone research evidence uses the same reader as chat and admin.
  await page
    .getByRole("button", {
      name: `Xem nguồn ${dataset.questions[0].expected_document_name}`,
      exact: true,
    })
    .first()
    .click();
  const source = page.getByRole("dialog", {
    name: dataset.questions[0].expected_document_name,
    exact: true,
  });
  const header = source.locator(".document-viewer-header");
  await expect(
    header.getByRole("heading", {
      name: dataset.questions[0].expected_document_name,
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    source.getByLabel("Nội dung PDF trang 5", { exact: true }),
  ).toBeVisible();
  await expect(source.locator("iframe")).toHaveCount(0);
  await header
    .getByRole("button", { name: "Công cụ xem tài liệu", exact: true })
    .click();
  await expect(
    page.getByRole("spinbutton", { name: "Trang PDF", exact: true }),
  ).toHaveValue("5");
  await expect(
    page
      .locator(".document-viewer-tools-menu")
      .getByRole("button", { name: "Vừa trang PDF", exact: true }),
  ).toBeEnabled();
  await page.keyboard.press("Escape");
  await expect(
    header.getByRole("button", { name: "Công cụ xem tài liệu", exact: true }),
  ).toBeFocused();
  await header
    .getByRole("button", { name: "Đóng tài liệu", exact: true })
    .click();
  await expect(source).toHaveCount(0);
});
