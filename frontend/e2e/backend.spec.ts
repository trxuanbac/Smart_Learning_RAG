/** Real backend/PostgreSQL integration; only the harness LLM is mocked. */
import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chooseOption } from "./choose";
const enabled = process.env.RUN_REAL_BACKEND === "1";
const password = "Browser-only-test-password-123!";
const fixture = enabled
  ? readFileSync(
      fileURLToPath(
        new URL(
          "../../backend/data/browser-tests/fixture.pdf",
          import.meta.url,
        ),
      ),
    )
  : Buffer.alloc(0);
const apiBase =
  process.env.BROWSER_TEST_API_URL || "http://127.0.0.1:8123/api/v1";
async function logout(page: Page) {
  await page.getByRole("button", { name: "Mở menu tài khoản" }).click();
  const menu = page.getByRole("dialog", {
    name: "Menu tài khoản",
    exact: true,
  });
  await menu.getByRole("button", { name: "Đăng xuất", exact: true }).click();
  const dialog = page.getByRole("dialog", {
    name: "Đăng xuất tài khoản?",
    exact: true,
  });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Đăng xuất", exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
}
async function login(page: Page, email: string, role: string) {
  await page.goto("/login");
  if (await page.getByRole("button", { name: "Mở menu tài khoản" }).isVisible())
    await logout(page);
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Mật khẩu", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/${role}$`));
}
test.describe("real backend integration", () => {
  test.skip(!enabled, "Start tests.browser_server and set RUN_REAL_BACKEND=1");
  let pageErrors: string[];
  test.beforeEach(({ page }) => {
    pageErrors = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
  });
  test.afterEach(() => {
    expect(pageErrors, "No unhandled browser JavaScript errors").toEqual([]);
  });
  test("admin catalog and promotion → lecturer upload → student SUBJECT chat with persisted sources", async ({
    page,
  }) => {
    // Three roles, a real upload and two chat turns: slow when it runs last in the full suite.
    test.setTimeout(120000);
    const majorCode = `BW${Date.now()}`;
    const subjectName = "Môn học kiểm thử browser";
    await login(page, "admin@browser.example", "admin");
    await page.goto("/admin/majors");
    await page
      .getByRole("button", { name: "Thêm ngành học", exact: true })
      .click();
    await page.getByLabel("Mã ngành", { exact: true }).fill(majorCode);
    await page
      .getByLabel("Tên ngành", { exact: true })
      .fill("Ngành kiểm thử browser");
    await page
      .getByRole("button", { name: "Lưu ngành học", exact: true })
      .click();
    await expect(
      page
        .getByRole("list", { name: "Danh sách ngành học" })
        .getByRole("listitem")
        .filter({ hasText: majorCode })
        .filter({ hasText: "Ngành kiểm thử browser" }),
    ).toBeVisible();
    await page.goto("/admin/subjects");
    await page
      .getByRole("button", { name: "Thêm môn học", exact: true })
      .click();
    await chooseOption(
      page.getByRole("combobox", { name: "Ngành học", exact: true }).first(),
      `${majorCode} · Ngành kiểm thử browser`,
    );
    await page.getByLabel("Mã môn học", { exact: true }).fill("BSAI");
    await page.getByLabel("Tên môn học", { exact: true }).fill(subjectName);
    await page
      .getByRole("button", { name: "Lưu môn học", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: `BSAI · ${subjectName}`, exact: true }),
    ).toBeVisible();
    await page.goto("/admin/users");
    const candidate = page.getByLabel("Vai trò của Ứng viên kiểm thử");
    await chooseOption(candidate, "LECTURER");
    await page
      .getByRole("button", { name: "Đổi vai trò", exact: true })
      .click();
    await expect(candidate).toHaveAttribute("data-value", "LECTURER");
    await logout(page);
    await login(page, "candidate@browser.example", "lecturer");
    await page.goto("/lecturer/documents");
    await page
      .getByRole("button", { name: "Tải tài liệu lên", exact: true })
      .click();
    await chooseOption(page.getByLabel("Phạm vi chia sẻ"), "SUBJECT");
    await chooseOption(
      page.getByRole("combobox", { name: "Môn học", exact: true }),
      `BSAI · ${subjectName}`,
    );
    await page.getByLabel("Tệp PDF", { exact: false }).setInputFiles({
      name: "Giáo trình kiểm thử.pdf",
      mimeType: "application/pdf",
      buffer: fixture,
    });
    await page
      .getByRole("button", { name: "Lưu tài liệu", exact: true })
      .click();
    await expect(
      page.getByRole("row").filter({ hasText: "Giáo trình kiểm thử.pdf" }),
    ).toContainText("Sẵn sàng", { timeout: 30000 });
    await logout(page);
    await login(page, "student@browser.example", "student");
    await page.getByRole("link", { name: "Ngành học", exact: true }).click();
    await page
      .getByRole("list", { name: "Danh sách ngành học" })
      .getByRole("listitem")
      .filter({ hasText: majorCode })
      .getByRole("link", { name: "Xem môn học" })
      .click();
    await expect(page).toHaveURL(/\/student\/subjects\?major_id=/);
    await page
      .getByRole("list", { name: "Danh sách môn học" })
      .getByRole("listitem")
      .filter({ hasText: subjectName })
      .getByRole("button", { name: "Hỏi đáp", exact: true })
      .click();
    await page
      .getByLabel("Câu hỏi của bạn")
      .fill("Artificial intelligence and machine learning?");
    await page.getByRole("button", { name: "Gửi câu hỏi" }).click();
    await expect(page.getByRole("log")).toContainText(
      "Phản hồi fixture kiểm thử (LLM mock)",
    );
    await expect(
      page.getByRole("region", {
        name: /^(Nguồn được trích dẫn|Tài liệu được truy xuất)$/,
      }),
    ).toContainText("Giáo trình kiểm thử.pdf");
    await expect(
      page.getByRole("region", {
        name: /^(Nguồn được trích dẫn|Tài liệu được truy xuất)$/,
      }),
    ).toContainText("Trang 1");
    await page.getByText("Xem đoạn tham chiếu", { exact: true }).click();
    await expect(page.locator("details[open]")).toContainText(
      "Artificial intelligence",
    );
    await page
      .getByRole("button", {
        name: "Xem nguồn Giáo trình kiểm thử.pdf",
        exact: true,
      })
      .click();
    // The evidence workspace renders the cited PDF page with PDF.js.
    await expect(
      page.getByLabel("Nội dung PDF trang 1", { exact: true }),
    ).toBeVisible({ timeout: 15000 });
    await page
      .getByRole("button", { name: "Đóng khung đối chiếu", exact: true })
      .click();
    await page.reload();
    // Reloading re-fetches the conversation from the real backend; allow for a busy machine.
    await expect(page.getByRole("log")).toContainText(
      "Phản hồi fixture kiểm thử (LLM mock)",
      { timeout: 15000 },
    );
    await expect(
      page.getByRole("region", {
        name: /^(Nguồn được trích dẫn|Tài liệu được truy xuất)$/,
      }),
    ).toContainText("Giáo trình kiểm thử.pdf");
    await page.screenshot({
      path: "test-results/chat-real-backend.png",
      fullPage: true,
    });
    await page.getByLabel("Câu hỏi của bạn").fill("Mathematics science?");
    await page.getByRole("button", { name: "Gửi câu hỏi" }).click();
    await expect(page.getByRole("log")).toContainText(
      "Không tìm thấy đủ thông tin trong tài liệu để trả lời câu hỏi này.",
    );
    await page.goto("/admin/users");
    await expect(page).toHaveURL(/\/student$/);
  });
  test("PRIVATE_DOCUMENT chat works for the uploader and is inaccessible to another user", async ({
    page,
  }) => {
    test.setTimeout(90000);
    await login(page, "student@browser.example", "student");
    await page
      .getByRole("link", { name: "Tài liệu cá nhân", exact: true })
      .click();
    await expect(page).toHaveURL(/\/student\/personal-documents$/);
    await page
      .getByRole("button", { name: "Tải tài liệu lên", exact: true })
      .click();
    await page.getByLabel("Tệp PDF", { exact: false }).setInputFiles({
      name: "Tài liệu riêng tư kiểm thử.pdf",
      mimeType: "application/pdf",
      buffer: fixture,
    });
    await page
      .getByRole("button", { name: "Lưu tài liệu", exact: true })
      .click();
    const row = page
      .getByRole("row")
      .filter({ hasText: "Tài liệu riêng tư kiểm thử.pdf" });
    // Upload, text extraction and embedding run on the real test backend.
    await expect(row).toContainText("Sẵn sàng", { timeout: 30000 });
    await row.getByRole("button", { name: "Hỏi đáp", exact: true }).click();
    await page
      .getByLabel("Câu hỏi của bạn")
      .fill("Machine learning algorithms?");
    await page.getByRole("button", { name: "Gửi câu hỏi" }).click();
    await expect(page.getByRole("log")).toContainText(
      "Phản hồi fixture kiểm thử (LLM mock)",
    );
    const token = await page.evaluate(() =>
      sessionStorage.getItem("smart-learning-rag.access-token"),
    );
    const documents = await page.request.get(`${apiBase}/documents`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const data: { id: string; file_name: string }[] = await documents.json();
    const privateDocument = data.find(
      (item) => item.file_name === "Tài liệu riêng tư kiểm thử.pdf",
    )!;
    const pdfResponse = await page.request.get(
      `${apiBase}/documents/${privateDocument.id}/file`,
      {
        headers: { Authorization: `Bearer ${token}` },
      },
    );
    expect(pdfResponse.status()).toBe(200);
    expect(pdfResponse.headers()["cache-control"]).toBe("no-store");
    await logout(page);
    await login(page, "admin@browser.example", "admin");
    // Even ADMIN is forbidden from reading someone else's conversation.
    const adminToken = await page.evaluate(() =>
      sessionStorage.getItem("smart-learning-rag.access-token"),
    );
    const ownConversations = await page.request.get(
      `${apiBase}/conversations`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
    );
    expect(await ownConversations.json()).toEqual([]);
    await logout(page);
    await login(page, "lecturer@browser.example", "lecturer");
    const otherToken = await page.evaluate(() =>
      sessionStorage.getItem("smart-learning-rag.access-token"),
    );
    const denied = await page.request.get(
      `${apiBase}/documents/${privateDocument.id}`,
      { headers: { Authorization: `Bearer ${otherToken}` } },
    );
    expect(denied.status()).toBe(403);
    const deniedPdf = await page.request.get(
      `${apiBase}/documents/${privateDocument.id}/file`,
      {
        headers: { Authorization: `Bearer ${otherToken}` },
      },
    );
    expect(deniedPdf.status()).toBe(403);
    await page.goto("/lecturer/documents");
    await expect(
      page.getByText("Tài liệu riêng tư kiểm thử.pdf", { exact: true }),
    ).toHaveCount(0);
  });
});
