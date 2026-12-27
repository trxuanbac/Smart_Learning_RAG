import { test, expect } from "@playwright/test";
for (const width of [1440, 390]) {
  test(`lecturer reviews, filters and assigns study sets at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(() =>
      sessionStorage.setItem(
        "smart-learning-rag.access-token",
        "isolated-lecturer",
      ),
    );
    const user = {
      id: "teacher",
      full_name: "Nguyễn Minh Anh",
      role: "LECTURER",
      is_active: true,
      email: "lecture@example.test",
    };
    const base = {
      id: "set1",
      subject_id: "s1",
      subject_code: "NET",
      subject_name: "Mạng máy tính",
      title: "Định tuyến và giao thức mạng",
      item_count: 1,
      published: true,
      created_by_name: user.full_name,
      updated_at: "2026-12-22T08:00:00Z",
      can_manage: true,
      taker_count: 12,
    };
    const draft = {
      ...base,
      id: "set2",
      published: false,
      title: "Mô hình OSI",
      taker_count: 0,
    };
    const question = {
      id: "q1",
      question: "Thiết bị nào định tuyến?",
      options: ["Router", "Hub", "Repeater", "NIC"],
      correct_index: 0,
      explanation: "Router định tuyến giữa các mạng.",
      source: {
        document_id: "doc",
        document_name: "Giáo trình mạng.pdf",
        page_number: 4,
      },
    };
    let assigned: string[] = [];
    await page.route("**/api/v1/**", (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path.endsWith("/assign")) {
        assigned = route.request().postDataJSON().group_ids;
        return route.fulfill({ json: [] });
      }
      if (path.endsWith("/subjects/teaching"))
        return route.fulfill({ json: [base] });
      if (path.endsWith("/trash"))
        return route.fulfill({
          json: [{ ...draft, kind: "set", deleted_at: base.updated_at }],
        });
      if (path.endsWith("/versions"))
        return route.fulfill({
          json: [
            {
              ...base,
              id: "v1",
              created_at: base.updated_at,
              items: [question],
            },
          ],
        });
      const json = path.endsWith("/auth/me")
        ? user
        : path.endsWith("/auth/usage")
          ? { enabled: false }
          : path.endsWith("/study-sets")
            ? [
                base,
                draft,
                {
                  ...base,
                  id: "forbidden",
                  title: "Môn khác",
                  can_manage: false,
                },
              ]
            : path.endsWith("/set1")
              ? { ...base, items: [question] }
              : path.endsWith("/class-groups")
                ? [{ id: "g1", name: "Nhóm sáng", member_count: 24 }]
                : [];
      return route.fulfill({ json, headers: { "X-Total-Count": "0" } });
    });
    await page.goto("/lecturer/study-sets");
    const main = page.locator("main");
    await expect(main.getByText(base.title)).toBeVisible();
    await expect(main.getByText("Môn khác")).toHaveCount(0);
    await page.screenshot({
      path: test.info().outputPath(`study-library-${width}.png`),
    });
    await main.getByRole("button", { name: "Thùng rác" }).click();
    await expect(main.getByRole("button", { name: "Khôi phục" })).toBeVisible();
    await main.getByRole("button", { name: "Thùng rác" }).click();
    await expect(main.getByRole("heading", { name: "Thùng rác" })).toBeHidden();
    await main.getByRole("searchbox").fill("dinh tuyen");
    await expect(main.getByText(draft.title)).toHaveCount(0);
    await main.getByRole("button", { name: "Lịch sử" }).click();
    await main.locator("summary").first().click();
    await expect(main.getByText("Khôi phục thành bản nháp")).toBeVisible();
    await main.getByRole("button", { name: "Xem câu hỏi" }).click();
    await expect(main.getByText(question.explanation)).toBeVisible();
    await main.getByRole("checkbox").check();
    await expect(
      main.getByRole("button", { name: "Tạo bộ từ 1 câu đã chọn" }),
    ).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await main.getByRole("button", { name: "Giao nhóm khác" }).click();
    await main.getByRole("checkbox", { name: /Nhóm sáng/ }).check();
    await main.getByRole("button", { name: "Giao cho 1 nhóm" }).click();
    await expect.poll(() => assigned).toEqual(["g1"]);
    await main.getByRole("link", { name: "Chỉnh sửa" }).first().click();
    await main.getByLabel("Tên bộ ôn tập").fill("Tiếp tục soạn");
    await page.reload();
    await main.getByRole("button", { name: "Khôi phục", exact: true }).click();
    await expect(main.getByLabel("Tên bộ ôn tập")).toHaveValue("Tiếp tục soạn");
  });
}
