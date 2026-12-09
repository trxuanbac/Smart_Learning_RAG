/** Browser fixtures exercise human review controls; they do not approve real labels. */
import { expect, test, type Page } from "@playwright/test";

const dataset = {
  id: "review-dataset",
  name: "Bộ nhãn cần đối chiếu",
  revision: 1,
  document_ids: ["doc"],
  created_at: "",
  updated_at: "",
  questions: [
    {
      question_id: "Q1",
      question: "Khóa chính là gì?",
      reference_answer: "Thuộc tính định danh duy nhất một bản ghi.",
      expected_document_id: "doc",
      expected_document_name: "Cơ sở dữ liệu.pdf",
      expected_page_number: 2,
      question_type: "DEFINITION",
      notes: "ASSISTANT_DERIVED_NOT_APPROVED",
    },
  ],
  validation: {
    valid: true,
    valid_rows: 1,
    invalid_rows: 0,
    question_type_counts: { DEFINITION: 1 },
    errors: [],
  },
};

async function mockReview(page: Page) {
  await page.addInitScript(() =>
    sessionStorage.setItem(
      "smart-learning-rag.access-token",
      "review-browser-fixture-token",
    ),
  );
  let review = {
    dataset_id: dataset.id,
    dataset_revision: 1,
    dataset_sha256: "a".repeat(64),
    source_fingerprint: "b".repeat(64),
    revision: 0,
    status: "UNREVIEWED",
    total_questions: 1,
    reviewed_questions: 0,
    accepted_questions: 0,
    validation_valid: true,
    validation_errors: [],
    sources: [
      {
        document_id: "doc",
        document_name: "Cơ sở dữ liệu.pdf",
        page_count: 10,
        sha256: "c".repeat(64),
      },
    ],
    questions: [
      {
        question_id: "Q1",
        decision: null as string | null,
        verified_against_sources: false,
        notes: "",
        reviewer_id: null as string | null,
        reviewer_name: null as string | null,
        reviewed_at: null as string | null,
      },
    ],
  };
  const commands: Record<string, unknown>[] = [];
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname.replace("/api/v1", "");
    const headers = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "authorization,content-type",
      "X-Total-Count": "0",
    };
    if (route.request().method() === "OPTIONS")
      return route.fulfill({ status: 204, headers });
    if (path === "/auth/me")
      return route.fulfill({
        headers,
        json: {
          id: "reviewer",
          full_name: "Người duyệt kiểm thử",
          role: "ADMIN",
        },
      });
    if (path === "/research/documents")
      return route.fulfill({
        headers,
        json: [
          {
            id: "doc",
            file_name: "Cơ sở dữ liệu.pdf",
            subject_id: null,
            subject_name: null,
            visibility: "PUBLIC",
            uploader_id: "reviewer",
            page_count: 10,
            file_size: 1000,
          },
        ],
      });
    if (path === "/research/configs")
      return route.fulfill({ headers, json: [] });
    if (path === "/research/datasets")
      return route.fulfill({ headers, json: [dataset] });
    if (path === `/research/datasets/${dataset.id}`)
      return route.fulfill({ headers, json: dataset });
    if (path === `/research/datasets/${dataset.id}/review`) {
      if (route.request().method() === "PUT") {
        const input = route.request().postDataJSON() as Record<string, unknown>;
        commands.push(input);
        review = {
          ...review,
          revision: review.revision + 1,
          status: "APPROVED",
          reviewed_questions: 1,
          accepted_questions: 1,
          questions: [
            {
              question_id: "Q1",
              decision: "ACCEPTED",
              verified_against_sources: true,
              notes: String(input.notes ?? ""),
              reviewer_id: "reviewer",
              reviewer_name: "Người duyệt kiểm thử",
              reviewed_at: "2026-10-24T06:00:00+00:00",
            },
          ],
        };
      }
      return route.fulfill({ headers, json: review });
    }
    if (route.request().method() !== "GET")
      throw new Error(`Unexpected real action ${path}`);
    return route.fulfill({ headers, json: [] });
  });
  return commands;
}

for (const width of [1440, 390]) {
  test(`explicit source attestation persists with provenance at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 1000 });
    const commands = await mockReview(page);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`/admin/research?dataset=${dataset.id}`);
    const panel = page.getByRole("region", {
      name: "Duyệt nhãn và nguồn tham chiếu",
    });
    await expect(
      panel.getByText("Chưa được người dùng duyệt", { exact: true }),
    ).toBeVisible();
    await expect(
      panel.getByRole("button", { name: "Xác nhận câu hỏi" }),
    ).toBeDisabled();
    await panel
      .getByLabel("Ghi chú đối chiếu")
      .fill("Đã đối chiếu đáp án với trang 2 của PDF.");
    await panel.getByRole("checkbox").check();
    await panel.getByRole("button", { name: "Xác nhận câu hỏi" }).click();
    await expect(
      panel.getByText("Đã được người dùng duyệt", { exact: true }),
    ).toBeVisible();
    expect(commands).toHaveLength(1);
    expect(commands[0]).toMatchObject({
      expected_dataset_revision: 1,
      expected_review_revision: 0,
      dataset_sha256: "a".repeat(64),
      source_fingerprint: "b".repeat(64),
      question_id: "Q1",
      verified_against_sources: true,
    });
    expect(commands[0]).not.toHaveProperty("reviewer_id");
    expect(commands[0]).not.toHaveProperty("reviewed_at");
    await page.reload();
    await expect(
      panel.getByText("Đã được người dùng duyệt", { exact: true }),
    ).toBeVisible();
    await expect(panel.getByText(/Người duyệt kiểm thử/)).toBeVisible();
    await expect(panel.getByRole("checkbox")).not.toBeChecked();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    expect(errors).toEqual([]);
    await panel.screenshot({
      path: `test-results/research-review-${width}.png`,
    });
  });
}
