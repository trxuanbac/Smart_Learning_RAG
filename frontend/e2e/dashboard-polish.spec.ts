import { expect, test, type Page } from "@playwright/test";

/** These isolated fixtures never call a real API or language provider. */
async function setupDashboard(page: Page, role = "STUDENT", empty = false) {
  const timestamp = "2026-10-24T08:00:00Z";
  const user = {
    id: "dashboard-viewer",
    full_name: "Nguyễn Bắc Xuân Học Tập Và Nghiên Cứu Tài Liệu Tiếng Việt",
    email: "dashboard-student@example.test",
    role,
    is_active: true,
    created_at: timestamp,
    updated_at: timestamp,
  };
  const subjects = empty
    ? []
    : [
        {
          id: "network",
          major_id: "it",
          code: "NET",
          name: "Máy chủ và hệ thống mạng",
          description: null,
          created_at: timestamp,
          updated_at: timestamp,
        },
        {
          id: "ai",
          major_id: "it",
          code: "AI",
          name: "Trí tuệ nhân tạo",
          description: null,
          created_at: timestamp,
          updated_at: timestamp,
        },
      ];
  const documents = empty
    ? []
    : [
        {
          id: "chapter-one",
          file_name:
            "Chương 1. Tổng quan về cài đặt, cấu hình máy chủ, mạng và triển khai ứng dụng.pdf",
          processing_status: "READY",
        },
        {
          id: "chapter-two",
          file_name: `Giáo_trình_mạng_${"doanvanbandai".repeat(9)}.pdf`,
          processing_status: "PROCESSING",
        },
        {
          id: "chapter-three",
          file_name: "Bài thực hành cấu hình và bảo mật máy chủ.pdf",
          processing_status: "FAILED",
        },
      ].map((document) => ({
        ...document,
        uploader_id: user.id,
        subject_id: "network",
        mime_type: "application/pdf",
        file_size: 65536,
        visibility: "SUBJECT",
        created_at: timestamp,
        updated_at: timestamp,
      }));
  const statusTotals: Record<string, number> = {
    READY: 34,
    PROCESSING: 8,
    UPLOADED: 4,
    FAILED: 2,
  };
  await page.addInitScript(() =>
    sessionStorage.setItem(
      "smart-learning-rag.access-token",
      "isolated-dashboard-fixture",
    ),
  );
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace("/api/v1", "");
    if (route.request().method() !== "GET")
      return route.fulfill({
        status: 503,
        json: { detail: "Mutations blocked by dashboard fixture" },
      });
    if (path === "/auth/me") return route.fulfill({ json: user });
    if (path === "/auth/usage")
      return route.fulfill({ json: { enabled: false } });
    if (path === "/auth/account")
      return route.fulfill({
        json: {
          has_password: false,
          google_linked: true,
          password_reset_enabled: false,
        },
      });
    if (path === "/auth/google/config" || path === "/auth/recovery/config")
      return route.fulfill({ json: { enabled: false } });
    if (path === "/subjects") return route.fulfill({ json: subjects });
    if (path === "/study-sets")
      return route.fulfill({
        json: empty
          ? []
          : [
              {
                id: "net-week",
                subject_id: "network",
                subject_name: "Máy chủ và hệ thống mạng",
                subject_code: "NET",
                title:
                  "Ôn tập chương 1 và chương 2: cấu hình máy chủ, dịch vụ mạng và bảo mật",
                description: null,
                published: true,
                item_count: 20,
                created_by: "lecturer",
                created_by_name: "Cô Lan",
                can_manage: false,
                created_at: timestamp,
                updated_at: timestamp,
                class_group_id: null,
                class_group_name: null,
                time_limit_minutes: 15,
                due_at: new Date(Date.now() + 86_400_000).toISOString(),
                my_attempt_count: 0,
                my_best_percent: null,
              },
            ],
      });
    if (path === "/study-attempts/progress")
      return route.fulfill({
        json: {
          attempt_count: empty ? 0 : 1,
          average_percent: empty ? null : 80,
          best_percent: empty ? null : 80,
          recent: empty
            ? []
            : [
                {
                  id: "round",
                  study_set_id: null,
                  conversation_id: "earlier-question",
                  subject_id: "network",
                  mode: "quiz",
                  title: "Trắc nghiệm cấu hình mạng",
                  correct_count: 8,
                  total_count: 10,
                  review_count: 2,
                  created_at: timestamp,
                },
              ],
          review_items: [],
          review_queue: [],
          upcoming_count: 0,
          next_review_at: null,
          mastered_count: 0,
        },
      });
    if (path === "/notebook")
      return route.fulfill({ headers: { "X-Total-Count": "0" }, json: [] });
    if (path === "/majors")
      return route.fulfill({
        json: empty
          ? []
          : [
              {
                id: "it",
                name: "Công nghệ thông tin",
                code: "IT",
                description: null,
                created_at: timestamp,
                updated_at: timestamp,
              },
            ],
      });
    if (path === "/users")
      return route.fulfill({
        json: empty
          ? []
          : [user, { ...user, id: "another-viewer", full_name: "Giảng viên" }],
      });
    if (path === "/documents") {
      const status = url.searchParams.get("processing_status");
      const items = status
        ? documents.filter((document) => document.processing_status === status)
        : documents;
      return route.fulfill({
        headers: {
          "X-Total-Count": String(
            empty ? 0 : status ? statusTotals[status] : 48,
          ),
        },
        json: items,
      });
    }
    if (path === "/conversations")
      return route.fulfill({
        headers: { "X-Total-Count": String(empty ? 0 : 23) },
        json: empty
          ? []
          : [
              {
                id: "earlier-question",
                user_id: user.id,
                title: "Ôn tập cấu hình mạng",
                scope: "SUBJECT",
                subject_id: "network",
                document_id: null,
                created_at: timestamp,
                updated_at: timestamp,
              },
            ],
      });
    return route.fulfill({
      status: 503,
      json: { detail: "Blocked by isolated dashboard fixture" },
    });
  });
}

