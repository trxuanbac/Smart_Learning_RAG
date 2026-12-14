/** Browser-only fixtures: no real account logout, backend mutation or LLM call. */
import { expect, test, type Page } from "@playwright/test";
import type { UserRole } from "../src/types/domain";

const fixtureToken = "logout-ui-fixture";
const draft = "Bản tìm kiếm đang nhập";

type LogoutFixtureWindow = Window & {
  __logoutGoogleCalls: number;
  __logoutGoogleFails: boolean;
};

async function fixtureWorkspace(
  page: Page,
  role: UserRole,
  googleFailure = false,
) {
  await page.addInitScript(
    ({ token, fail }) => {
      sessionStorage.setItem("smart-learning-rag.access-token", token);
      const fixtureWindow = window as LogoutFixtureWindow;
      fixtureWindow.__logoutGoogleCalls = 0;
      fixtureWindow.__logoutGoogleFails = fail;
      Object.assign(window, {
        google: {
          accounts: {
            id: {
              disableAutoSelect: () => {
                fixtureWindow.__logoutGoogleCalls += 1;
                if (fixtureWindow.__logoutGoogleFails)
                  throw new Error("Fixture private upstream detail");
              },
            },
          },
        },
      });
    },
    { token: fixtureToken, fail: googleFailure },
  );
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204 });
    if (path.endsWith("/auth/logout")) {
      expect(request.method()).toBe("POST");
      expect(request.headers()["authorization"]).toBe(`Bearer ${fixtureToken}`);
      return route.fulfill({ status: 204 });
    }
    expect(request.method()).toBe("GET");
    if (path.endsWith("/auth/me"))
      return route.fulfill({
        json: {
          id: "logout-fixture",
          full_name: "Người dùng kiểm thử",
          email: "fixture@example.com",
          role,
          is_active: true,
          created_at: "2026-10-25T00:00:00Z",
          updated_at: "2026-10-25T00:00:00Z",
        },
      });
    if (path.endsWith("/auth/google/config"))
      return route.fulfill({
        json: { enabled: false, client_id: null, nonce: null },
      });
    if (path.endsWith("/auth/recovery/config"))
      return route.fulfill({ json: { enabled: false } });
    return route.fulfill({ headers: { "X-Total-Count": "0" }, json: [] });
  });
}

async function expectPreservedSession(page: Page, workspace: string) {
  expect(
    await page.evaluate(() =>
      sessionStorage.getItem("smart-learning-rag.access-token"),
    ),
  ).toBe(fixtureToken);
  await expect(page).toHaveURL(
    (url) =>
      url.pathname === workspace &&
      (!workspace.startsWith("/admin/") ||
        (url.searchParams.get("tab") === "shared" &&
          url.searchParams.get("q") === draft)),
  );
  await expect(page.getByLabel("Tìm tài liệu", { exact: true })).toHaveValue(
    draft,
  );
}

const scenarios = [
  ...(["STUDENT", "LECTURER", "ADMIN"] as const).flatMap((role) =>
    [1440, 390].map((width) => ({ role, width, compact: false })),
  ),
  ...[1440, 390].map((width) => ({
    role: "STUDENT" as const,
    width,
    compact: true,
  })),
];

