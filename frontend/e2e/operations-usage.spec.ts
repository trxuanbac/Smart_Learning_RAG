/** UI-only measured-value fixtures; no provider, email or research run. */
import { expect, test } from "@playwright/test";

for (const width of [1440, 390]) {
  test(`admin operations and own usage stay readable at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 950 });
    await page.addInitScript(() =>
      sessionStorage.setItem(
        "smart-learning-rag.access-token",
        "operations-fixture",
      ),
    );
    await page.route("**/api/v1/**", async (route) => {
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
      if (path.endsWith("/auth/account"))
        return route.fulfill({
          json: {
            has_password: true,
            google_linked: false,
            password_reset_enabled: false,
          },
        });
      if (path.endsWith("/auth/usage"))
        return route.fulfill({
          json: {
            enabled: true,
            window_date: "2026-10-24",
            resets_at: "2026-10-25T00:00:00Z",
            chats: { used: 12, limit: 100, remaining: 88 },
            summaries: { used: 2, limit: 10, remaining: 8 },
            documents: { used: 3, limit: 50, remaining: 47 },
            storage_bytes: {
              used: 1048576,
              limit: 209715200,
              remaining: 208666624,
            },
            counting_policy: "ACCEPTED_ATTEMPTS_INCLUDING_FAILURES",
          },
        });
      if (path.endsWith("/operations/metrics"))
        return route.fulfill({
          json: {
            started_at: "2026-10-24T00:00:00Z",
            uptime_seconds: 120,
            active_requests: 1,
            completed_requests: 42,
            aborted_requests: 1,
            sample_limit_per_route: 512,
            routes: [
              {
                method: "POST",
                route: "/api/v1/conversations/{conversation_id}/messages",
                requests: 12,
                aborted: 1,
                statuses: { "201": 11, "429": 1 },
                latency_sample_count: 11,
                p50_latency_ms: 200,
                p95_latency_ms: 500,
              },
              {
                method: "GET",
                route: "/health",
                requests: 30,
                aborted: 0,
                statuses: { "200": 30 },
                latency_sample_count: 30,
                p50_latency_ms: 2,
                p95_latency_ms: 5,
              },
            ],
          },
        });
      return route.fulfill({
        status: 503,
        json: { detail: "Isolated fixture does not implement this route" },
      });
    });
    await page.goto("/admin/operations");
    await expect(
      page.getByRole("heading", { name: "Vận hành hệ thống" }),
    ).toBeVisible();
    await expect(
      page.getByText("/api/v1/conversations/{conversation_id}/messages", {
        exact: true,
      }),
    ).toBeVisible();
    await expect(page.getByText(/512 mẫu/)).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: `test-results/operations-${width}.png`,
      fullPage: true,
    });
    await page
      .getByRole("button", { name: "Mở menu tài khoản", exact: true })
      .click();
    await page
      .getByRole("dialog", { name: "Menu tài khoản", exact: true })
      .getByRole("link", { name: "Tài khoản", exact: true })
      .click();
    const settings = page.getByRole("dialog", { name: "Cài đặt", exact: true });
    await expect(
      settings.getByRole("heading", { name: "Cài đặt", exact: true }),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/admin\/operations$/);
    await expect(
      settings.getByText("12 / 100 lượt", { exact: true }),
    ).toBeHidden();
    await settings
      .getByRole("tab", { name: "Mức sử dụng", exact: true })
      .click();
    await expect(
      settings.getByText("12 / 100 lượt", { exact: true }),
    ).toBeVisible();
    await expect(
      settings.getByText("2 / 10 lượt", { exact: true }),
    ).toBeVisible();
    await expect(
      settings.getByText("3 / 50 tài liệu", { exact: true }),
    ).toBeVisible();
    await expect(
      settings.getByRole("button", { name: "Làm mới", exact: true }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    const details = settings.getByText("Cách tính lượt và dung lượng", {
      exact: true,
    });
    // On small screens the settings body scrolls; the explanation must be reachable.
    await details.scrollIntoViewIfNeeded();
    await expect(details).toBeInViewport();
    await page.screenshot({
      path: `test-results/account-settings-usage-${width}.png`,
      fullPage: true,
    });
    // Chromium exposes a native <summary> as generic, not as an ARIA button.
    await details.click();
    await expect(settings.getByText(/thất bại hoặc bị dừng/)).toBeVisible();
    // The policy sentence only: in UTC the reset time also reads "00:00 UTC".
    await expect(
      settings.getByText(/đặt lại mỗi ngày lúc 00:00 UTC/),
    ).toBeVisible();
  });
}
