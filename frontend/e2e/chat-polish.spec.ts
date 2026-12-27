/** Local fixtures only: all API requests are intercepted, and mutations fail. */
import { expect, test, type Page } from "@playwright/test";

const conversation = {
  id: "chat-fixture",
  user_id: "student",
  title:
    "Ôn tập cơ sở dữ liệu và các phương pháp tổ chức thông tin trong hệ thống quản lý học tập với tiêu đề dài",
  scope: "PRIVATE_DOCUMENT",
  subject_id: null,
  document_id: null,
  created_at: "",
  updated_at: "",
};

async function mockChat(page: Page, failHistory = false, withSources = false) {
  let historyFails = failHistory;
  const mutations: string[] = [];
  await page.addInitScript(() =>
    sessionStorage.setItem("smart-learning-rag.access-token", "fixture-token"),
  );
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace("/api/v1", "");
    const headers = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "authorization,content-type",
    };
    if (request.method() === "OPTIONS")
      return route.fulfill({ status: 204, headers });
    if (request.method() !== "GET") {
      mutations.push(`${request.method()} ${path}`);
      return route.fulfill({
        status: 500,
        headers,
        json: { detail: "Mutations are disabled in this fixture." },
      });
    }
    if (path === "/study-sets" && request.method() === "GET")
      return route.fulfill({ headers, json: [] });
    if (path === "/auth/me")
      return route.fulfill({
        headers,
        json: {
          id: "student",
          full_name: "Sinh viên kiểm thử",
          email: "fixture@example.test",
          role: "STUDENT",
          is_active: true,
          created_at: "",
          updated_at: "",
        },
      });
    if (path === "/conversations") {
      if (historyFails)
        return route.fulfill({
          status: 503,
          headers,
          json: { detail: "Fixture history unavailable" },
        });
      return route.fulfill({ headers, json: [conversation] });
    }
    if (path === "/conversations/chat-fixture")
      return route.fulfill({
        headers,
        json: {
          ...conversation,
          messages: [
            {
              id: "u1",
              conversation_id: conversation.id,
              role: "USER",
              content: "Khóa chính là gì?",
              created_at: "",
              sources: [],
            },
            {
              id: "a1",
              conversation_id: conversation.id,
              role: "ASSISTANT",
              content:
                "Khóa chính xác định duy nhất mỗi bản ghi trong bảng.\n\nĐối chiếu định nghĩa trong tài liệu trước khi sử dụng.",
              created_at: "",
              sources: withSources
                ? [
                    {
                      id: "source-fixture",
                      document_id: "document-fixture",
                      document_chunk_id: null,
                      chunk_id: null,
                      document_name: "Bài giảng cơ sở dữ liệu.pdf",
                      page_number: 7,
                      score: 0.82,
                      rank: 1,
                      text: "Khóa chính xác định duy nhất mỗi bản ghi trong bảng.",
                    },
                  ]
                : [],
            },
          ],
        },
      });
    return route.fulfill({ headers, json: [] });
  });
  return {
    mutations,
    recoverHistory: () => {
      historyFails = false;
    },
  };
}

