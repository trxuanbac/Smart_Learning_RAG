/** Synthetic UX fixtures only. Every API request is intercepted locally. */
import { expect, test, type Locator, type Page } from "@playwright/test";
import type {
  ConversationDetail,
  ConversationScope,
  Document,
  Message,
  Subject,
} from "../src/types/domain";
import { chooseOption, openList } from "./choose";

const draftPrefix = "smart-learning-rag.chat-draft.";
const firstId = "draft-one";
const secondId = "draft-two";
const longId = "reader-long";
const suggestions = [
  "Giải thích các khái niệm quan trọng.",
  "So sánh hai khái niệm trong phạm vi đã chọn.",
  "Lập dàn ý ôn tập từ nội dung đã chọn.",
];
const subjects: Subject[] = [
  {
    id: "subject-ai",
    code: "AI101",
    name: "Trí tuệ nhân tạo",
    major_id: "it",
    description: null,
    created_at: "",
    updated_at: "",
  },
  {
    id: "subject-network",
    code: "NET101",
    name: "Mạng máy tính",
    major_id: "it",
    description: null,
    created_at: "",
    updated_at: "",
  },
];
const documents: Document[] = [
  {
    id: "document-ai",
    uploader_id: "lecturer",
    subject_id: "subject-ai",
    file_name: "Giáo trình.pdf",
    mime_type: "application/pdf",
    file_size: 1024,
    visibility: "SUBJECT",
    processing_status: "READY",
    created_at: "",
    updated_at: "",
  },
  {
    id: "document-network",
    uploader_id: "lecturer",
    subject_id: "subject-network",
    file_name: "Giáo trình.pdf",
    mime_type: "application/pdf",
    file_size: 2048,
    visibility: "PUBLIC",
    processing_status: "READY",
    created_at: "",
    updated_at: "",
  },
  {
    id: "document-private",
    uploader_id: "student",
    subject_id: null,
    file_name: "Ghi chú riêng.pdf",
    mime_type: "application/pdf",
    file_size: 512,
    visibility: "PRIVATE",
    processing_status: "READY",
    created_at: "",
    updated_at: "",
  },
];

function longContent(label: string, count: number): string {
  return Array.from(
    { length: count },
    (_, index) =>
      `${label} ${index + 1}. Đây là nội dung kiểm thử giao diện tổng hợp để quan sát vị trí đọc, không phải đáp án hoặc kết quả nghiên cứu. Người học có thể đọc lại và kiểm chứng nguồn khi cần.`,
  ).join("\n\n");
}

function conversation(id: string, title: string): ConversationDetail {
  return {
    id,
    title,
    user_id: "student",
    scope: "SUBJECT",
    subject_id: "subject-ai",
    document_id: null,
    created_at: "",
    updated_at: "",
    messages: [],
  };
}

