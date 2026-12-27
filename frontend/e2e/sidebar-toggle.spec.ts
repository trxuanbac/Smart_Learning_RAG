/** Isolated browser fixtures: no real account changes, corpus writes or LLM calls. */
import { expect, test, type Page } from "@playwright/test";
import type { UserRole } from "../src/types/domain";

async function fixtureWorkspace(page: Page, role: UserRole) {
  await page.addInitScript(() =>
    sessionStorage.setItem(
      "smart-learning-rag.access-token",
      "sidebar-browser-fixture",
    ),
  );
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace("/api/v1", "");
    const headers = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "authorization,content-type",
      "access-control-expose-headers": "X-Total-Count",
    };
    if (request.method() === "OPTIONS")
      return route.fulfill({ status: 204, headers });
    expect(request.method()).toBe("GET");
    if (path === "/auth/me")
      return route.fulfill({
        headers,
        json: {
          id: "sidebar-fixture",
          full_name: "Người dùng kiểm thử",
          email: "sidebar@example.test",
          role,
          is_active: true,
          created_at: "2026-10-24T00:00:00Z",
          updated_at: "2026-10-24T00:00:00Z",
        },
      });
    if (path === "/auth/account")
      return route.fulfill({
        headers,
        json: {
          has_password: false,
          google_linked: true,
          password_reset_enabled: false,
        },
      });
    if (
      ["/auth/usage", "/auth/recovery/config", "/auth/google/config"].includes(
        path,
      )
    )
      return route.fulfill({ headers, json: { enabled: false } });
    if (["/documents", "/subjects", "/majors"].includes(path))
      return route.fulfill({
        headers: { ...headers, "X-Total-Count": "0" },
        json: [],
      });
    return route.fulfill({
      status: 503,
      headers,
      json: { detail: "Blocked by isolated sidebar fixture" },
    });
  });
}

async function expectNoPageOverflow(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
}

