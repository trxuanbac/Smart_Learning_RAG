/** Synthetic multipart fixtures: no uploaded corpus, Word reading service or LLM calls. */
import { expect, test, type Page } from "@playwright/test";

async function fixture(
  page: Page,
  holdFirst = false,
  ambiguousFirst = false,
  reuseFirst = false,
) {
  const posts: string[] = [];
  const documents: Record<string, unknown>[] = [];
  if (reuseFirst)
    documents.push({
      id: "existing-word",
      uploader_id: "student",
      subject_id: null,
      file_name: files[2].name,
      mime_type:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      file_size: 1200,
      visibility: "PRIVATE",
      processing_status: "UPLOADED",
      processing_stage: "QUEUED",
      processing_attempts: 0,
      processing_error: null,
      created_at: "",
      updated_at: "",
    });
  let release: (() => void) | undefined;
  let failWord = true;
  await page.addInitScript(() =>
    sessionStorage.setItem(
      "smart-learning-rag.access-token",
      "batch-upload-fixture",
    ),
  );
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace("/api/v1", "");
    const headers = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "authorization,content-type",
      "access-control-allow-methods": "GET,POST,OPTIONS",
      "access-control-expose-headers": "X-Total-Count",
      "x-total-count": String(documents.length),
    };
    if (request.method() === "OPTIONS")
      return route.fulfill({ status: 204, headers });
    if (path === "/study-sets" && request.method() === "GET")
      return route.fulfill({ headers, json: [] });
    if (path === "/auth/me")
      return route.fulfill({
        headers,
        json: {
          id: "student",
          role: "STUDENT",
          full_name: "Sinh viên kiểm thử",
          email: "fixture@example.test",
          is_active: true,
          created_at: "",
          updated_at: "",
        },
      });
    if (path === "/subjects") return route.fulfill({ headers, json: [] });
    if (path === "/documents" && request.method() === "POST") {
      const body = request.postDataBuffer()!.toString();
      const name = body.match(/filename="([^"]+)"/)?.[1];
      expect(name).toBeTruthy();
      expect(body).toContain("PRIVATE");
      posts.push(name!);
      if (reuseFirst && name === files[2].name)
        return route.fulfill({
          status: 200,
          headers,
          json: { ...documents[0], reused: true },
        });
      if (holdFirst && posts.length === 1)
        await new Promise<void>((resolve) => {
          release = resolve;
        });
      if (name === "Network-notes.doc" && failWord) {
        failWord = false;
        return route.fulfill({
          status: 400,
          headers,
          json: {
            detail:
              "Không thể đọc tài liệu Word. Hãy kiểm tra tệp DOC hoặc DOCX.",
          },
        });
      }
      const document = {
        id: `document-${posts.length}`,
        uploader_id: "student",
        subject_id: null,
        file_name: name!,
        mime_type: name!.endsWith(".docx")
          ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          : name!.endsWith(".doc")
            ? "application/msword"
            : "application/pdf",
        file_size: 1200,
        visibility: "PRIVATE",
        processing_status: "UPLOADED",
        processing_stage: "QUEUED",
        processing_attempts: 0,
        processing_error: null,
        created_at: "",
        updated_at: "",
      };
      documents.push(document);
      if (ambiguousFirst && posts.length === 1)
        return route.fulfill({
          status: 500,
          headers,
          json: { detail: "Fixture response failed after saving" },
        });
      return route.fulfill({ status: 201, headers, json: document });
    }
    if (path === "/documents" && request.method() === "GET")
      return route.fulfill({ headers, json: documents });
    if (path.startsWith("/documents/") && request.method() === "GET") {
      const document = documents.find(
        (value) => value.id === path.split("/")[2],
      );
      return route.fulfill({
        headers,
        json: {
          ...document,
          processing_status: "READY",
          processing_stage: "READY",
        },
      });
    }
    throw new Error(
      `Unexpected batch fixture request: ${request.method()} ${path}`,
    );
  });
  await page.goto("/student/documents");
  await page
    .getByRole("button", { name: "Tải tài liệu lên", exact: true })
    .click();
  return { posts, documents, release: () => release?.() };
}

