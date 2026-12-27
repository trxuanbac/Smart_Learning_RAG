/** All API traffic is intercepted. These fixtures never contact an LLM. */
import { expect, test, type Page } from "@playwright/test";

const conversation = {
  id: "stream-fixture",
  user_id: "student",
  title: "Đọc và kiểm chứng tài liệu",
  scope: "PRIVATE_DOCUMENT",
  subject_id: null,
  document_id: null,
  created_at: "",
  updated_at: "",
};
const exchange = {
  user_message: {
    id: "u1",
    conversation_id: conversation.id,
    role: "USER",
    content: "Giải thích khóa chính?",
    sources: [],
    created_at: "",
  },
  assistant_message: {
    id: "a1",
    conversation_id: conversation.id,
    role: "ASSISTANT",
    content: "## Khóa chính\n\nXác định duy nhất mỗi bản ghi.",
    created_at: "",
    evidence_status: "CITED",
    sources: [
      {
        id: "s1",
        document_id: "d1",
        document_chunk_id: null,
        document_name: "Cơ sở dữ liệu.pdf",
        chunk_id: "chunk1",
        page_number: 3,
        score: 0.82,
        rank: 1,
      },
    ],
  },
};
async function setup(
  page: Page,
  mode:
    | "stream"
    | "json"
    | "error"
    | "waiting"
    | "missing-citation"
    | "private-error",
) {
  const posts: string[] = [];
  let release: (() => void) | undefined;
  await page.addInitScript(() =>
    sessionStorage.setItem("smart-learning-rag.access-token", "fixture-token"),
  );
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const headers = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "authorization,content-type,accept",
      "access-control-allow-methods": "GET,POST,OPTIONS",
    };
    if (request.method() === "OPTIONS")
      return route.fulfill({ status: 204, headers });
    if (path.endsWith("/messages")) {
      expect(request.method()).toBe("POST");
      expect(request.headers().accept).toBe("text/event-stream");
      posts.push(request.postDataJSON().content);
      if (mode === "waiting")
        await new Promise<void>((resolve) => {
          release = resolve;
        });
      if (mode === "json" || mode === "waiting")
        return route.fulfill({ status: 201, headers, json: exchange });
      const end =
        mode === "missing-citation"
          ? 'event: error\ndata: {"message":"Language provider omitted required source citations"}\n\n'
          : mode === "private-error"
            ? 'event: error\ndata: {"message":"Private provider debug value should not appear"}\n\n'
            : mode === "error"
              ? 'event: error\ndata: {"message":"Chưa kiểm tra được trích dẫn."}\n\n'
              : `event: complete\ndata: ${JSON.stringify(exchange)}\n\n`;
      return route.fulfill({
        status: 200,
        headers,
        contentType: "text/event-stream",
        body:
          'event: status\ndata: {"stage":"retrieving"}\n\nevent: delta\ndata: {"text":"## Bản tạm [nguồn](source:unknown)"}\n\n' +
          end,
      });
    }
    if (request.method() !== "GET")
      throw new Error(
        `Unexpected fixture mutation: ${request.method()} ${path}`,
      );
    if (path === "/api/v1/study-sets" && request.method() === "GET")
      return route.fulfill({ headers, json: [] });
    if (path.endsWith("/auth/me"))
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
    if (path.endsWith(`/conversations/${conversation.id}`))
      return route.fulfill({
        headers,
        json: { ...conversation, messages: [] },
      });
    if (path.endsWith("/conversations"))
      return route.fulfill({ headers, json: [conversation] });
    if (path.endsWith("/notebook/saved"))
      return route.fulfill({ headers, json: {} });
    throw new Error(`Unexpected fixture API path: ${path}`);
  });
  await page.goto(`/student/conversations/${conversation.id}`);
  await expect(
    page.getByRole("textbox", { name: "Câu hỏi của bạn" }),
  ).toBeVisible();
  return { posts, release: () => release?.() };
}

for (const mode of ["stream", "json"] as const) {
  test(`${mode} completes one persisted exchange with accurate evidence labels on mobile`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const fixture = await setup(page, mode);
    await page
      .getByRole("textbox", { name: "Câu hỏi của bạn" })
      .fill("Giải thích khóa chính?");
    await page.getByRole("button", { name: "Gửi câu hỏi" }).click();
    await expect(
      page.getByRole("heading", { name: "Khóa chính" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Nguồn được trích dẫn" }),
    ).toBeVisible();
    await expect(
      page.getByText(/không tự xác nhận tính đúng đắn/),
    ).toBeVisible();
    await expect(page.locator(".message-user")).toHaveCount(1);
    await expect(page.getByRole("textbox")).toHaveValue("");
    await expect(page.getByText(/Bản tạm/)).toHaveCount(0);
    expect(fixture.posts).toEqual(["Giải thích khóa chính?"]);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  });
}
test("stream errors discard unvalidated output and preserve the retry draft", async ({
  page,
}) => {
  const fixture = await setup(page, "error");
  await page.getByRole("textbox").fill("Giải thích khóa chính?");
  await page.getByRole("button", { name: "Gửi câu hỏi" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Chưa kiểm tra được trích dẫn.",
  );
  await expect(page.getByRole("textbox")).toHaveValue("Giải thích khóa chính?");
  await expect(page.getByRole("button", { name: "Gửi câu hỏi" })).toBeEnabled();
  await expect(page.getByText(/Bản tạm/)).toHaveCount(0);
  await expect(
    page.locator(".message-user, .message-assistant, .source-card"),
  ).toHaveCount(0);
  expect(fixture.posts).toHaveLength(1);
});

for (const mode of ["missing-citation", "private-error"] as const) {
  test(`${mode} displays a safe Vietnamese error and preserves draft on mobile`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const fixture = await setup(page, mode);
    await page
      .getByRole("textbox")
      .fill("Giải thích các khái niệm quan trọng.");
    await page.getByRole("button", { name: "Gửi câu hỏi" }).click();
    await expect(page.getByRole("alert")).toContainText(
      mode === "missing-citation"
        ? "Câu trả lời chưa có trích dẫn nguồn hợp lệ. Vui lòng thử lại."
        : "Câu trả lời chưa hoàn tất. Hãy kiểm tra hội thoại trước khi gửi lại.",
    );
    await expect(page.getByRole("textbox")).toHaveValue(
      "Giải thích các khái niệm quan trọng.",
    );
    await expect(
      page.getByText("Language provider omitted required source citations"),
    ).toHaveCount(0);
    await expect(
      page.getByText("Private provider debug value should not appear"),
    ).toHaveCount(0);
    await expect(
      page.locator(".message-user, .message-assistant, .source-card"),
    ).toHaveCount(0);
    expect(fixture.posts).toHaveLength(1);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: `test-results/citation-${mode}-390.png`,
      fullPage: true,
    });
  });
}
test("stop before headers returns the question to the composer without another POST", async ({
  page,
}) => {
  const fixture = await setup(page, "waiting");
  await page.getByRole("textbox").fill("Giải thích khóa chính?");
  await page.getByRole("button", { name: "Gửi câu hỏi" }).click();
  await expect.poll(() => fixture.posts.length).toBe(1);
  await page.getByRole("button", { name: "Dừng trả lời" }).click();
  await expect(page.getByRole("alert")).toContainText("Đã dừng");
  await expect(page.getByRole("textbox")).toBeEnabled();
  await expect(page.getByRole("textbox")).toHaveValue("Giải thích khóa chính?");
  fixture.release();
  await expect(page.getByRole("heading", { name: "Khóa chính" })).toHaveCount(
    0,
  );
  expect(fixture.posts).toHaveLength(1);
});
