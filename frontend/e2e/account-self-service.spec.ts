import { expect, test, type Page } from "@playwright/test";

const profile = {
  id: "account-fixture",
  full_name: "Nguyễn Học",
  email: "nguyen.hoc.tai.khoan.dai@example.com",
  role: "STUDENT",
  is_active: true,
  created_at: "2026-10-23T00:00:00Z",
  updated_at: "2026-10-23T00:00:00Z",
};
async function setup(
  page: Page,
  role = "STUDENT",
  localPassword = true,
  identity: Partial<typeof profile> = {},
) {
  let user = { ...profile, role, ...identity };
  await page.addInitScript(() =>
    sessionStorage.setItem(
      "smart-learning-rag.access-token",
      "browser-fixture-token",
    ),
  );
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname.replace("/api/v1", "");
    if (path === "/auth/me" && route.request().method() === "PATCH") {
      const payload = route.request().postDataJSON();
      user = { ...user, full_name: payload.full_name };
      return route.fulfill({ json: user });
    }
    if (path === "/auth/me") return route.fulfill({ json: user });
    if (path === "/auth/usage")
      return route.fulfill({ json: { enabled: false } });
    if (path === "/auth/account")
      return route.fulfill({
        json: {
          has_password: localPassword,
          google_linked: !localPassword,
          password_reset_enabled: false,
        },
      });
    if (path === "/auth/recovery/config" || path === "/auth/google/config")
      return route.fulfill({ json: { enabled: false } });
    if (path === "/auth/change-password" || path === "/auth/reset-password")
      return route.fulfill({ status: 204 });
    if (["/documents", "/subjects", "/majors"].includes(path))
      return route.fulfill({ headers: { "X-Total-Count": "0" }, json: [] });
    return route.fulfill({
      status: 503,
      json: { detail: "Blocked by isolated browser fixture" },
    });
  });
}

for (const role of ["STUDENT", "LECTURER", "ADMIN"]) {
  test(`${role} can edit a name from the profile account menu`, async ({
    page,
  }) => {
    await setup(page, role);
    const base = `/${role.toLowerCase()}`;
    await page.goto(`${base}/documents`);
    await expect(
      page.getByRole("dialog", { name: "Menu tài khoản", exact: true }),
    ).toHaveCount(0);
    await page.getByRole("button", { name: "Mở menu tài khoản" }).click();
    const menu = page.getByRole("dialog", {
      name: "Menu tài khoản",
      exact: true,
    });
    const account = menu.getByRole("link", { name: "Tài khoản", exact: true });
    await expect(account).toHaveAttribute("href", `${base}/account`);
    await account.click();
    await expect(page).toHaveURL(
      (url) =>
        url.pathname === `${base}/documents` &&
        (role !== "ADMIN" || url.searchParams.get("tab") === "shared"),
    );
    await expect(menu).toHaveCount(0);
    const settings = page.getByRole("dialog", { name: "Cài đặt", exact: true });
    await expect(settings).toBeVisible();
    await expect(
      settings.getByRole("tab", { name: "Hồ sơ", exact: true }),
    ).toHaveAttribute("aria-selected", "true");
    await expect(settings.getByLabel("Họ và tên", { exact: true })).toHaveCount(
      0,
    );
    await expect(
      settings.getByText(profile.email, { exact: true }),
    ).toBeVisible();
    await settings
      .getByRole("button", { name: "Chỉnh sửa tên", exact: true })
      .click();
    await settings.getByLabel("Họ và tên", { exact: true }).fill("Nguyễn Bình");

    // A tab switch must not discard an unfinished name edit.
    await settings.getByRole("tab", { name: "Bảo mật", exact: true }).click();
    await expect(
      settings.getByLabel("Họ và tên", { exact: true }),
    ).toBeHidden();
    await expect(settings.getByLabel("Mật khẩu hiện tại")).toHaveCount(0);
    await settings.getByRole("tab", { name: "Hồ sơ", exact: true }).click();
    await expect(settings.getByLabel("Họ và tên", { exact: true })).toHaveValue(
      "Nguyễn Bình",
    );
    await settings.getByRole("button", { name: "Lưu thay đổi" }).click();
    await expect(settings.getByRole("status")).toHaveText("Đã cập nhật hồ sơ.");
    await settings
      .getByRole("button", { name: "Đóng cài đặt", exact: true })
      .click();
    await expect(settings).toHaveCount(0);
    await expect(page).toHaveURL(
      (url) =>
        url.pathname === `${base}/documents` &&
        (role !== "ADMIN" || url.searchParams.get("tab") === "shared"),
    );
    await expect(
      page.locator(".sidebar-bottom").getByText("Nguyễn Bình"),
    ).toBeVisible();
  });
}

