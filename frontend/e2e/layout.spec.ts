import { test, expect } from "@playwright/test";
for (const viewport of [
  { width: 1440, height: 1000 },
  { width: 390, height: 844 },
]) {
  test(`student workspace is usable at ${viewport.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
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
      };
      const path = new URL(route.request().url()).pathname;
      if (route.request().method() === "OPTIONS")
        return route.fulfill({ status: 204, headers });
      if (path.endsWith("/auth/me"))
        return route.fulfill({
          headers,
          json: { id: "s1", full_name: "Người dùng kiểm thử", role: "STUDENT" },
        });
      if (path.endsWith("/subjects"))
        return route.fulfill({
          headers,
          json: [
            {
              id: "subject1",
              major_id: "major1",
              code: "AI101",
              name: "Trí tuệ nhân tạo và các phương pháp biểu diễn tri thức trong hệ thống thông minh",
              description: "Dữ liệu kiểm thử giao diện",
            },
          ],
        });
      if (path.endsWith("/majors"))
        return route.fulfill({
          headers,
          json: [{ id: "major1", code: "IT", name: "Công nghệ thông tin" }],
        });
      return route.fulfill({ headers, json: [] });
    });
    await page.goto("/student/subjects");
    await expect(
      page.getByRole("heading", { name: "Môn học", exact: true }),
    ).toBeVisible();
    await expect(page.getByText("AI101")).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await expect(
      page.getByRole("button", { name: "Hỏi đáp", exact: true }),
    ).toBeEnabled();
    await page.screenshot({
      path: `test-results/workspace-${viewport.width}.png`,
      fullPage: true,
    });
  });
}