for (const width of [1440, 390]) {
  test(`sidebar toggling preserves the chat draft and source inspection at ${width}px`, async ({
    page,
  }) => {
    const height = 844;
    await page.setViewportSize({ width, height });
    const { mutations } = await mockChat(page, false, true);
    await page.goto("/student/conversations/chat-fixture");
    // Phones open on the icon rail: expand first so the toggle is measured.
    if (width <= 1024)
      await page
        .getByRole("button", { name: "Mở rộng thanh bên", exact: true })
        .click();
    const composer = page.getByRole("textbox", { name: "Câu hỏi của bạn" });
    await composer.fill("Giữ câu hỏi đang soạn\nVà dòng thứ hai.");
    const excerpt = page.locator(".source-card details");
    await excerpt.locator("summary").click();
    await expect(excerpt).toHaveAttribute("open", "");
    const chat = page.locator(".chat-workspace");
    const expanded = await chat.boundingBox();

    await page
      .getByRole("button", { name: "Thu gọn thanh bên", exact: true })
      .click();
    await expect(page.locator(".workspace-sidebar")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Mở rộng thanh bên", exact: true }),
    ).toHaveAttribute("aria-expanded", "false");
    await expect(
      page
        .getByRole("navigation", { name: "Điều hướng chính" })
        .getByRole("link", { name: "Hỏi đáp tài liệu", exact: true }),
    ).toBeVisible();
    await expect(composer).toHaveValue(
      "Giữ câu hỏi đang soạn\nVà dòng thứ hai.",
    );
    await expect(excerpt).toHaveAttribute("open", "");
    await expect(
      page.getByRole("log", { name: "Nội dung hội thoại" }),
    ).toContainText("Khóa chính xác định duy nhất");
    // The layout slides with a 200ms transition: measure once it settles.
    if (width === 1440) {
      await expect
        .poll(async () => (await chat.boundingBox())!.width - expanded!.width)
        .toBeGreaterThanOrEqual(170);
    } else {
      // Compact icon navigation gives its freed height to the chat.
      await expect
        .poll(async () => {
          const box = (await chat.boundingBox())!;
          return box.y + box.height;
        })
        .toBeGreaterThanOrEqual(height - 27);
      const collapsed = (await chat.boundingBox())!;
      expect(collapsed.y + collapsed.height).toBeLessThanOrEqual(height - 22);
    }
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: `test-results/icon-sidebar-chat-compact-${width}.png`,
      fullPage: true,
    });

    await page
      .getByRole("button", { name: "Mở rộng thanh bên", exact: true })
      .click();
    await expect(page.locator(".workspace-sidebar")).toBeVisible();
    await expect(composer).toHaveValue(
      "Giữ câu hỏi đang soạn\nVà dòng thứ hai.",
    );
    await expect(excerpt).toHaveAttribute("open", "");
    expect(mutations).toEqual([]);
  });

  test(`chat keeps long content contained and supports keyboard drafts at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 1000 });
    const { mutations } = await mockChat(page, false, true);
    await page.goto("/student/conversations/chat-fixture");
    await expect(
      page.getByRole("log", { name: "Nội dung hội thoại" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", {
        name: "Xem nguồn Bài giảng cơ sở dữ liệu.pdf",
        exact: true,
      }),
    ).toBeVisible();
    if (width === 1440) {
      await expect(
        page.getByText("Có nguồn đối chiếu", { exact: true }),
      ).toBeVisible();
    }
    const composer = page.getByRole("textbox", { name: "Câu hỏi của bạn" });
    await expect(composer).toHaveAccessibleDescription(
      /Phạm vi: Tài liệu riêng.*Shift \+ Enter/s,
    );
    await composer.focus();
    await page.keyboard.type("Bản nháp đầu tiên");
    await page.keyboard.press("Shift+Enter");
    await page.keyboard.type("Dòng tiếp theo");
    await expect(composer).toHaveValue("Bản nháp đầu tiên\nDòng tiếp theo");
    await page.keyboard.press("Tab");
    await expect(
      page.getByRole("button", { name: "Gửi câu hỏi" }),
    ).toBeFocused();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    if (width === 390) {
      await expect(
        page.getByText("Có nguồn đối chiếu", { exact: true }),
      ).toBeHidden();
      await expect(
        page.getByRole("link", { name: "Xem lịch sử hội thoại" }),
      ).toHaveAttribute("href", "/student/conversations");
      await expect(
        page.getByRole("link", { name: "Hội thoại mới", exact: true }).last(),
      ).toBeVisible();
      const send = await page
        .getByRole("button", { name: "Gửi câu hỏi" })
        .boundingBox();
      expect(send!.width).toBeGreaterThanOrEqual(44);
      expect(send!.height).toBeGreaterThanOrEqual(44);
    }
    expect(mutations).toEqual([]);
    await page.screenshot({
      path: `test-results/chat-polish-${width}.png`,
      fullPage: true,
    });
  });
}

test("mobile conversation history exposes retry and recovers without losing a draft", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { mutations, recoverHistory } = await mockChat(page, true);
  await page.goto("/student/conversations/chat-fixture");
  const selector = page.getByLabel("Chuyển hội thoại");
  await expect(selector).toBeDisabled();
  const composer = page.getByRole("textbox", { name: "Câu hỏi của bạn" });
  await composer.fill("Giữ lại câu hỏi đang soạn");
  const mobileHistory = page.locator(".mobile-conversation-toolbar");
  await expect(mobileHistory.getByRole("alert")).toBeVisible();
  recoverHistory();
  await mobileHistory.getByRole("button", { name: "Thử lại" }).click();
  await expect(selector).toBeEnabled();
  await expect(mobileHistory.getByRole("alert")).toHaveCount(0);
  await expect(composer).toHaveValue("Giữ lại câu hỏi đang soạn");
  expect(mutations).toEqual([]);
});

test("a conversation with no saved sources makes no evidence claim", async ({
  page,
}) => {
  await mockChat(page);
  await page.goto("/student/conversations/chat-fixture");
  await expect(
    page.getByRole("log", { name: "Nội dung hội thoại" }),
  ).toBeVisible();
  await expect(
    page.getByText("Có nguồn đối chiếu", { exact: true }),
  ).toHaveCount(0);
});
