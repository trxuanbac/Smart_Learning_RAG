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
    if (path === "/notebook/saved") return route.fulfill({ headers, json: {} });
    throw new Error(`Unexpected bilingual fixture read: ${path}`);
  });
  await page.goto(`/student/conversations/${conversation.id}`);
  await expect(
    page.getByRole("textbox", { name: "Câu hỏi của bạn" }),
  ).toBeVisible();
  return { posts, release: () => release?.() };
}

// The VI/EN button in the top bar switches both the interface and the answer
// language in one click, so controls are located by their Vietnamese or
// English names.
const bilingual = (vi: string, en: string) => new RegExp(`^(${vi}|${en})$`);
const languageButton = (page: Page) =>
  page.getByRole("button", {
    name: bilingual("Đổi ngôn ngữ", "Change language"),
  });
const question = (page: Page) =>
  page.getByRole("textbox", {
    name: bilingual("Câu hỏi của bạn", "Your question"),
  });
const sendButton = (page: Page) =>
  page.getByRole("button", { name: bilingual("Gửi câu hỏi", "Send question") });
async function chooseLanguage(page: Page, language: "vi" | "en") {
  const current = await languageButton(page).getAttribute("title");
  const target = language === "en" ? "(English)" : "(Tiếng Việt)";
  if (!current?.endsWith(target)) await languageButton(page).click();
  await expectLanguage(page, language);
}
async function expectLanguage(page: Page, language: "vi" | "en") {
  await expect(languageButton(page)).toHaveAttribute(
    "title",
    language === "en" ? /\(English\)$/ : /\(Tiếng Việt\)$/,
  );
}

for (const width of [1440, 390]) {
  test(`chooses Vietnamese or English independently of the source and question at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 1000 });
    const api = await fixture(page);
    await expectLanguage(page, "vi");
    await question(page).fill("What is a primary key?");
    await sendButton(page).click();
    await expect(page.locator(".message-assistant")).toContainText(
      "Khóa chính xác định duy nhất mỗi hàng.",
    );
    expect(api.posts).toEqual([{ content: "What is a primary key?" }]);
    await chooseLanguage(page, "en");
    expect(api.posts).toHaveLength(1);
    await expect(page.locator(".message-assistant")).toContainText(
      "Khóa chính xác định duy nhất mỗi hàng.",
    );
    await question(page).fill("Giải thích khóa chính trong tài liệu.");
    await sendButton(page).click();
    await expect(page.locator(".message-assistant")).toHaveCount(2);
    await expect(page.locator(".message-assistant").last()).toContainText(
      "A primary key uniquely identifies each row.",
    );
    expect(api.posts[1]).toEqual({
      content: "Giải thích khóa chính trong tài liệu.",
      answer_language: "en",
    });
    await page
      .getByText(bilingual("Xem đoạn tham chiếu", "Show excerpt"))
      .last()
      .click();
    await expect(
      page.getByText(evidence, { exact: true }).last(),
    ).toBeVisible();
    await expect(page.locator(".source-card").last()).toContainText(
      "Database Systems.pdf",
    );
    await page.screenshot({
      path: `test-results/answer-language-${width}.png`,
      fullPage: true,
    });
    await chooseLanguage(page, "vi");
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
    await chooseLanguage(page, "en");
    await page
      .getByRole("button", {
        name: bilingual("Tóm tắt tài liệu", "Summarize document"),
      })
      .click();
    await expect(languageButton(page)).toBeEnabled();
    expect(api.posts[0]).toEqual({
      content: "Tóm tắt nội dung chính của tài liệu.",
      answer_language: "en",
    });
    await page
      .getByRole("button", {
        name: bilingual("Chọn phạm vi để tóm tắt", "Summarize range"),
      })
      .click();
    // "From"/"To" inputs (their labels are translated with the interface).
    const range = page.locator(".summary-range input[type=number]");
    await range.nth(0).fill("2");
    await range.nth(1).fill("4");
    await page.screenshot({
      path: `test-results/answer-language-summary-${width}.png`,
      fullPage: true,
    });
    await page
      .getByRole("button", {
        name: bilingual(
          "Tóm tắt các vị trí đã chọn",
          "Summarize selected range",
        ),
      })
      .click();
    await expect(languageButton(page)).toBeEnabled();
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
  await chooseLanguage(page, "en");
  await question(page).fill("Explain the primary key.");
  await sendButton(page).click();
  await expect.poll(() => api.posts.length).toBe(1);
  await expect(languageButton(page)).toBeDisabled();
  await expectLanguage(page, "en");
  await expect(
    page.getByRole("button", {
      name: bilingual("Dừng trả lời", "Stop generating"),
    }),
  ).toBeVisible();
  await page.screenshot({
    path: "test-results/answer-language-pending-390.png",
    fullPage: true,
  });
  api.release();
  await expect(languageButton(page)).toBeEnabled();
  expect(api.posts).toHaveLength(1);
});
