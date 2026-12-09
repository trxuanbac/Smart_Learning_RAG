/** Controlled HTTP fixtures verify browser behavior; not research data. */
import { test, expect } from "@playwright/test";
test("student PDF upload uses PRIVATE and reports FAILED truthfully", async ({
  page,
}) => {
  let uploaded = false;
  const user = {
    id: "s1",
    full_name: "Sinh viên kiểm thử",
    email: "s@example.com",
    role: "STUDENT",
    is_active: true,
  };
  await page.addInitScript(() =>
    sessionStorage.setItem(
      "smart-learning-rag.access-token",
      "browser-test-token",
    ),
  );
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const headers = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "authorization,content-type",
      "access-control-allow-methods": "GET,POST,OPTIONS",
      "access-control-expose-headers": "X-Total-Count",
      "x-total-count": "0",
    };
    if (route.request().method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers });
      return;
    }
    if (path.endsWith("/auth/me")) {
      await route.fulfill({ json: user, headers });
      return;
    }
    if (path.endsWith("/documents") && route.request().method() === "POST") {
      const body = route.request().postDataBuffer()!.toString();
      expect(body).toContain("PRIVATE");
      expect(body).toContain("fixture.pdf");
      uploaded = true;
      await route.fulfill({
        status: 201,
        headers,
        json: {
          id: "d1",
          uploader_id: "s1",
          subject_id: null,
          file_name: "fixture.pdf",
          file_size: 30,
          mime_type: "application/pdf",
          visibility: "PRIVATE",
          processing_status: "FAILED",
          created_at: "",
          updated_at: "",
        },
      });
      return;
    }
    await route.fulfill({ json: [], headers });
  });
  await page.goto("/student/documents");
  await page
    .getByRole("button", { name: "Tải tài liệu lên", exact: true })
    .click();
  await expect(page.getByRole("option", { name: "Công khai" })).toHaveCount(0);
  await page.getByLabel("Tệp PDF", { exact: false }).setInputFiles({
    name: "fixture.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.7 fixture only"),
  });
  await page.getByRole("button", { name: "Lưu tài liệu" }).click();
  await expect(page.getByRole("alert")).toContainText("xử lý thất bại");
  expect(uploaded).toBe(true);
});