async function expectNoOverflow(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  const content = page.locator(".dashboard-page");
  expect(
    await content.evaluate(
      (element) => element.scrollWidth <= element.clientWidth,
    ),
  ).toBe(true);
}

for (const width of [1440, 390]) {
  test(`learning home lists today's work, results and opens new-question source selection at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 1000 });
    await setupDashboard(page);
    await page.goto("/student");
    const dashboard = page.locator(".dashboard-page");
    await expect(dashboard.getByRole("heading", { level: 1 })).toHaveText(
      "hôm nay có 1 việc cần làm.",
    );
    // Hôm nay: the set due tomorrow, with a link straight to the round.
    const today = dashboard.getByRole("region", {
      name: "Hôm nay",
      exact: true,
    });
    await expect(today.getByRole("link", { name: /Làm bài/ })).toHaveAttribute(
      "href",
      "/student/study?set=net-week",
    );
    await expect(
      dashboard
        .getByRole("list", { name: "Kết quả gần đây" })
        .getByText("80%", { exact: true }),
    ).toBeVisible();
    // Học tiếp: the latest conversation opens where it left off.
    await expect(
      dashboard.getByRole("link", { name: /Ôn tập cấu hình mạng/ }),
    ).toHaveAttribute("href", "/student/conversations/earlier-question");
    await expect(
      dashboard
        .getByRole("region", { name: "Môn học" })
        .getByRole("link", { name: /Trí tuệ nhân tạo/ }),
    ).toHaveAttribute("href", "/student/documents?subject_id=ai");
    await expectNoOverflow(page);
    await page.screenshot({
      path: `test-results/dashboard-learning-${width}.png`,
      fullPage: true,
    });
    await dashboard
      .getByRole("link", { name: "Hỏi giáo trình", exact: true })
      .click();
    await expect(page).toHaveURL(/\/student\/ask$/);
    await expect(
      page.getByRole("heading", { name: "Hội thoại mới", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("combobox", { name: "Phạm vi hỏi đáp", exact: true }),
    ).toBeVisible();
  });

  test(`empty learning home explains what will appear at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 1000 });
    await setupDashboard(page, "STUDENT", true);
    await page.goto("/student");
    await expect(
      page.getByText("Bạn đã làm hết bộ được giao và không có câu đến hạn ôn."),
    ).toBeVisible();
    const sets = page.getByRole("region", { name: "Bộ ôn tập được giao" });
    await expect(sets.getByText(/^Chưa có bộ ôn tập\./)).toBeVisible();
    await expect(
      sets.getByRole("link", { name: "Đặt câu hỏi" }),
    ).toHaveAttribute("href", "/student/ask");
    await expect(page.getByText(/Chưa có lượt luyện nào/)).toBeVisible();
    await expectNoOverflow(page);
    await page.screenshot({
      path: `test-results/dashboard-empty-${width}.png`,
      fullPage: true,
    });
  });

  test(`admin home keeps status totals and offers real research and operations at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 1000 });
    await setupDashboard(page, "ADMIN");
    await page.goto("/admin");
    const dashboard = page.locator(".dashboard-page");
    await expect(
      dashboard.getByRole("link", { name: /^Tài liệu/ }),
    ).toContainText("48");
    const statuses = dashboard.getByRole("region", {
      name: "Tình trạng xử lý tài liệu",
    });
    await expect(statuses.getByRole("definition")).toHaveText([
      "34",
      "8",
      "4",
      "2",
    ]);
    await expect(
      dashboard.getByRole("link", { name: /Nghiên cứu RAG/ }),
    ).toHaveAttribute("href", "/admin/research");
    await expect(
      dashboard.getByRole("link", { name: /Theo dõi vận hành/ }),
    ).toHaveAttribute("href", "/admin/operations");
    await expectNoOverflow(page);
    await page.screenshot({
      path: `test-results/dashboard-admin-${width}.png`,
      fullPage: true,
    });
  });
}

test("lecturer home starts the role-scoped question form", async ({ page }) => {
  await setupDashboard(page, "LECTURER");
  await page.goto("/lecturer");
  await expect(
    page.getByRole("heading", { name: "Cần chú ý", exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Hỏi mới", exact: true }).click();
  await expect(page).toHaveURL(/\/lecturer\/ask$/);
  await expect(
    page.getByRole("heading", { name: "Hội thoại mới", exact: true }),
  ).toBeVisible();
});