for (const { role, width, compact } of scenarios) {
  test(`${role} opens help and confirms centered logout at ${width}px (${compact ? "compact" : "expanded"})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await fixtureWorkspace(page, role);
    const workspace = `/${role.toLowerCase()}/documents`;
    await page.goto(workspace);
    await page.getByLabel("Tìm tài liệu", { exact: true }).fill(draft);
    if (role === "ADMIN") {
      await expect(page).toHaveURL(
        (url) =>
          url.pathname === workspace &&
          url.searchParams.get("tab") === "shared" &&
          url.searchParams.get("q") === draft,
      );
    }
    // Phones and tablets open compact, desktop expanded: reach the wanted size.
    const toggle = page.getByRole("button", {
      name: compact ? "Thu gọn thanh bên" : "Mở rộng thanh bên",
      exact: true,
    });
    if (await toggle.isVisible()) await toggle.click();
    await expect(
      page.getByRole("button", {
        name: compact ? "Mở rộng thanh bên" : "Thu gọn thanh bên",
        exact: true,
      }),
    ).toBeVisible();

    const trigger = page.getByRole("button", {
      name: "Mở menu tài khoản",
      exact: true,
    });
    const menu = page.getByRole("dialog", {
      name: "Menu tài khoản",
      exact: true,
    });
    await expect(menu).toHaveCount(0);
    await expect(
      page
        .getByRole("navigation", { name: "Điều hướng chính" })
        .getByRole("link", { name: "Tài khoản", exact: true }),
    ).toHaveCount(0);
    await expect(
      page.locator(".profile").getByRole("button", { name: "Đăng xuất" }),
    ).toHaveCount(0);

    // Only an explicit profile activation reveals the account actions.
    await trigger.focus();
    await page.keyboard.press("Enter");
    await expect(menu).toBeVisible();
    await expect(
      menu.getByRole("link", { name: "Tài khoản", exact: true }),
    ).toHaveAttribute("href", `/${role.toLowerCase()}/account`);
    await expect(
      menu.getByRole("button", { name: "Trợ giúp", exact: true }),
    ).toBeVisible();
    await expect(
      menu.getByRole("button", { name: "Đăng xuất", exact: true }),
    ).toBeVisible();
    const triggerBox = await trigger.boundingBox();
    const menuBox = await menu.boundingBox();
    expect(triggerBox).not.toBeNull();
    expect(menuBox).not.toBeNull();
    expect(menuBox!.width).toBeLessThanOrEqual(340);
    expect(menuBox!.x).toBeGreaterThanOrEqual(8);
    expect(menuBox!.x + menuBox!.width).toBeLessThanOrEqual(width - 8);
    expect(menuBox!.y).toBeGreaterThanOrEqual(8);
    expect(menuBox!.y + menuBox!.height).toBeLessThanOrEqual(892);
    if (width > 760 || compact)
      expect(menuBox!.y + menuBox!.height).toBeLessThanOrEqual(triggerBox!.y);
    await trigger.click();
    await expect(menu).toHaveCount(0);
    await trigger.click();
    await expect(menu).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await trigger.click();
    await expect(menu).toBeVisible();
    await page.locator(".workspace-topbar").click({ position: { x: 8, y: 8 } });
    await expect(menu).toHaveCount(0);

    await trigger.click();
    await menu.getByRole("button", { name: "Trợ giúp", exact: true }).click();
    const help = page.getByRole("dialog", { name: "Trợ giúp", exact: true });
    await expect(help).toBeVisible();
    await expect(
      help.getByRole("heading", { name: "Hướng dẫn sử dụng", exact: true }),
    ).toBeVisible();
    await expect(
      help.getByRole("link", { name: "Mở thư viện tài liệu", exact: true }),
    ).toHaveAttribute("href", workspace);
    // Closing help returns focus to the account trigger; the menu is reopened by the user.
    await help
      .getByRole("button", { name: "Đóng trợ giúp", exact: true })
      .click();
    await expect(help).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await trigger.click();
    await expect(menu).toBeVisible();
    await menu.getByRole("button", { name: "Đăng xuất", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Đăng xuất tài khoản?" });
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute("aria-modal", "true");
    await expect(menu).toHaveCount(0);
    await expect(page.locator(".dialog-overlay")).toBeVisible();
    await expect(
      dialog.getByText("Bạn sẽ cần đăng nhập lại để tiếp tục.", {
        exact: true,
      }),
    ).toBeVisible();
    const cancel = dialog.getByRole("button", { name: "Hủy", exact: true });
    const confirm = dialog.getByRole("button", {
      name: "Đăng xuất",
      exact: true,
    });
    await expect(cancel).toBeFocused();
    await expect(cancel).toHaveClass(/button-outline/);
    await expect(confirm).toHaveClass(/button-danger/);
    // Wait for the open animation to finish before measuring the centring.
    await expect
      .poll(async () => {
        const box = await dialog.boundingBox();
        return box ? Math.abs(box.y + box.height / 2 - 450) : Infinity;
      })
      .toBeLessThan(2);
    const panelBox = await dialog.boundingBox();
    expect(panelBox).not.toBeNull();
    expect(panelBox!.width).toBeLessThanOrEqual(460);
    expect(panelBox!.x).toBeGreaterThanOrEqual(16);
    expect(panelBox!.x + panelBox!.width).toBeLessThanOrEqual(width - 16);
    expect(
      Math.abs(panelBox!.x + panelBox!.width / 2 - width / 2),
    ).toBeLessThan(2);
    expect(Math.abs(panelBox!.y + panelBox!.height / 2 - 450)).toBeLessThan(2);
    await expectPreservedSession(page, workspace);
    expect(
      await page.evaluate(
        () => (window as LogoutFixtureWindow).__logoutGoogleCalls,
      ),
    ).toBe(0);
    // Tab stays inside the confirmation, with the safe action selected first.
    await page.keyboard.press("Tab");
    await expect(confirm).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(cancel).toBeFocused();
    await page.screenshot({
      path: `test-results/logout-confirmation-${role}-${width}-${compact ? "compact" : "expanded"}.png`,
      fullPage: true,
    });

    await cancel.click();
    await expect(dialog).toHaveCount(0);
    await expect(menu).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await expectPreservedSession(page, workspace);
    await trigger.click();
    await menu.getByRole("button", { name: "Đăng xuất", exact: true }).click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await expectPreservedSession(page, workspace);
    await trigger.click();
    await menu.getByRole("button", { name: "Đăng xuất", exact: true }).click();
    await expect(dialog).toBeVisible();
    await page.locator(".dialog-overlay").click({ position: { x: 8, y: 8 } });
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await expectPreservedSession(page, workspace);

    await trigger.click();
    await menu.getByRole("button", { name: "Đăng xuất", exact: true }).click();
    await confirm.click();
    await expect(page).toHaveURL(/\/login$/);
    expect(
      await page.evaluate(() =>
        sessionStorage.getItem("smart-learning-rag.access-token"),
      ),
    ).toBeNull();
    expect(
      await page.evaluate(
        () => (window as LogoutFixtureWindow).__logoutGoogleCalls,
      ),
    ).toBe(1);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  });
}

test("failed logout keeps the modal and draft available for a safe retry", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fixtureWorkspace(page, "STUDENT", true);
  const workspace = "/student/documents";
  await page.goto(workspace);
  await page.getByLabel("Tìm tài liệu", { exact: true }).fill(draft);
  await page.getByRole("button", { name: "Mở menu tài khoản" }).click();
  await page.getByRole("button", { name: "Đăng xuất", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Đăng xuất tài khoản?" });
  await dialog.getByRole("button", { name: "Đăng xuất", exact: true }).click();
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByText("Không đăng xuất được. Vui lòng thử lại.", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.getByText("Fixture private upstream detail")).toHaveCount(
    0,
  );
  await expectPreservedSession(page, workspace);
  await page.evaluate(() => {
    (window as LogoutFixtureWindow).__logoutGoogleFails = false;
  });
  await dialog.getByRole("button", { name: "Đăng xuất", exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  expect(
    await page.evaluate(() =>
      sessionStorage.getItem("smart-learning-rag.access-token"),
    ),
  ).toBeNull();
  expect(
    await page.evaluate(
      () => (window as LogoutFixtureWindow).__logoutGoogleCalls,
    ),
  ).toBe(2);
});