async function fixture(
  page: Page,
  options: {
    emptyDocuments?: boolean;
    holdReplies?: boolean;
    longReplies?: boolean;
  } = {},
) {
  const conversations = new Map([
    [firstId, conversation(firstId, "Ôn tập AI — kiểm thử")],
    [secondId, conversation(secondId, "Ôn tập mạng — kiểm thử")],
    [longId, conversation(longId, "Đọc tài liệu dài — kiểm thử")],
  ]);
  conversations.get(longId)!.messages = [
    {
      id: "long-user",
      conversation_id: longId,
      role: "USER",
      content: "Giải thích các nội dung trong tài liệu kiểm thử.",
      sources: [],
      created_at: "",
    },
    {
      id: "long-answer",
      conversation_id: longId,
      role: "ASSISTANT",
      content: longContent("Đoạn kiểm thử", 22),
      sources: [
        {
          id: "source-long",
          document_id: "document-ai",
          document_chunk_id: null,
          chunk_id: "chunk-long",
          document_name: "Tài liệu kiểm thử giao diện.pdf",
          page_number: 3,
          rank: 1,
          score: 0.8,
          text: longContent("Đoạn tham chiếu kiểm thử", 12),
        },
      ],
      evidence_status: "RETRIEVED_ONLY",
      created_at: "",
    },
  ];
  const messagePosts: string[] = [];
  const creations: Record<string, unknown>[] = [];
  const unexpectedMutations: string[] = [];
  const waitingReplies: Array<() => void> = [];
  let replyNumber = 0;

  await page.addInitScript(() => {
    // Reload preserves the same tab/session. Logging out must not re-seed it.
    if (!sessionStorage.getItem("chat-usability-fixture-seeded")) {
      sessionStorage.setItem("chat-usability-fixture-seeded", "yes");
      sessionStorage.setItem(
        "smart-learning-rag.access-token",
        "fixture-token",
      );
    }
  });
  page.on("close", () => {
    waitingReplies.splice(0).forEach((release) => release());
  });
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace("/api/v1", "");
    const headers = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "authorization,content-type,accept",
      "access-control-allow-methods": "GET,POST,OPTIONS",
      "access-control-expose-headers": "X-Total-Count",
    };
    if (request.method() === "OPTIONS")
      return route.fulfill({ status: 204, headers });
    if (request.method() === "POST" && path === "/auth/logout") {
      expect(request.headers()["authorization"]).toBe("Bearer fixture-token");
      return route.fulfill({ status: 204, headers });
    }
    const messageMatch = /^\/conversations\/([^/]+)\/messages$/.exec(path);
    if (request.method() === "POST" && messageMatch) {
      const id = messageMatch[1];
      const { content } = request.postDataJSON() as { content: string };
      messagePosts.push(content);
      if (options.holdReplies)
        await new Promise<void>((resolve) => waitingReplies.push(resolve));
      replyNumber += 1;
      const user_message: Message = {
        id: `sent-user-${replyNumber}`,
        conversation_id: id,
        role: "USER",
        content,
        sources: [],
        created_at: "",
      };
      const assistant_message: Message = {
        id: `sent-answer-${replyNumber}`,
        conversation_id: id,
        role: "ASSISTANT",
        content: options.longReplies
          ? longContent(`Câu trả lời kiểm thử ${replyNumber}`, 18)
          : "Đã nhận câu hỏi trong bộ kiểm thử giao diện.",
        sources: [],
        evidence_status: "NO_SOURCES",
        created_at: "",
      };
      conversations.get(id)!.messages.push(user_message, assistant_message);
      return route.fulfill({
        status: 201,
        headers,
        json: { user_message, assistant_message },
      });
    }
    if (request.method() === "POST" && path === "/conversations") {
      const body = request.postDataJSON() as Record<string, unknown>;
      creations.push(body);
      const item = {
        ...conversation("created-fixture", String(body.title)),
        scope: body.scope as ConversationScope,
        subject_id:
          typeof body.subject_id === "string" ? body.subject_id : null,
        document_id:
          typeof body.document_id === "string" ? body.document_id : null,
      };
      conversations.set(item.id, item);
      return route.fulfill({ status: 201, headers, json: item });
    }
    if (request.method() !== "GET") {
      unexpectedMutations.push(`${request.method()} ${path}`);
      return route.fulfill({
        status: 500,
        headers,
        json: { detail: "Unexpected fixture mutation" },
      });
    }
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
    if (path === "/auth/google/config")
      return route.fulfill({
        headers,
        json: { enabled: false, client_id: null, nonce: null },
      });
    if (path === "/auth/recovery/config")
      return route.fulfill({ headers, json: { enabled: false } });
    if (path.startsWith("/conversations/")) {
      const item = conversations.get(path.split("/")[2]);
      return route.fulfill({
        status: item ? 200 : 404,
        headers,
        json: item ?? { detail: "Unknown fixture conversation" },
      });
    }
    let rows: unknown[] = [];
    if (path === "/conversations") rows = [...conversations.values()];
    else if (path === "/subjects") rows = subjects;
    else if (path === "/documents")
      rows = options.emptyDocuments ? [] : documents;
    const offset = Number(url.searchParams.get("offset") ?? 0);
    const limit = Number(url.searchParams.get("limit") ?? 100);
    return route.fulfill({
      headers: { ...headers, "X-Total-Count": String(rows.length) },
      json: rows.slice(offset, offset + limit),
    });
  });
  return {
    messagePosts,
    creations,
    unexpectedMutations,
    get waitingCount() {
      return waitingReplies.length;
    },
    releaseNext() {
      const release = waitingReplies.shift();
      if (!release) throw new Error("No controlled fixture reply is pending");
      release();
    },
  };
}

