/** Document lifecycle fixtures never submit app data or call a model. */
import { expect, test, type Page } from "@playwright/test";
import type { Document } from "../src/types/domain";
import { chooseOption } from "./choose";

function fixtureDocument(overrides: Partial<Document> = {}): Document {
  return {
    id: "processing-fixture",
    uploader_id: "s1",
    subject_id: null,
    file_name: "fixture.pdf",
    mime_type: "application/pdf",
    file_size: 30,
    visibility: "PRIVATE",
    processing_status: "UPLOADED",
    processing_stage: "QUEUED",
    processing_attempts: 0,
    processing_error: null,
    created_at: "",
    updated_at: "",
    ...overrides,
  };
}

async function fixtureApi(
  page: Page,
  options: { initial?: Document; retryStatus?: number } = {},
) {
  const state = {
    document: options.initial,
    metadataStatus: 200,
    metadataCalls: 0,
    retryCalls: 0,
  };
  await page.addInitScript(() =>
    sessionStorage.setItem(
      "smart-learning-rag.access-token",
      "document-processing-fixture",
    ),
  );
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const headers = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "authorization,content-type",
      "access-control-allow-methods": "GET,POST,OPTIONS",
      "access-control-expose-headers": "X-Total-Count",
    };
    if (request.method() === "OPTIONS")
      return route.fulfill({ status: 204, headers });
    if (path.endsWith("/auth/me"))
      return route.fulfill({
        headers,
        json: {
          id: "s1",
          role: "STUDENT",
          full_name: "Sinh viên kiểm thử",
          email: "fixture@example.test",
          is_active: true,
        },
      });
    if (path.endsWith("/documents") && request.method() === "POST") {
      expect(request.postDataBuffer()!.toString()).toContain("PRIVATE");
      state.document = fixtureDocument();
      return route.fulfill({ status: 201, headers, json: state.document });
    }
    if (path.endsWith("/retry") && request.method() === "POST") {
      state.retryCalls++;
      if (options.retryStatus)
        return route.fulfill({
          status: options.retryStatus,
          headers,
          json: { detail: "fixture retry failure" },
        });
      state.document = fixtureDocument({ processing_attempts: 1 });
      return route.fulfill({ headers, json: state.document });
    }
    if (path.endsWith("/documents/processing-fixture")) {
      state.metadataCalls++;
      return route.fulfill({
        status: state.metadataStatus,
        headers,
        json:
          state.metadataStatus === 200
            ? state.document
            : { detail: "fixture offline" },
      });
    }
    if (path.endsWith("/documents")) {
      const filter = url.searchParams.get("processing_status");
      const rows =
        state.document &&
        (!filter || filter === state.document.processing_status)
          ? [state.document]
          : [];
      return route.fulfill({
        headers: { ...headers, "x-total-count": String(rows.length) },
        json: rows,
      });
    }
    if (request.method() !== "GET")
      throw new Error(
        `Unexpected fixture mutation: ${request.method()} ${path}`,
      );
    return route.fulfill({ headers, json: [] });
  });
  return state;
}

test("queued upload shows actual OCR progress and becomes available to ask on mobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const state = await fixtureApi(page);
  await page.goto("/student/documents");
  await page
    .getByRole("button", { name: "Tải tài liệu lên", exact: true })
    .click();
  await expect(page.getByText(/Mỗi tệp được lưu và xử lý riêng/)).toBeVisible();
  await page.getByLabel("Tệp PDF", { exact: false }).setInputFiles({
    name: "fixture.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.7 fixture only"),
  });
  await page.getByRole("button", { name: "Lưu tài liệu" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Đã lưu tài liệu" }),
  ).toContainText("Máy chủ tiếp tục xử lý");
  await expect(page.getByText("Đang chờ xử lý")).toBeVisible();
  await expect(page.getByRole("button", { name: "Hỏi đáp" })).toBeDisabled();
  state.document = fixtureDocument({
    processing_status: "PROCESSING",
    processing_stage: "OCR",
    processing_attempts: 1,
  });
  await expect(page.getByText("Nhận dạng chữ OCR")).toBeVisible({
    timeout: 6_000,
  });
  await page.screenshot({
    path: "test-results/documents-processing-mobile.png",
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  state.document = fixtureDocument({
    processing_status: "READY",
    processing_stage: "READY",
    processing_attempts: 1,
  });
  await expect(page.getByRole("button", { name: "Hỏi đáp" })).toBeEnabled({
    timeout: 6_000,
  });
  const calls = state.metadataCalls;
  await page.waitForTimeout(2_300);
  expect(state.metadataCalls).toBe(calls);
});

test("a failed PDF displays safe guidance and can be queued again", async ({
  page,
}) => {
  const state = await fixtureApi(page, {
    initial: fixtureDocument({
      processing_status: "FAILED",
      processing_stage: "FAILED",
      processing_error: "Không đọc được PDF. Vui lòng kiểm tra tệp gốc.",
      processing_attempts: 1,
    }),
  });
  await page.goto("/student/documents");
  await expect(
    page.getByText("Không đọc được PDF. Vui lòng kiểm tra tệp gốc."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Thử xử lý lại fixture.pdf" }).click();
  await expect(page.getByText("Đang chờ xử lý")).toBeVisible();
  await expect(
    page.getByText("Không đọc được PDF. Vui lòng kiểm tra tệp gốc."),
  ).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Hỏi đáp" })).toBeDisabled();
  expect(state.retryCalls).toBe(1);
});

test("metadata failures preserve a filtered row until it reaches READY", async ({
  page,
}) => {
  const state = await fixtureApi(page, {
    initial: fixtureDocument({
      processing_status: "PROCESSING",
      processing_stage: "EMBEDDING",
      processing_attempts: 1,
    }),
  });
  await page.goto("/student/documents");
  await chooseOption(page.getByLabel("Lọc trạng thái"), "PROCESSING");
  state.metadataStatus = 503;
  await expect(page.getByText(/Chưa cập nhật được tiến độ/)).toBeVisible({
    timeout: 6_000,
  });
  await expect(page.getByText("fixture.pdf", { exact: true })).toBeVisible();
  state.metadataStatus = 200;
  state.document = fixtureDocument({
    processing_status: "READY",
    processing_stage: "READY",
    processing_attempts: 1,
  });
  await chooseOption(page.getByLabel("Lọc trạng thái"), "READY");
  await expect(page.getByRole("button", { name: "Hỏi đáp" })).toBeEnabled();
  await expect(page.getByLabel("Lọc trạng thái")).toHaveAttribute(
    "data-value",
    "READY",
  );
});
