/** Local browser fixtures: no corpus mutations or external model requests. */
import { expect, test, type Page } from "@playwright/test";
import type { Conversation, Document } from "../src/types/domain";
import { chooseOption } from "./choose";

const longFileName =
  "Chương 02 — Cấu hình hệ thống mạng, máy chủ và triển khai ứng dụng trong doanh nghiệp — bài giảng có tên dài để kiểm tra hiển thị.pdf";
const longConversationTitle =
  "So sánh các phương án cấu hình máy chủ và giải thích cách kiểm chứng câu trả lời từ nhiều trang tài liệu học tập";
const timestamp = "2026-10-24T08:00:00Z";
const baseDocument: Document = {
  id: "ready-document",
  uploader_id: "library-student",
  subject_id: null,
  file_name: longFileName,
  mime_type: "application/pdf",
  file_size: 2_450_000,
  visibility: "PRIVATE",
  processing_status: "READY",
  created_at: timestamp,
  updated_at: timestamp,
};
const documents: Document[] = [
  baseDocument,
  {
    ...baseDocument,
    id: "processing-document",
    uploader_id: "library-lecturer",
    subject_id: "network-subject",
    file_name: "Bài thực hành triển khai mạng.pdf",
    visibility: "SUBJECT",
    processing_status: "PROCESSING",
    processing_stage: "OCR",
    processing_attempts: 1,
  },
  {
    ...baseDocument,
    id: "failed-document",
    file_name: "Bản quét cần kiểm tra.pdf",
    processing_status: "FAILED",
    processing_error: "Không đọc được PDF. Vui lòng kiểm tra tệp gốc.",
    processing_attempts: 1,
  },
];
const conversations: Conversation[] = [
  {
    id: "network-conversation",
    title: longConversationTitle,
    user_id: "library-student",
    scope: "SUBJECT",
    subject_id: "network-subject",
    document_id: null,
    created_at: timestamp,
    updated_at: timestamp,
  },
  {
    id: "private-conversation",
    title: "Các khái niệm cần ôn tập trước kỳ thi",
    user_id: "library-student",
    scope: "PRIVATE_DOCUMENT",
    subject_id: null,
    document_id: "ready-document",
    created_at: timestamp,
    updated_at: timestamp,
  },
];

async function fixtureApi(page: Page) {
  await page.addInitScript(() =>
    sessionStorage.setItem(
      "smart-learning-rag.access-token",
      "library-layout-fixture",
    ),
  );
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const headers = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "authorization,content-type",
      "access-control-expose-headers": "X-Total-Count",
    };
    if (request.method() === "OPTIONS")
      return route.fulfill({ status: 204, headers });
    expect(request.method()).toBe("GET");
    if (url.pathname.endsWith("/auth/me"))
      return route.fulfill({
        headers,
        json: {
          id: "library-student",
          full_name: "Sinh viên kiểm thử",
          email: "library@example.test",
          role: "STUDENT",
          is_active: true,
          created_at: timestamp,
          updated_at: timestamp,
        },
      });
    if (url.pathname.endsWith("/subjects"))
      return route.fulfill({
        headers,
        json: [
          {
            id: "network-subject",
            code: "NET101",
            name: "Máy chủ và hệ thống mạng",
            major_id: "it-major",
            description: null,
            created_at: timestamp,
            updated_at: timestamp,
          },
        ],
      });
    if (url.pathname.endsWith("/documents")) {
      const query = url.searchParams.get("q")?.toLocaleLowerCase("vi");
      const status = url.searchParams.get("processing_status");
      const rows = documents.filter(
        (document) =>
          (!query ||
            document.file_name.toLocaleLowerCase("vi").includes(query)) &&
          (!status || document.processing_status === status),
      );
      return route.fulfill({
        headers: { ...headers, "x-total-count": String(rows.length) },
        json: rows,
      });
    }
    const document = documents.find((document) =>
      url.pathname.endsWith(`/documents/${document.id}`),
    );
    if (document) return route.fulfill({ headers, json: document });
    if (url.pathname.endsWith("/conversations")) {
      const query = url.searchParams.get("q")?.toLocaleLowerCase("vi");
      const scope = url.searchParams.get("scope");
      const rows = conversations.filter(
        (conversation) =>
          (!query ||
            conversation.title.toLocaleLowerCase("vi").includes(query)) &&
          (!scope || conversation.scope === scope),
      );
      return route.fulfill({
        headers: { ...headers, "x-total-count": String(rows.length) },
        json: rows,
      });
    }
    return route.fulfill({ headers, json: [] });
  });
}