async function switchConversation(page: Page, width: number, id: string) {
  if (width < 760) await chooseOption(page.getByLabel("Chuyển hội thoại"), id);
  else
    await page
      .getByRole("navigation", { name: "Danh sách hội thoại" })
      .locator(`a[href="/student/conversations/${id}"]`)
      .click();
  await expect(page).toHaveURL(`/student/conversations/${id}`);
  await expect(
    page.getByRole("textbox", { name: "Câu hỏi của bạn" }),
  ).toBeVisible();
}

async function savedDrafts(page: Page) {
  return page.evaluate(
    (prefix) =>
      Object.entries(sessionStorage).filter(([key]) => key.startsWith(prefix)),
    draftPrefix,
  );
}

async function bottomGap(log: Locator) {
  return log.evaluate(
    (element) =>
      element.scrollHeight - element.clientHeight - element.scrollTop,
  );
}

async function noHorizontalOverflow(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
}

for (const width of [1440, 390]) {
  test(`suggestions edit drafts, drafts survive navigation/reload, sending and logout clear them at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    const api = await fixture(page);
    await page.goto(`/student/conversations/${firstId}`);
    // Phones open on the compact icon rail by default.
    if (width === 390)
      await expect(
        page.getByRole("button", { name: "Mở rộng thanh bên", exact: true }),
      ).toBeVisible();
    const composer = page.getByRole("textbox", { name: "Câu hỏi của bạn" });
    await expect(composer).toHaveValue("");
    await page
      .getByRole("button", { name: suggestions[0], exact: true })
      .click();
    await expect(composer).toHaveValue(suggestions[0]);
    await expect(composer).toBeFocused();
    const ownDraft = "Tôi đang soạn câu hỏi của riêng mình.";
    await composer.fill(ownDraft);
    await page
      .getByRole("button", { name: suggestions[1], exact: true })
      .click();
    await expect(composer).toBeFocused();
    const firstDraft = await composer.inputValue();
    expect(firstDraft.startsWith(ownDraft)).toBe(true);
    expect(firstDraft).toContain(suggestions[1]);
    await page
      .getByRole("button", { name: suggestions[2], exact: true })
      .click();
    await expect(composer).toBeFocused();
    const combined = await composer.inputValue();
    expect(combined).toContain(firstDraft);
    expect(combined).toContain(suggestions[2]);
    expect(api.messagePosts).toEqual([]);

    await switchConversation(page, width, secondId);
    await expect(composer).toHaveValue("");
    const secondDraft = "Bản nháp mạng cần giữ lại.";
    await composer.fill(secondDraft);
    await switchConversation(page, width, firstId);
    await expect(composer).toHaveValue(combined);
    await page.reload();
    await expect(composer).toHaveValue(combined);
    // Phones open on the compact icon rail by default.
    if (width === 390)
      await expect(
        page.getByRole("button", { name: "Mở rộng thanh bên", exact: true }),
      ).toBeVisible();
    await expect.poll(async () => (await savedDrafts(page)).length).toBe(2);
    const drafts = await savedDrafts(page);
    expect(drafts.every(([key]) => key.includes("student"))).toBe(true);
    await noHorizontalOverflow(page);
    await page.screenshot({
      path: `test-results/chat-usability-drafts-${width}.png`,
      fullPage: true,
    });

    await page
      .getByRole("button", { name: "Gửi câu hỏi", exact: true })
      .click();
    await expect(composer).toHaveValue("");
    await expect
      .poll(async () =>
        (await savedDrafts(page)).some(([, value]) => value.includes(ownDraft)),
      )
      .toBe(false);
    expect(api.messagePosts).toEqual([combined]);
    await switchConversation(page, width, secondId);
    await expect(composer).toHaveValue(secondDraft);
    await page
      .getByRole("button", { name: "Mở menu tài khoản", exact: true })
      .click();
    await page
      .getByRole("dialog", { name: "Menu tài khoản", exact: true })
      .getByRole("button", { name: "Đăng xuất", exact: true })
      .click();
    await page
      .getByRole("dialog", { name: "Đăng xuất tài khoản?", exact: true })
      .getByRole("button", { name: "Đăng xuất", exact: true })
      .click();
    await expect(page).toHaveURL("/login");
    expect(await savedDrafts(page)).toEqual([]);
    expect(api.creations).toEqual([]);
    expect(api.unexpectedMutations).toEqual([]);
  });

  test(`source search disambiguates PDFs, preserves source/title and submits only an explicit choice at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    const api = await fixture(page);
    await page.goto("/student/ask");
    // Phones open on the compact icon rail by default.
    if (width === 390)
      await expect(
        page.getByRole("button", { name: "Mở rộng thanh bên", exact: true }),
      ).toBeVisible();
    const scope = page.getByRole("combobox", {
      name: "Phạm vi hỏi đáp",
      exact: true,
    });
    await chooseOption(scope, "DOCUMENT");
    const target = page.getByRole("combobox", {
      name: "Tài liệu sẵn sàng",
      exact: true,
    });
    await expect(
      (await openList(target)).getByRole("option", {
        name: /Giáo trình.pdf.*AI101.*Theo môn học/,
      }),
    ).toHaveCount(1);
    await expect(
      (await openList(target)).getByRole("option", {
        name: /Giáo trình.pdf.*NET101.*Công khai/,
      }),
    ).toHaveCount(1);
    const search = page.getByRole("searchbox", {
      name: "Tìm nguồn hỏi đáp",
      exact: true,
    });
    await search.fill("tri tue");
    await expect(
      (await openList(target)).getByRole("option", { name: /NET101/ }),
    ).toHaveCount(0);
    await chooseOption(target, "document-ai");
    const title = page.getByLabel("Tên hội thoại (không bắt buộc)", {
      exact: true,
    });
    await title.fill("Ôn tập cần giữ tên");
    await search.fill("mang");
    await expect(target).toHaveAttribute("data-value", "document-ai");
    await expect(page.getByText(/Nguồn đã chọn được giữ nguyên/)).toBeVisible();
    await expect(title).toHaveValue("Ôn tập cần giữ tên");
    await search.press("Enter");
    expect(api.creations).toEqual([]);
    await search.fill("khong ton tai");
    await expect(
      page.getByText("Không tìm thấy nguồn phù hợp", { exact: true }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Xóa tìm kiếm", exact: true })
      .click();
    await expect(search).toHaveValue("");
    await expect(target).toHaveAttribute("data-value", "document-ai");
    await chooseOption(scope, "PRIVATE_DOCUMENT");
    await expect(target).toHaveAttribute("data-value", "");
    await expect(title).toHaveValue("Ôn tập cần giữ tên");
    await expect((await openList(target)).getByRole("option")).toHaveCount(2);
    await chooseOption(target, "document-private");
    await noHorizontalOverflow(page);
    await page.screenshot({
      path: `test-results/chat-usability-sources-${width}.png`,
      fullPage: true,
    });
    await page
      .getByRole("button", { name: "Tạo hội thoại", exact: true })
      .click();
    await expect(page).toHaveURL("/student/conversations/created-fixture");
    expect(api.creations).toEqual([
      {
        title: "Ôn tập cần giữ tên",
        scope: "PRIVATE_DOCUMENT",
        document_id: "document-private",
      },
    ]);
    expect(api.messagePosts).toEqual([]);
    expect(api.unexpectedMutations).toEqual([]);
  });

  test(`reading sources pauses scrolling, new content respects reading position and jump resumes following at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    const api = await fixture(page, { holdReplies: true, longReplies: true });
    await page.goto(`/student/conversations/${longId}`);
    // Phones open on the compact icon rail by default.
    if (width === 390)
      await expect(
        page.getByRole("button", { name: "Mở rộng thanh bên", exact: true }),
      ).toBeVisible();
    const log = page.getByRole("log", {
      name: "Nội dung hội thoại",
      exact: true,
    });
    await expect(log).toBeVisible();
    await expect.poll(() => bottomGap(log)).toBeLessThanOrEqual(2);
    const summary = log.locator(".source-card details summary");
    await summary.scrollIntoViewIfNeeded();
    const beforeSource = await log.evaluate((element) => element.scrollTop);
    const pageTop = await page.evaluate(() => scrollY);
    await summary.click();
    await expect(summary.locator("..")).toHaveAttribute("open", "");
    const jump = page.getByRole("button", {
      name: "Xuống tin mới",
      exact: true,
    });
    await expect(jump).toBeVisible();
    expect(
      Math.abs(
        (await log.evaluate((element) => element.scrollTop)) - beforeSource,
      ),
    ).toBeLessThanOrEqual(2);
    expect(await page.evaluate(() => scrollY)).toBe(pageTop);
    await log.hover();
    const beforeWheel = await log.evaluate((element) => element.scrollTop);
    await page.mouse.wheel(0, -260);
    await expect
      .poll(() => log.evaluate((element) => element.scrollTop))
      .toBeLessThan(beforeWheel - 100);
    const readerTop = await log.evaluate((element) => element.scrollTop);
    const composer = page.getByRole("textbox", { name: "Câu hỏi của bạn" });
    await composer.fill("Giữ vị trí tôi đang đọc.");
    await page
      .getByRole("button", { name: "Gửi câu hỏi", exact: true })
      .click();
    await expect.poll(() => api.waitingCount).toBe(1);
    expect(
      Math.abs(
        (await log.evaluate((element) => element.scrollTop)) - readerTop,
      ),
    ).toBeLessThanOrEqual(2);
    api.releaseNext();
    await expect(composer).toBeEnabled();
    await expect(log).toContainText("Câu trả lời kiểm thử 1 18.");
    expect(
      Math.abs(
        (await log.evaluate((element) => element.scrollTop)) - readerTop,
      ),
    ).toBeLessThanOrEqual(2);
    await expect(jump).toBeVisible();
    await noHorizontalOverflow(page);
    await page.screenshot({
      path: `test-results/chat-usability-reader-${width}.png`,
      fullPage: true,
    });
    await jump.click();
    await expect.poll(() => bottomGap(log)).toBeLessThanOrEqual(2);
    await expect(log).toBeFocused();
    await expect(jump).toHaveCount(0);
    await composer.fill("Tiếp tục theo dõi câu trả lời mới.");
    await page
      .getByRole("button", { name: "Gửi câu hỏi", exact: true })
      .click();
    await expect.poll(() => api.waitingCount).toBe(1);
    await expect.poll(() => bottomGap(log)).toBeLessThanOrEqual(2);
    api.releaseNext();
    await expect(log).toContainText("Câu trả lời kiểm thử 2 18.");
    await expect.poll(() => bottomGap(log)).toBeLessThanOrEqual(2);
    expect(api.messagePosts).toEqual([
      "Giữ vị trí tôi đang đọc.",
      "Tiếp tục theo dõi câu trả lời mới.",
    ]);
    expect(api.unexpectedMutations).toEqual([]);
  });

  test(`an empty private library offers a real recovery link without creating a conversation at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    const api = await fixture(page, { emptyDocuments: true });
    await page.goto("/student/ask");
    // Phones open on the compact icon rail by default.
    if (width === 390)
      await expect(
        page.getByRole("button", { name: "Mở rộng thanh bên", exact: true }),
      ).toBeVisible();
    await chooseOption(
      page.getByRole("combobox", { name: "Phạm vi hỏi đáp", exact: true }),
      "PRIVATE_DOCUMENT",
    );
    await expect(
      page.getByText("Chưa có tài liệu phù hợp", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Mở thư viện tài liệu", exact: true }),
    ).toHaveAttribute("href", "/student/personal-documents");
    await expect(
      page.getByRole("button", { name: "Tạo hội thoại", exact: true }),
    ).toBeDisabled();
    await noHorizontalOverflow(page);
    expect(api.creations).toEqual([]);
    expect(api.messagePosts).toEqual([]);
  });
}

test("session expiry purges conversation drafts and preserves unrelated session data", async ({
  page,
}) => {
  const api = await fixture(page);
  await page.goto(`/student/conversations/${firstId}`);
  await page
    .getByRole("textbox", { name: "Câu hỏi của bạn" })
    .fill("Bản nháp cần xóa khi phiên hết hạn.");
  await expect.poll(async () => (await savedDrafts(page)).length).toBe(1);
  await page.evaluate(() => {
    sessionStorage.setItem("unrelated-fixture-state", "preserve");
    window.dispatchEvent(new Event("auth:expired"));
  });
  await expect(page).toHaveURL("/login");
  expect(await savedDrafts(page)).toEqual([]);
  expect(
    await page.evaluate(() =>
      sessionStorage.getItem("unrelated-fixture-state"),
    ),
  ).toBe("preserve");
  expect(api.messagePosts).toEqual([]);
  expect(api.creations).toEqual([]);
  expect(api.unexpectedMutations).toEqual([]);
});

test("empty phone chat can reach its heading, every suggestion and help text with either sidebar size", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const api = await fixture(page);
  await page.goto(`/student/conversations/${firstId}`);
  const empty = page.locator(".chat-empty");
  await expect(empty).toBeVisible();
  // Phones open compact; then check the expanded sidebar too.
  for (const compact of [true, false]) {
    if (!compact)
      await page
        .getByRole("button", { name: "Mở rộng thanh bên", exact: true })
        .click();
    await empty.evaluate((element) => {
      element.scrollTop = 0;
    });
    const documentTop = await page.evaluate(() => scrollY);
    const top = await empty.evaluate((element) => ({
      container: element.getBoundingClientRect().top,
      firstChild: element.firstElementChild!.getBoundingClientRect().top,
    }));
    expect(
      top.firstChild,
      `first chat content is reachable with sidebar ${compact ? "compact" : "expanded"}`,
    ).toBeGreaterThanOrEqual(top.container - 1);
    for (const item of [
      empty.getByRole("heading", {
        name: "Bạn muốn tìm hiểu điều gì?",
        exact: true,
      }),
      ...suggestions.map((name) =>
        empty.getByRole("button", { name, exact: true }),
      ),
      empty.getByText("Chọn gợi ý để sửa trong ô nhập trước khi gửi.", {
        exact: true,
      }),
    ]) {
      await item.scrollIntoViewIfNeeded();
      const viewport = await empty.boundingBox();
      const content = await item.boundingBox();
      expect(content!.y).toBeGreaterThanOrEqual(viewport!.y - 1);
      expect(content!.y + content!.height).toBeLessThanOrEqual(
        viewport!.y + viewport!.height + 1,
      );
      expect(await page.evaluate(() => scrollY)).toBe(documentTop);
    }
    await noHorizontalOverflow(page);
    await page.screenshot({
      path: `test-results/chat-usability-empty-phone-${compact ? "compact" : "expanded"}.png`,
      fullPage: true,
    });
  }
  expect(api.messagePosts).toEqual([]);
  expect(api.creations).toEqual([]);
  expect(api.unexpectedMutations).toEqual([]);
});

test("tablet chat keeps conversation context and switching available in a narrow workspace", async ({
  page,
}) => {
  await page.setViewportSize({ width: 768, height: 900 });
  const api = await fixture(page);
  await page.goto(`/student/conversations/${firstId}`);

  const header = page.locator(".chat-header");
  await expect(header.getByRole("heading")).toHaveText("Ôn tập AI — kiểm thử");
  await expect(
    header.getByRole("button", { name: "Trắc nghiệm & Thẻ nhớ" }),
  ).toBeEnabled();
  await expect(
    page.getByRole("navigation", { name: "Danh sách hội thoại" }),
  ).toBeHidden();
  const selector = page.getByLabel("Chuyển hội thoại");
  await expect(selector).toHaveAttribute("data-value", firstId);
  await chooseOption(selector, secondId);
  await expect(header.getByRole("heading")).toHaveText(
    "Ôn tập mạng — kiểm thử",
  );
  await noHorizontalOverflow(page);
  expect(api.messagePosts).toEqual([]);
});