for (const width of [1440, 390]) {
  test(`duplicate original reuses its existing library row and explains the outcome at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 1000 });
    const api = await fixture(page, false, false, true);
    await page
      .getByLabel("Tệp PDF hoặc Word", { exact: false })
      .setInputFiles([files[2], files[0]]);
    await page.getByRole("button", { name: "Lưu 2 tài liệu" }).click();
    const queue = page.getByRole("list", { name: "Các tệp đã chọn" });
    await expect(queue).toContainText("Đã có trong thư viện");
    await expect(queue).toContainText(files[2].name);
    await expect(queue.getByText(/Tên đã lưu:/)).toHaveCount(0);
    await expect(page.locator(".upload-queue-summary")).toHaveText(
      "Đã lưu 1 mới · 1 đã có / 2 tệp",
    );
    await expect(page.locator(".document-library-table tbody tr")).toHaveCount(
      2,
    );
    expect(api.posts).toHaveLength(2);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      path: `test-results/duplicate-upload-${width}.png`,
      fullPage: true,
    });
  });
}
test("a batch containing only an existing original does not announce a new save", async ({
  page,
}) => {
  await fixture(page, false, false, true);
  await page
    .getByLabel("Tệp PDF hoặc Word", { exact: false })
    .setInputFiles([files[2]]);
  await page.getByRole("button", { name: "Lưu tài liệu", exact: true }).click();
  await expect(
    page.getByText(
      "Tài liệu này đã có trong thư viện với cùng phạm vi chia sẻ. Hệ thống giữ nguyên bản đã lưu.",
    ),
  ).toBeVisible();
  await expect(page.locator(".upload-queue-summary")).toHaveText(
    "Đã lưu 0 mới · 1 đã có / 1 tệp",
  );
  await expect(page.locator(".document-library-table tbody tr")).toHaveCount(1);
});
const files = [
  {
    name: "Lecture-01.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.7 fixture only"),
  },
  {
    name: "Network-notes.doc",
    mimeType: "application/msword",
    buffer: Buffer.from("word fixture only"),
  },
  {
    name: "Database-systems-English-long-name-for-mobile-layout.docx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    buffer: Buffer.from("docx fixture only"),
  },
];

for (const width of [1440, 390]) {
  test(`batch PDF and Word upload preserves partial results and retries only rejected file at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 1000 });
    const api = await fixture(page);
    const picker = page.getByLabel("Tệp PDF hoặc Word", { exact: false });
    await picker.setInputFiles(files.slice(0, 2));
    await picker.setInputFiles([files[2]]);
    const queue = page.getByRole("list", { name: "Các tệp đã chọn" });
    await expect(queue.getByRole("listitem")).toHaveCount(3);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      path: `test-results/batch-upload-selected-${width}.png`,
      fullPage: true,
    });
    await page.getByRole("button", { name: "Lưu 3 tài liệu" }).click();
    await expect(
      page.getByRole("button", { name: "Thử lại 1 tệp" }),
    ).toBeEnabled();
    expect(api.posts).toEqual(files.map((file) => file.name));
    await expect(queue).toContainText("Chưa tải được");
    await expect(queue).toContainText(
      "Database-systems-English-long-name-for-mobile-layout.docx",
    );
    await expect(page.getByLabel("Phạm vi chia sẻ")).toBeDisabled();
    await expect(page.locator(".document-library-table tbody tr")).toHaveCount(
      2,
    );
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      path: `test-results/batch-upload-partial-${width}.png`,
      fullPage: true,
    });
    await page.getByRole("button", { name: "Thử lại 1 tệp" }).click();
    await expect(queue).toContainText("Network-notes.doc");
    await expect(
      page.getByRole("button", { name: "Thử lại 1 tệp" }),
    ).toHaveCount(0);
    await expect(page.locator(".document-library-table tbody tr")).toHaveCount(
      3,
    );
    expect(api.posts).toEqual([
      ...files.map((file) => file.name),
      "Network-notes.doc",
    ]);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.getByRole("button", { name: "Xong" }).click();
    await expect(
      page.getByRole("form", { name: "Tải tài liệu lên" }),
    ).toHaveCount(0);
    await expect(page.locator(".document-library-table tbody tr")).toHaveCount(
      3,
    );
  });
}

test("the pending queue locks the page toggle and waits before starting the next request", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const api = await fixture(page, true);
  await page
    .getByLabel("Tệp PDF hoặc Word", { exact: false })
    .setInputFiles([files[0], files[2]]);
  await page.getByRole("button", { name: "Lưu 2 tài liệu" }).click();
  await expect.poll(() => api.posts.length).toBe(1);
  await expect(
    page.getByRole("button", { name: "Tải tài liệu lên", exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Hủy", exact: true }),
  ).toBeDisabled();
  await expect(page.getByLabel("Phạm vi chia sẻ")).toBeDisabled();
  await expect(
    page.getByLabel("Tệp PDF hoặc Word", { exact: false }),
  ).toBeDisabled();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: "test-results/batch-upload-pending-390.png",
    fullPage: true,
  });
  api.release();
  await expect(page.getByRole("button", { name: "Xong" })).toBeEnabled();
  expect(api.posts).toEqual([files[0].name, files[2].name]);
});

test("a missing confirmation never reuploads a possibly saved file when retrying another file", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 1000 });
  const api = await fixture(page, false, true);
  await page
    .getByLabel("Tệp PDF hoặc Word", { exact: false })
    .setInputFiles(files.slice(0, 2));
  await page.getByRole("button", { name: "Lưu 2 tài liệu" }).click();
  const queue = page.getByRole("list", { name: "Các tệp đã chọn" });
  await expect(queue.getByText("Chưa xác nhận", { exact: true })).toBeVisible();
  await expect(queue).toContainText("Làm mới và kiểm tra danh sách tài liệu");
  expect(api.posts).toEqual([files[0].name]);
  await page.getByRole("button", { name: "Lưu tài liệu", exact: true }).click();
  await page.getByRole("button", { name: "Thử lại 1 tệp" }).click();
  await expect(
    page.getByRole("button", { name: "Xong", exact: true }),
  ).toBeEnabled();
  expect(api.posts).toEqual([files[0].name, files[1].name, files[1].name]);
  await page
    .getByRole("button", { name: "Làm mới tài liệu", exact: true })
    .click();
  await expect(page.locator(".document-library-table tbody tr")).toHaveCount(2);
  expect(api.posts.filter((name) => name === files[0].name)).toHaveLength(1);
  await expect(
    page.getByRole("button", { name: /Thử lại|Lưu tài liệu/ }),
  ).toHaveCount(0);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: "test-results/batch-upload-unknown-390.png",
    fullPage: true,
  });
});
