/** Synthetic bilingual UI fixtures only: no PDF upload, provider or research run. */
import { expect, test, type Page } from "@playwright/test";
import type { AnswerLanguage, Message } from "../src/types/domain";

const conversation = {
  id: "english-document-fixture",
  user_id: "student",
  title: "Database Systems — tài liệu tiếng Anh",
  scope: "DOCUMENT",
  subject_id: null,
  document_id: "english-pdf",
  created_at: "",
  updated_at: "",
};
const evidence =
  "A primary key uniquely identifies each row in a database table.";

async function fixture(page: Page, holdReply = false) {
  const posts: { content: string; answer_language?: AnswerLanguage }[] = [];
  const messages: Message[] = [];
  let release: (() => void) | undefined;
  await page.addInitScript(() =>
    sessionStorage.setItem("smart-learning-rag.access-token", "fixture-token"),
  );
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace("/api/v1", "");
    const headers = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "authorization,content-type,accept",
      "access-control-allow-methods": "GET,POST,OPTIONS",
    };
    if (request.method() === "OPTIONS")
      return route.fulfill({ status: 204, headers });
    if (path === `/conversations/${conversation.id}/messages`) {
      expect(request.method()).toBe("POST");
      const body = request.postDataJSON() as (typeof posts)[number];
      posts.push(body);
      const sequence = posts.length;
      if (holdReply)
        await new Promise<void>((resolve) => {
          release = resolve;
        });
      const user_message: Message = {
        id: `question-${sequence}`,
        conversation_id: conversation.id,
        role: "USER",
        content: body.content,
        created_at: "",
        sources: [],
      };
      const assistant_message: Message = {
        ...user_message,
        id: `answer-${sequence}`,
        role: "ASSISTANT",
        content:
          body.answer_language === "en"
            ? "A primary key uniquely identifies each row. [Source](source:english-chunk)."
            : "Khóa chính xác định duy nhất mỗi hàng. [Nguồn](source:english-chunk).",
        evidence_status: "CITED",
        sources: [
          {
            id: `source-${sequence}`,
            document_id: "english-pdf",
            document_chunk_id: null,
            chunk_id: "english-chunk",
            document_name: "Database Systems.pdf",
            page_number: 3,
            score: 0.85,
            rank: 1,
            text: evidence,
          },
        ],
      };
      messages.push(user_message, assistant_message);
      const exchange = { user_message, assistant_message };
      if (body.answer_language === "en") {
        return route.fulfill({
          headers,
          contentType: "text/event-stream",
          body: `event: complete\ndata: ${JSON.stringify(exchange)}\n\n`,
        });
      }
      return route.fulfill({ status: 201, headers, json: exchange });
    }
    if (request.method() !== "GET")
      throw new Error(
        `Unexpected bilingual fixture mutation: ${request.method()} ${path}`,
      );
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
    if (path === `/conversations/${conversation.id}`)
      return route.fulfill({ headers, json: { ...conversation, messages } });
    if (path === "/conversations")
      return route.fulfill({ headers, json: [conversation] });
    throw new Error(`Unexpected bilingual fixture read: ${path}`);
  });
  await page.goto(`/student/conversations/${conversation.id}`);
  await expect(
    page.getByRole("textbox", { name: "Câu hỏi của bạn" }),
  ).toBeVisible();
  return { posts, release: () => release?.() };
}

for (const width of [1440, 390]) {
  test(`chooses Vietnamese or English independently of the source and question at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 1000 });
    const api = await fixture(page);
    const language = page.getByRole("combobox", { name: "Ngôn ngữ trả lời" });
    const question = page.getByRole("textbox", { name: "Câu hỏi của bạn" });
    await expect(language).toHaveValue("vi");
    await question.fill("What is a primary key?");
    await page.getByRole("button", { name: "Gửi câu hỏi" }).click();
    await expect(page.locator(".message-assistant")).toContainText(
      "Khóa chính xác định duy nhất mỗi hàng.",
    );
    expect(api.posts).toEqual([{ content: "What is a primary key?" }]);
    await language.selectOption("en");
    expect(api.posts).toHaveLength(1);
    await expect(page.locator(".message-assistant")).toContainText(
      "Khóa chính xác định duy nhất mỗi hàng.",
    );
    await question.fill("Giải thích khóa chính trong tài liệu.");
    await page.getByRole("button", { name: "Gửi câu hỏi" }).click();
    await expect(page.locator(".message-assistant")).toHaveCount(2);
    await expect(page.locator(".message-assistant").last()).toContainText(
      "A primary key uniquely identifies each row.",
    );
    expect(api.posts[1]).toEqual({
      content: "Giải thích khóa chính trong tài liệu.",
      answer_language: "en",
    });
    await page.getByText("Xem đoạn tham chiếu", { exact: true }).last().click();
    await expect(
      page.getByText(evidence, { exact: true }).last(),
    ).toBeVisible();
    await expect(page.locator(".source-card").last()).toContainText(
      "Database Systems.pdf",
    );
    await expect(page.locator(".source-card").last()).toContainText("Trang 3");
    await page.screenshot({
      path: `test-results/answer-language-${width}.png`,
      fullPage: true,
    });
    await language.selectOption("vi");
    expect(api.posts).toHaveLength(2);
    await expect(page.locator(".message-assistant").last()).toContainText(
      "A primary key uniquely identifies each row.",
    );
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  });

  test(`uses the chosen language for whole-document and page-range summaries at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 1000 });
    const api = await fixture(page);
    const language = page.getByLabel("Ngôn ngữ trả lời");
    await language.selectOption("en");
    await page
      .getByRole("button", { name: "Tóm tắt tài liệu", exact: true })
      .click();
    await expect(language).toBeEnabled();
    expect(api.posts[0]).toEqual({
      content: "Tóm tắt nội dung chính của tài liệu.",
      answer_language: "en",
    });
    await page.getByRole("button", { name: "Chọn phạm vi để tóm tắt" }).click();
    await page.getByLabel("Từ vị trí").fill("2");
    await page.getByLabel("Đến vị trí").fill("4");
    await page.screenshot({
      path: `test-results/answer-language-summary-${width}.png`,
      fullPage: true,
    });
    await page
      .getByRole("button", { name: "Tóm tắt các vị trí đã chọn" })
      .click();
    await expect(language).toBeEnabled();
    expect(api.posts[1]).toEqual({
      content: "Tóm tắt tài liệu từ vị trí 2 đến vị trí 4.",
      answer_language: "en",
    });
    await expect(page.locator(".message-assistant")).toHaveCount(2);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  });
}

test("keeps the selected language fixed while a response is pending", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const api = await fixture(page, true);
  const language = page.getByLabel("Ngôn ngữ trả lời");
  await language.selectOption("en");
  await page
    .getByRole("textbox", { name: "Câu hỏi của bạn" })
    .fill("Explain the primary key.");
  await page.getByRole("button", { name: "Gửi câu hỏi" }).click();
  await expect.poll(() => api.posts.length).toBe(1);
  await expect(language).toBeDisabled();
  await expect(language).toHaveValue("en");
  await expect(
    page.getByRole("button", { name: "Dừng trả lời" }),
  ).toBeVisible();
  await page.screenshot({
    path: "test-results/answer-language-pending-390.png",
    fullPage: true,
  });
  api.release();
  await expect(language).toBeEnabled();
  expect(api.posts).toHaveLength(1);
});
