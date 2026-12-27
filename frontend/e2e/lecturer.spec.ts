import { test, expect } from "@playwright/test";
import { chooseOption, openList } from "./choose";
test("lecturer can select SUBJECT and must choose a subject", async ({
  page,
}) => {
  test.setTimeout(12000);
  await page.addInitScript(() =>
    sessionStorage.setItem(
      "smart-learning-rag.access-token",
      "browser-test-token",
    ),
  );
  await page.route("**/api/v1/**", async (route) => {
    const headers = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "authorization,content-type",
      "access-control-allow-methods": "GET,POST,OPTIONS",
      "access-control-expose-headers": "X-Total-Count",
      "x-total-count": "0",
    };
    const path = new URL(route.request().url()).pathname;
    if (route.request().method() === "OPTIONS")
      return route.fulfill({ status: 204, headers });
    if (path.endsWith("/auth/me"))
      return route.fulfill({
        headers,
        json: {
          id: "l1",
          full_name: "Giảng viên kiểm thử",
          role: "LECTURER",
          is_active: true,
        },
      });
    if (path.endsWith("/subjects"))
      return route.fulfill({
        headers,
        json: [{ id: "subject1", code: "AI", name: "Trí tuệ nhân tạo" }],
      });
    return route.fulfill({ headers, json: [] });
  });
  await page.goto("/lecturer/documents");
  await expect(
    page.getByRole("heading", { name: "Tài liệu", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Tải tài liệu lên", exact: true })
    .click();
  const visibility = page.getByLabel("Phạm vi chia sẻ");
  await expect((await openList(visibility)).getByRole("option")).toHaveCount(2);
  await chooseOption(visibility, "SUBJECT");
  await expect(
    page.getByRole("combobox", { name: "Môn học", exact: true }),
  ).toHaveAttribute("aria-required", "true");
  await expect(page.getByRole("option", { name: "Công khai" })).toHaveCount(0);
});
