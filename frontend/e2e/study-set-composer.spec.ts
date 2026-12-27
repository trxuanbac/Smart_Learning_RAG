import { test, expect, type Page, type Request } from "@playwright/test";

const headers = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization,content-type",
  "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
  "access-control-expose-headers": "X-Total-Count",
  "x-total-count": "1",
};
const subject = {
  subject_id: "s1",
  subject_code: "NET",
  subject_name: "Mạng máy tính",
  is_assigned: true,
  restricted: false,
  student_count: 12,
  document_count: 1,
  ready_count: 1,
  processing_count: 0,
  failed_count: 0,
  question_count_7d: 0,
  study_set_count: 0,
  pinned_count: 0,
};
const group = {
  id: "g1",
  subject_id: "s1",
  name: "Nhóm sáng",
  member_count: 12,
  study_set_count: 0,
  members: [],
  created_at: "2026-12-17T08:00:00Z",
};
const generated = (n: number, level: string) => ({
  id: `quiz-${n}`,
  question: `Giao thức định tuyến số ${n} dùng thuật toán nào?`,
  options: ["Dijkstra", "Bellman-Ford", "Prim", "Kruskal"],
  correct_index: n % 2,
  explanation: "Theo chương 3 của giáo trình.",
  level,
  source: {
    id: `src-${n}`,
    document_id: "d1",
    document_name: "Mang.pdf",
    chunk_id: `c${n}`,
    page_number: n + 4,
    text: "Đoạn nguồn.",
  },
});

async function signIn(page: Page, role: "LECTURER" | "STUDENT") {
  await page.addInitScript(() =>
    sessionStorage.setItem(
      "smart-learning-rag.access-token",
      "browser-test-token",
    ),
  );
  return {
    me: {
      id: role === "LECTURER" ? "l1" : "st1",
      full_name: role === "LECTURER" ? "Giảng viên kiểm thử" : "Trần An",
      role,
      is_active: true,
    },
  };
}

test("lecturer generates, levels and publishes a timed set for a group", async ({
  page,
}) => {
  test.setTimeout(20_000);
  const { me } = await signIn(page, "LECTURER");
  const posted: Request[] = [];
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const method = request.method();
    if (method === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (path.endsWith("/auth/me")) return route.fulfill({ headers, json: me });
    if (path.endsWith("/subjects/teaching"))
      return route.fulfill({ headers, json: [subject] });
    if (path.endsWith("/documents"))
      return route.fulfill({
        headers,
        json: [
          {
            id: "d1",
            file_name: "Mang.pdf",
            subject_id: "s1",
            visibility: "SUBJECT",
            processing_status: "READY",
          },
        ],
      });
    if (path.endsWith("/class-groups"))
      return route.fulfill({ headers, json: [group] });
    if (path.endsWith("/study-sets/draft")) {
      posted.push(request);
      return route.fulfill({
        headers,
        json: {
          subject_id: "s1",
          answer_language: "vi",
          topic: null,
          items: [generated(1, "apply"), generated(2, "apply")],
        },
      });
    }
    if (path.endsWith("/study-sets") && method === "POST") {
      posted.push(request);
      return route.fulfill({
        status: 201,
        headers,
        json: { id: "set1", subject_id: "s1", published: true },
      });
    }
    return route.fulfill({ headers, json: [] });
  });

  await page.goto("/lecturer/study-sets/new?subject_id=s1");
  await page.getByRole("checkbox", { name: "Mang.pdf" }).check();
  await page.getByRole("combobox", { name: "Mức độ câu hỏi" }).click();
  await page.getByRole("option", { name: "Vận dụng" }).click();
  await page.getByRole("button", { name: "Sinh câu hỏi" }).click();
  await expect(
    page.getByText("Giao thức định tuyến số 1 dùng thuật toán nào?"),
  ).toBeVisible();
  await expect(page.locator(".level-badge[data-level='apply']")).toHaveCount(2);
  expect(posted[0].postDataJSON()).toMatchObject({
    level: "apply",
    document_ids: ["d1"],
  });

  await page.getByLabel("Tên bộ ôn tập").fill("Kiểm tra định tuyến");
  await page.getByRole("combobox", { name: "Giao cho" }).click();
  await page.getByRole("option", { name: "Nhóm sáng · 12 học viên" }).click();
  await page.getByLabel("Thời gian làm bài (phút)").fill("15");
  await page.getByLabel("Giờ mở bài").fill("2027-01-01T09:00");
  await page.getByLabel("Số lượt làm tối đa").fill("2");
  await page.getByLabel("Hạn hoàn thành").fill("2027-01-10T23:30");
  await page.getByRole("button", { name: "Lưu và phát hành" }).click();
  await expect(page).toHaveURL(/\/lecturer\/classes/);

  const saved = posted.at(-1)!.postDataJSON();
  expect(saved.attempt_limit).toBe(2);
  expect(saved.opens_at).toBeTruthy();
  expect(saved).toMatchObject({
    title: "Kiểm tra định tuyến",
    published: true,
    class_group_id: "g1",
    time_limit_minutes: 15,
  });
  expect(saved.items).toHaveLength(2);
  expect(saved.items[0].level).toBe("apply");
  expect(typeof saved.due_at).toBe("string");
});