async function expectNoPageOverflow(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
}

for (const width of [1440, 390]) {
  test(`document library keeps identity, processing and filters usable at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await fixtureApi(page);
    await page.goto("/student/documents");
    await expect(page.getByTestId("library-result-count")).toHaveText(
      "3 tài liệu",
    );
    await expect(page.getByText(longFileName, { exact: true })).toBeVisible();
    await expect(page.getByText("Nhận dạng chữ OCR")).toBeVisible();
    await expect(
      page.getByRole("button", {
        name: "Thử xử lý lại Bản quét cần kiểm tra.pdf",
      }),
    ).toBeVisible();
    const rows = page.locator(".document-library-table tbody tr");
    await expect(
      rows.nth(0).getByRole("button", { name: "Hỏi đáp" }),
    ).toBeEnabled();
    await expect(
      rows.nth(1).getByRole("button", { name: "Hỏi đáp" }),
    ).toBeDisabled();
    await expectNoPageOverflow(page);
    await page.screenshot({
      path: `test-results/library-documents-${width}.png`,
      fullPage: true,
    });
    await chooseOption(page.getByLabel("Lọc trạng thái"), "PROCESSING");
    await expect(page.getByTestId("library-result-count")).toHaveText(
      "1 tài liệu phù hợp",
    );
    await page.getByLabel("Tìm tài liệu").fill("không tồn tại");
    await expect(
      page.getByRole("heading", { name: "Không có tài liệu phù hợp" }),
    ).toBeVisible();
    await expect(page.getByTestId("library-result-count")).toHaveText(
      "0 tài liệu phù hợp",
    );
    await expectNoPageOverflow(page);
    await page.getByRole("button", { name: "Xóa bộ lọc" }).click();
    await expect(page.getByTestId("library-result-count")).toHaveText(
      "3 tài liệu",
    );
    await expect(page.getByLabel("Lọc trạng thái")).toHaveAttribute(
      "data-value",
      "",
    );
    await expect(page.getByLabel("Tìm tài liệu")).toHaveValue("");
  });

  test(`conversation library preserves source scopes and recovers filtered empty state at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await fixtureApi(page);
    await page.goto("/student/conversations");
    await expect(page.getByTestId("library-result-count")).toHaveText(
      "2 hội thoại",
    );
    await expect(
      page.getByRole("link", { name: new RegExp(longConversationTitle) }),
    ).toHaveAttribute("href", "/student/conversations/network-conversation");
    await expect(
      page.getByRole("button", {
        name: `Thao tác hội thoại ${longConversationTitle}`,
      }),
    ).toBeVisible();
    await expectNoPageOverflow(page);
    await page.screenshot({
      path: `test-results/library-conversations-${width}.png`,
      fullPage: true,
    });
    await chooseOption(page.getByLabel("Lọc phạm vi hội thoại"), "SUBJECT");
    await expect(page.getByTestId("library-result-count")).toHaveText(
      "1 hội thoại phù hợp",
    );
    await page.getByLabel("Tìm hội thoại").fill("không tồn tại");
    await expect(
      page.getByRole("heading", { name: "Không có hội thoại phù hợp" }),
    ).toBeVisible();
    await expectNoPageOverflow(page);
    await page.getByRole("button", { name: "Xóa bộ lọc" }).click();
    await expect(page.getByTestId("library-result-count")).toHaveText(
      "2 hội thoại",
    );
    await expect(page.getByLabel("Lọc phạm vi hội thoại")).toHaveAttribute(
      "data-value",
      "",
    );
  });
}