test("mobile account and unavailable recovery fit the viewport", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await setup(page, "STUDENT", false);
  await page.goto("/student/account");
  await expect(
    page.getByRole("heading", { name: "Cài đặt", exact: true }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Bảo mật", exact: true }).click();
  await expect(
    page.getByText("Bạn đang đăng nhập bằng Google.", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Quản lý tài khoản Google" }),
  ).toHaveAttribute("href", "https://myaccount.google.com/security");
  await expect(page.getByLabel("Mật khẩu hiện tại")).toHaveCount(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.goto("/forgot-password");
  await expect(
    page.getByText("Khôi phục qua email chưa được bật."),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Gửi hướng dẫn" }),
  ).toBeDisabled();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

test("password change returns to login and clears the browser token", async ({
  page,
}) => {
  await setup(page);
  await page.goto("/student/account");
  await page.getByRole("tab", { name: "Bảo mật", exact: true }).click();
  await page.getByRole("button", { name: "Đổi mật khẩu", exact: true }).click();
  await page.getByLabel("Mật khẩu hiện tại").fill("current-password-123");
  await page
    .getByLabel("Mật khẩu mới", { exact: true })
    .fill("new-password-123");
  await page.getByLabel("Xác nhận mật khẩu mới").fill("new-password-123");
  await page.getByRole("button", { name: "Đổi mật khẩu", exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("status")).toHaveText(
    "Đã đổi mật khẩu. Vui lòng đăng nhập lại.",
  );
  expect(
    await page.evaluate(() =>
      sessionStorage.getItem("smart-learning-rag.access-token"),
    ),
  ).toBeNull();
});

for (const width of [1440, 390]) {
  test(`settings modal supports tabs, Google and long identity at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    const fullName = "Nguyễn Bắc Xuân Học Tập Nghiên Cứu Tài Liệu Tiếng Việt";
    const email =
      "sinh.vien.tai.khoan.co.dia.chi.email.dai@example-university.test";
    await setup(page, "STUDENT", false, { full_name: fullName, email });
    await page.goto("/student/documents");
    const trigger = page.getByRole("button", {
      name: "Mở menu tài khoản",
      exact: true,
    });
    await expect(
      page.getByRole("dialog", { name: "Cài đặt", exact: true }),
    ).toHaveCount(0);
    await trigger.click();
    await page
      .getByRole("dialog", { name: "Menu tài khoản", exact: true })
      .getByRole("link", { name: "Tài khoản", exact: true })
      .click();
    const settings = page.getByRole("dialog", { name: "Cài đặt", exact: true });
    await expect(settings).toBeVisible();
    await expect(page).toHaveURL(/\/student\/documents$/);
    // The header shows the (possibly truncated) name with the full name as its title;
    // the profile tab repeats it, so check the header element itself.
    const headerName = settings.locator(".settings-user-name");
    await expect(headerName).toBeVisible();
    await expect(headerName).toHaveAttribute("title", fullName);
    await expect(
      settings.getByText(email, { exact: true }).first(),
    ).toBeVisible();
    await expect(
      settings.getByRole("tab", { name: "Hồ sơ", exact: true }),
    ).toHaveAttribute("aria-selected", "true");
    await page.screenshot({
      path: `test-results/account-settings-${width}.png`,
      fullPage: true,
    });

    const profileTab = settings.getByRole("tab", {
      name: "Hồ sơ",
      exact: true,
    });
    const securityTab = settings.getByRole("tab", {
      name: "Bảo mật",
      exact: true,
    });
    const appearanceTab = settings.getByRole("tab", {
      name: "Giao diện",
      exact: true,
    });
    await profileTab.focus();
    await page.keyboard.press("ArrowRight");
    await expect(securityTab).toBeFocused();
    await expect(securityTab).toHaveAttribute("aria-selected", "true");
    await expect(
      settings.getByText("Bạn đang đăng nhập bằng Google.", { exact: true }),
    ).toBeVisible();
    await expect(
      settings.getByText("Đã liên kết", { exact: true }),
    ).toBeVisible();
    await expect(
      settings.getByRole("link", { name: "Quản lý tài khoản Google" }),
    ).toHaveAttribute("href", "https://myaccount.google.com/security");
    await expect(settings.getByLabel("Mật khẩu hiện tại")).toHaveCount(0);
    await page.screenshot({
      path: `test-results/account-settings-google-${width}.png`,
      fullPage: true,
    });
    await page.keyboard.press("End");
    await expect(appearanceTab).toBeFocused();
    await expect(appearanceTab).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Home");
    await expect(profileTab).toBeFocused();
    await expect(profileTab).toHaveAttribute("aria-selected", "true");

    const bounds = await settings.boundingBox();
    expect(bounds).not.toBeNull();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
    expect(bounds!.y).toBeGreaterThanOrEqual(0);
    expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(900);
    expect(
      await settings.evaluate((node) => node.scrollWidth <= node.clientWidth),
    ).toBe(true);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.keyboard.press("Escape");
    await expect(settings).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await expect(page).toHaveURL(/\/student\/documents$/);
    await expect(page.locator(".workspace-topbar")).toBeVisible();
  });
}

test("reset consumes a fragment without leaving its token in the address", async ({
  page,
}) => {
  await setup(page);
  await page.goto(
    "/reset-password#token=browser-fixture-reset-token-for-account",
  );
  await expect(page).toHaveURL(/\/reset-password$/);
  await page
    .getByLabel("Mật khẩu mới", { exact: true })
    .fill("new-password-123");
  await page.getByLabel("Xác nhận mật khẩu mới").fill("new-password-123");
  await page.getByRole("button", { name: "Đặt lại mật khẩu" }).click();
  await expect(page.getByRole("status")).toContainText("Đã đặt lại mật khẩu.");
  expect(
    await page.evaluate(() =>
      sessionStorage.getItem("smart-learning-rag.access-token"),
    ),
  ).toBeNull();
});