test("student takes a timed set and hands it in", async ({ page }) => {
  test.setTimeout(20_000);
  const { me } = await signIn(page, "STUDENT");
  const set = {
    id: "set1",
    subject_id: "s1",
    subject_name: "Mạng máy tính",
    subject_code: "NET",
    title: "Kiểm tra định tuyến",
    description: null,
    published: true,
    item_count: 2,
    created_by: "l1",
    created_by_name: "Giảng viên kiểm thử",
    can_manage: false,
    class_group_id: "g1",
    class_group_name: "Nhóm sáng",
    time_limit_minutes: 15,
    due_at: "2099-01-10T16:30:00Z",
    created_at: "2026-12-17T08:00:00Z",
    updated_at: "2026-12-17T08:00:00Z",
  };
  const attempts: Request[] = [];
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() === "OPTIONS")
      return route.fulfill({ status: 204, headers });
    if (path.endsWith("/auth/me")) return route.fulfill({ headers, json: me });
    if (path.endsWith("/study-attempts/progress"))
      return route.fulfill({
        headers,
        json: {
          attempt_count: 0,
          average_percent: null,
          best_percent: null,
          recent: [],
          review_items: [],
          review_queue: [],
          upcoming_count: 0,
          next_review_at: null,
          mastered_count: 0,
        },
      });
    if (path.endsWith("/study-attempts")) {
      attempts.push(request);
      return route.fulfill({ status: 201, headers, json: { id: "a1" } });
    }
    if (path.endsWith("/study-sets/set1"))
      return route.fulfill({
        headers,
        json: {
          ...set,
          items: [generated(1, "apply"), generated(2, "understand")].map(
            ({ source, ...item }) => ({
              ...item,
              source: {
                document_id: source.document_id,
                document_name: source.document_name,
                page_number: source.page_number,
              },
            }),
          ),
        },
      });
    if (path.endsWith("/study-sets"))
      return route.fulfill({ headers, json: [set] });
    return route.fulfill({ headers, json: [] });
  });

  await page.goto("/student/study");
  await page
    .getByRole("button", { name: "Thông báo bài tập, 1 bài mới" })
    .click();
  await page.getByRole("button", { name: "Đánh dấu tất cả đã đọc" }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByText("Nhóm sáng")).toBeVisible();
  await expect(page.getByText("15 phút")).toBeVisible();
  await page.getByRole("button", { name: "Làm bài" }).click();
  await expect(page.locator(".exam-clock")).toContainText(/Còn 1[45]:\d\d/);

  const first = page.locator(".player-item").first();
  await first.getByRole("button", { name: /Bellman-Ford/ }).click();
  await expect(
    first.getByRole("button", { name: /Bellman-Ford/ }),
  ).toHaveAttribute("data-state", "picked");
  await expect(page.locator(".player-explain")).toHaveCount(0);

  await page
    .getByRole("button", { name: "Nộp bài (còn 1 câu chưa làm)" })
    .click();
  await expect(page.getByText("1/2 đúng")).toBeVisible();
  await expect(page.locator(".player-explain")).toHaveCount(2);
  await expect.poll(() => attempts.length).toBe(1);
  expect(attempts[0].postDataJSON()).toMatchObject({
    study_set_id: "set1",
    mode: "quiz",
    correct_count: 1,
    total_count: 2,
  });
});

for (const width of [390, 1440]) {
  test("bank, editor and AI review at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const { me } = await signIn(page, "LECTURER");
    let saved = false;
    await page.route("**/api/v1/**", async (route) => {
      const req = route.request(),
        path = new URL(req.url()).pathname;
      const json = path.endsWith("/auth/me")
        ? me
        : path.endsWith("/subjects/teaching")
          ? [subject]
          : path.endsWith("/documents")
            ? [
                {
                  id: "d1",
                  file_name: "Mang.pdf",
                  subject_id: "s1",
                  processing_status: "READY",
                  visibility: "SUBJECT",
                },
              ]
            : path.endsWith("/bank/s1")
              ? [{ id: "bank1", item: generated(1, "apply") }]
              : path.endsWith("/rewrite")
                ? {
                    ...generated(1, "apply"),
                    id: req.postDataJSON().id,
                    question: "Câu đề xuất mới?",
                  }
                : path.endsWith("/study-sets") && req.method() === "POST"
                  ? { id: "newset", subject_id: "s1" }
                  : [];
      if (path.endsWith("/study-sets") && req.method() === "POST") saved = true;
      return route.fulfill({ headers, json });
    });
    await page.goto("/lecturer/question-bank");
    const main = page.locator("main");
    await expect(main.getByText(generated(1, "apply").question)).toBeVisible();
    await main.getByRole("checkbox").check();
    await main.getByText("Nhập câu hỏi từ Excel").click();
    await expect(main.getByText("Tải mẫu Excel")).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await page.screenshot({
      path: test.info().outputPath("bank-" + width + ".png"),
    });
    await page.goto("/lecturer/study-sets/new");
    await main.getByRole("button", { name: "Ngân hàng câu hỏi" }).click();
    await main.getByRole("checkbox", { name: /Giao thức/ }).check();
    await main.getByRole("button", { name: /Thêm vào đề/ }).click();
    await main.getByRole("button", { name: "Ngân hàng câu hỏi" }).click();
    await main.getByRole("button", { name: /^Sửa/ }).first().click();
    await main.getByRole("button", { name: "AI viết lại câu này" }).click();
    await expect(main.getByText("Câu đề xuất mới?")).toBeVisible();
    await main.getByRole("button", { name: "Dùng đề xuất" }).click();
    await expect(main.getByLabel("Nội dung câu hỏi")).toHaveValue(
      "Câu đề xuất mới?",
    );
    expect(saved).toBe(false);
  });
}
