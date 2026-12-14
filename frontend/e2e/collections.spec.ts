/** Browser fixtures exercise collection workflows without backend writes or provider calls. */
import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import type { Conversation, Document } from "../src/types/domain";

const literal = "100%_\\";
async function fixture(page: Page) {
  const conversations: Conversation[] = Array.from(
    { length: 22 },
    (_, index) => ({
      id: `c${index}`,
      user_id: "u1",
      title:
        index === 21
          ? `${literal} Ôn tập ${"tài liệu ".repeat(12)}`
          : `Hội thoại ${index + 1}`,
      scope: "SUBJECT",
      subject_id: "s1",
      document_id: null,
      created_at: "2026-10-23",
      updated_at: "2026-10-23",
    }),
  );
  const documents: Document[] = Array.from({ length: 22 }, (_, index) => ({
    id: `d${index}`,
    uploader_id: "u1",
    subject_id: null,
    file_name:
      index === 21
        ? `${literal} ${"Giáo trình ".repeat(12)}.pdf`
        : `Bài học ${index + 1}.pdf`,
    visibility: "PRIVATE",
    processing_status: "READY",
    file_size: 100,
    mime_type: "application/pdf",
    created_at: "2026-10-23",
    updated_at: "2026-10-23",
  }));
  const searches: string[] = [];
  await page.addInitScript(() =>
    sessionStorage.setItem(
      "smart-learning-rag.access-token",
      "collection-browser-fixture",
    ),
  );
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/^\/api\/v1/, "");
    const headers = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "authorization,content-type",
      "access-control-allow-methods": "GET,PATCH,OPTIONS",
      "access-control-expose-headers": "X-Total-Count",
    };
    if (request.method() === "OPTIONS")
      return route.fulfill({ status: 204, headers });
    if (path === "/auth/me")
      return route.fulfill({
        headers,
        json: {
          id: "u1",
          full_name: "Sinh viên kiểm thử",
          email: "fixture@example.test",
          role: "STUDENT",
          is_active: true,
          created_at: "",
          updated_at: "",
        },
      });
    if (path === "/conversations" || path === "/documents") {
      const q = (url.searchParams.get("q") ?? "").toLocaleLowerCase("vi");
      if (q) searches.push(q);
      const rows =
        path === "/conversations"
          ? conversations.filter((item) =>
              item.title.toLocaleLowerCase("vi").includes(q),
            )
          : documents.filter((item) =>
              item.file_name.toLocaleLowerCase("vi").includes(q),
            );
      const offset = Number(url.searchParams.get("offset") ?? 0);
      const limit = Number(url.searchParams.get("limit") ?? 100);
      return route.fulfill({
        headers: { ...headers, "x-total-count": String(rows.length) },
        json: rows.slice(offset, offset + limit),
      });
    }
    if (path.startsWith("/conversations/")) {
      const conversation = conversations.find(
        (item) => path === `/conversations/${item.id}`,
      )!;
      if (request.method() === "PATCH") {
        const data = request.postDataJSON();
        expect(Object.keys(data)).toEqual(["title"]);
        conversation.title = data.title;
        return route.fulfill({ headers, json: conversation });
      }
      return route.fulfill({
        headers,
        json: {
          ...conversation,
          messages: [
            {
              id: "m1",
              conversation_id: conversation.id,
              role: "ASSISTANT",
              content: "Câu trả lời có nguồn.",
              created_at: "2026-10-23",
              sources: [
                {
                  id: "source1",
                  document_id: "d21",
                  document_name: "Giáo trình.pdf",
                  document_chunk_id: "private-chunk",
                  chunk_id: "private-chunk",
                  page_number: 3,
                  score: 0.9,
                  rank: 1,
                  text: "Đoạn trích được phép đọc.",
                },
              ],
            },
          ],
        },
      });
    }
    if (request.method() !== "GET")
      throw new Error(
        `Unexpected collection fixture mutation: ${request.method()} ${path}`,
      );
    return route.fulfill({ headers, json: [] });
  });
  return { searches };
}

for (const width of [1440, 390]) {
  test(`history searches, renames and exports authorized content at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    const state = await fixture(page);
    await page.goto("/student/conversations");
    await expect(page.getByText("1–20 / 22 hội thoại")).toBeVisible();
    await page.getByRole("button", { name: "Sau", exact: true }).click();
    await expect(page.getByText("21–22 / 22 hội thoại")).toBeVisible();
    await page.getByLabel("Tìm hội thoại", { exact: true }).fill(literal);
    await expect(page.getByText("1–1 / 1 hội thoại")).toBeVisible();
    expect(state.searches).toContain(literal);
    await page.getByRole("button", { name: /Thao tác hội thoại/ }).click();
    await page.getByRole("button", { name: "Đổi tên", exact: true }).click();
    await page
      .getByLabel("Tên hội thoại", { exact: true })
      .fill(`${literal} Đã đổi tên`);
    await page.getByRole("button", { name: "Lưu tên", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: `${literal} Đã đổi tên`, exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: /Thao tác hội thoại/ }).click();
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Xuất JSON", exact: true }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).not.toMatch(/[/\\%]$/);
    expect(download.suggestedFilename()).toMatch(/\.json$/);
    const content = await readFile((await download.path())!, "utf8");
    expect(JSON.parse(content).messages[0].sources[0]).toEqual({
      document_name: "Giáo trình.pdf",
      page_number: 3,
      excerpt: "Đoạn trích được phép đọc.",
    });
    expect(content).not.toMatch(/user_id|private-chunk|score|file_path/);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: `test-results/collection-history-${width}.png`,
      fullPage: true,
    });
  });
}

test("document search reaches later server pages and shows total on mobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fixture(page);
  await page.goto("/student/documents");
  await expect(page.getByText("1–20 / 22 tài liệu")).toBeVisible();
  await page.getByRole("button", { name: "Sau", exact: true }).click();
  await expect(page.getByText("21–22 / 22 tài liệu")).toBeVisible();
  await page.getByLabel("Tìm tài liệu", { exact: true }).fill(literal);
  await expect(page.getByText("1–1 / 1 tài liệu")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Hỏi đáp", exact: true }),
  ).toBeEnabled();
  // 390px minus the 56px icon rail leaves ~334px; the name keeps over half.
  expect(
    (await page
      .getByTitle(`${literal} ${"Giáo trình ".repeat(12)}.pdf`, { exact: true })
      .boundingBox())!.width,
  ).toBeGreaterThan(170);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/collection-documents-390.png",
    fullPage: true,
  });
});
