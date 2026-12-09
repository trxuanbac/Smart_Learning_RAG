/** Route loading checks use local HTTP fixtures and never submit app data. */
import { expect, test, type Page } from "@playwright/test";

async function fixtureApi(page: Page, role?: "ADMIN" | "STUDENT" | "LECTURER") {
  if (role) {
    await page.addInitScript(() =>
      sessionStorage.setItem(
        "smart-learning-rag.access-token",
        "route-fixture",
      ),
    );
  }
  await page.route("**/api/v1/**", async (route) => {
    const headers = {
      "access-control-allow-origin": "*",
      "X-Total-Count": "0",
      "access-control-allow-headers": "authorization,content-type",
    };
    const request = route.request();
    if (request.method() === "OPTIONS")
      return route.fulfill({ status: 204, headers });
    if (request.method() !== "GET")
      throw new Error(
        `Unexpected mutation: ${request.method()} ${request.url()}`,
      );
    if (new URL(request.url()).pathname.endsWith("/auth/me"))
      return route.fulfill({
        headers,
        json: {
          id: "route-user",
          full_name: "Kiểm thử điều hướng",
          email: "routes@example.test",
          role,
          is_active: true,
          created_at: "",
          updated_at: "",
        },
      });
    return route.fulfill({ headers, json: [] });
  });
}

function deferredRequests(page: Page) {
  const requests: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (/\/pages\/(ChatPage|ResearchPage)\.tsx$/.test(path))
      requests.push(path);
  });
  return requests;
}

test("login and registration render without requesting chat or research modules", async ({
  page,
}) => {
  await fixtureApi(page);
  const requests = deferredRequests(page);
  await page.goto("/login");
  await expect(page.getByRole("form", { name: "Đăng nhập" })).toBeVisible();
  await page.getByRole("link", { name: "Đăng ký sinh viên" }).click();
  await expect(page.getByLabel("Họ và tên")).toBeVisible();
  expect(requests).toEqual([]);
});

for (const role of ["STUDENT", "LECTURER", "ADMIN"] as const) {
  test(`${role} home preserves its guard without loading deferred modules`, async ({
    page,
  }) => {
    await fixtureApi(page, role);
    const requests = deferredRequests(page);
    const home = `/${role.toLowerCase()}`;
    await page.goto("/");
    await expect(page).toHaveURL(home);
    await expect(page.getByRole("main")).toBeVisible();
    await expect(
      page.getByRole("navigation", { name: "Điều hướng chính" }),
    ).toBeVisible();
    if (role !== "ADMIN") {
      await page.goto("/admin/research");
      await expect(page).toHaveURL(home);
    }
    expect(requests).toEqual([]);
  });
}

test("a deferred research module keeps the workspace usable while loading", async ({
  page,
}) => {
  await fixtureApi(page, "ADMIN");
  let release = () => {};
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/src/pages/ResearchPage.tsx*", async (route) => {
    await pending;
    await route.continue();
  });
  try {
    await page.goto("/admin/research", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("status")).toHaveText("Đang tải trang…");
    await expect(
      page.getByRole("navigation", { name: "Điều hướng chính" }),
    ).toBeVisible();
    release();
    await expect(
      page.getByRole("heading", { name: "Nghiên cứu RAG", exact: true }),
    ).toBeVisible();
  } finally {
    release();
  }
});

test("a failed deferred module exposes recovery and reloads the current route", async ({
  page,
}) => {
  await fixtureApi(page, "ADMIN");
  let fail = true;
  await page.route("**/src/pages/ResearchPage.tsx*", async (route) => {
    if (fail) return route.abort("failed");
    return route.continue();
  });
  await page.goto("/admin/research", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(
    page.getByRole("navigation", { name: "Điều hướng chính" }),
  ).toBeVisible();
  fail = false;
  await page.getByRole("button", { name: "Thử lại" }).click();
  await expect(
    page.getByRole("heading", { name: "Nghiên cứu RAG", exact: true }),
  ).toBeVisible();
  await expect(page).toHaveURL("/admin/research");
});