for (const role of ["STUDENT", "LECTURER", "ADMIN"] as const) {
  const widths = role === "STUDENT" ? [1440, 900, 390, 320] : [1440, 900, 390];
  for (const width of widths) {
    test(`${role} can use the compact sidebar without losing work at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await fixtureWorkspace(page, role);
      const base = `/${role.toLowerCase()}`;
      const workspace = `${base}/documents`;
      const expectWorkspace = async (draft = "") => {
        if (role === "ADMIN") {
          await expect(page).toHaveURL(
            (url) =>
              url.pathname === workspace &&
              url.searchParams.get("tab") === "shared" &&
              (url.searchParams.get("q") ?? "") === draft,
          );
        } else {
          await expect(page).toHaveURL(new RegExp(`${workspace}$`));
        }
      };
      await page.goto(workspace);
      await expect(
        page.getByRole("heading", {
          name:
            role === "ADMIN"
              ? "Quản lý tài liệu"
              : role === "LECTURER"
                ? "Tài liệu"
                : "Tài liệu học tập",
          exact: true,
        }),
      ).toBeVisible();

      const sidebar = page.locator(".workspace-sidebar");
      const body = page.locator(".workspace-body");
      const collapse = sidebar.getByRole("button", {
        name: "Thu gọn thanh bên",
        exact: true,
      });
      const expand = sidebar.getByRole("button", {
        name: "Mở rộng thanh bên",
        exact: true,
      });
      const navigation = page.getByRole("navigation", {
        name: "Điều hướng chính",
      });
      const search = page.getByLabel("Tìm tài liệu", { exact: true });
      await expect(sidebar).toBeVisible();
      // Phones and tablets open on the icon rail; desktop opens expanded.
      if (width <= 1024) {
        await expect(expand).toHaveAttribute("aria-expanded", "false");
        await expect(
          navigation.getByRole("link", { name: "Tài liệu", exact: true }),
        ).toBeVisible();
        await expand.click();
      }
      await expect(collapse).toHaveAttribute("aria-expanded", "true");
      await expect(
        page.locator(".workspace-topbar").getByRole("button", {
          name: "Thu gọn thanh bên",
        }),
      ).toHaveCount(0);
      const controlledId = await collapse.getAttribute("aria-controls");
      expect(controlledId).toBeTruthy();
      await expect(navigation).toHaveAttribute("id", controlledId!);
      const brandBox = await sidebar.locator(".brand").boundingBox();
      const toggleBox = await collapse.boundingBox();
      expect(
        Math.abs(
          brandBox!.y +
            brandBox!.height / 2 -
            toggleBox!.y -
            toggleBox!.height / 2,
        ),
      ).toBeLessThanOrEqual(16);
      expect(toggleBox!.x).toBeGreaterThan(brandBox!.x);
      await expectNoPageOverflow(page);
      if (role === "STUDENT" && [1440, 390].includes(width))
        await page.screenshot({
          path: `test-results/icon-sidebar-expanded-${width}.png`,
          fullPage: true,
        });

      await search.fill("Bản tìm kiếm đang nhập");
      // Expanding slides the rail and the body for 200ms: measure once the
      // body starts exactly where the fully expanded rail ends. (Phones stack
      // the expanded menu above the body instead.)
      if (width > 760)
        await expect
          .poll(() =>
            page.evaluate(() => {
              const rail = document
                .querySelector(".workspace-sidebar")!
                .getBoundingClientRect();
              const main = document
                .querySelector(".workspace-body")!
                .getBoundingClientRect();
              return rail.width > 200 && Math.abs(main.left - rail.right) < 1;
            }),
          )
          .toBe(true);
      const expandedBody = await body.evaluate((element) => {
        const box = element.getBoundingClientRect();
        return { width: box.width, top: box.top + window.scrollY };
      });
      await collapse.focus();
      await page.keyboard.press("Enter");
      await expect(sidebar).toBeVisible();
      await expect(expand).toHaveAttribute("aria-expanded", "false");
      await expect(expand).toBeFocused();
      await expect(expand).toBeInViewport();
      await expect(navigation).toBeVisible();
      const subjects = navigation.getByRole("link", {
        name: "Môn học",
        exact: true,
      });
      const documents = navigation.getByRole("link", {
        name: "Tài liệu",
        exact: true,
      });
      await expect(subjects).toBeVisible();
      await expect(subjects.locator("svg")).toBeVisible();
      await expect(subjects).toHaveAttribute("title", "Môn học");
      await expect(subjects.getByText("Môn học", { exact: true })).toBeHidden();
      await expect(search).toHaveValue("Bản tìm kiếm đang nhập");
      await expectWorkspace("Bản tìm kiếm đang nhập");

      const railWidth = width > 760 ? 72 : 56;
      // From 761px the workspace sits in a framed shell with a gap on every side.
      const shellGap = width > 760 ? 12 : 0;
      // The body slides with a 200ms margin transition: measure once it settles.
      await expect
        .poll(() =>
          body.evaluate((element) => element.getBoundingClientRect().left),
        )
        .toBe(shellGap + railWidth);
      const compactBody = await body.evaluate((element) => {
        const box = element.getBoundingClientRect();
        return {
          width: box.width,
          left: box.left,
          top: box.top + window.scrollY,
        };
      });
      expect(compactBody.width).toBe(width - railWidth - 2 * shellGap);
      if (width > 760)
        expect(compactBody.width - expandedBody.width).toBeGreaterThanOrEqual(
          140,
        );
      else expect(expandedBody.top - compactBody.top).toBeGreaterThan(100);
      await expectNoPageOverflow(page);
      if (role === "STUDENT" && [1440, 390].includes(width))
        await page.screenshot({
          path: `test-results/icon-sidebar-compact-${width}.png`,
          fullPage: true,
        });

      // The compact avatar keeps the existing account actions available.
      const profile = sidebar.getByRole("button", {
        name: "Mở menu tài khoản",
      });
      await expect(profile).toBeVisible();
      await expect(profile).toBeInViewport();
      await profile.click();
      const menu = page.getByRole("dialog", {
        name: "Menu tài khoản",
        exact: true,
      });
      await expect(
        menu.getByRole("button", { name: "Đăng xuất", exact: true }),
      ).toBeVisible();
      await menu.getByRole("button", { name: "Trợ giúp", exact: true }).click();
      const help = page.getByRole("dialog", { name: "Trợ giúp", exact: true });
      await expect(help).toBeVisible();
      await help
        .getByRole("button", { name: "Đóng trợ giúp", exact: true })
        .click();
      await expect(help).toHaveCount(0);
      await expect(profile).toBeFocused();
      await profile.click();
      await menu.getByRole("link", { name: "Tài khoản", exact: true }).click();
      const settings = page.getByRole("dialog", {
        name: "Cài đặt",
        exact: true,
      });
      await expect(settings).toBeVisible();
      await settings.getByRole("button", { name: "Đóng cài đặt" }).click();
      await expect(profile).toBeFocused();
      await expect(search).toHaveValue("Bản tìm kiếm đang nhập");
      await expectWorkspace("Bản tìm kiếm đang nhập");

      // Icon links still navigate while the sidebar remains compact.
      await subjects.click();
      await expect(page).toHaveURL(new RegExp(`${base}/subjects$`));
      await expect(expand).toHaveAttribute("aria-expanded", "false");
      await documents.click();
      await expectWorkspace();
      await expand.focus();
      await page.keyboard.press("Space");
      await expect(collapse).toBeFocused();
      await expect(collapse).toHaveAttribute("aria-expanded", "true");
      await expect(
        subjects.getByText("Môn học", { exact: true }),
      ).toBeVisible();
      await expectNoPageOverflow(page);
      expect(
        await page.evaluate(() =>
          sessionStorage.getItem("smart-learning-rag.access-token"),
        ),
      ).toBe("sidebar-browser-fixture");
    });
  }
}
