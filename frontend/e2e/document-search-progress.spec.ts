import { origin } from "./origin";
/** Synthetic browser acceptance only: real PDF.js/PNG readers, intercepted read-only API. */
import { expect, test, type Locator, type Page } from "@playwright/test";
import { mkdir, readFile } from "node:fs/promises";
import type { Document, NativeWordPage, User } from "../src/types/domain";
import { textPdf } from "./pdfFixture";
const stamp = "2026-11-01T00:00:00Z";
const id = (n: number) =>
  `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const firstUser: User = {
  id: id(1),
  full_name: "Người đọc kiểm thử",
  email: "reader@example.test",
  role: "ADMIN",
  is_active: true,
  created_at: stamp,
  updated_at: stamp,
};
const pdfId = id(100),
  wordId = id(101),
  pdfName = "PDF kiểm thử tìm kiếm và vị trí đọc.pdf",
  wordName = "Word kiểm thử vị trí trích xuất.docx";
const assets = JSON.parse(
  await readFile(
    new URL("./fixtures/native-word-pages.json", import.meta.url),
    "utf8",
  ),
) as { pages: (NativeWordPage & { file: string })[] };
const images = await Promise.all(
  assets.pages.map((item) =>
    readFile(new URL(`./fixtures/${item.file}`, import.meta.url)),
  ),
);
const proof = new URL(
  "../../docs/verification/master-upgrade-2026-11-04/viewer/",
  import.meta.url,
);
const excerpt = "Database evidence on the second page.";
async function fixture(page: Page) {
  let actor = { ...firstUser },
    version = "first";
  const reads: string[] = [],
    unexpected: string[] = [],
    mutations: string[] = [];
  // The PDF metadata IDs deliberately stay identical while original bytes change.
  const bytes = () =>
    Buffer.from(
      textPdf([
        "Synthetic database introduction.",
        excerpt,
        "",
        `Database evidence near the end. ${version}.`,
      ])
        .toString("binary")
        .replace(
          "/Root 1 0 R",
          "/Root 1 0 R /ID [<abababababababababababababababab><abababababababababababababababab>]",
        ),
      "binary",
    );
  const doc = (documentId: string): Document => ({
    id: documentId,
    uploader_id: firstUser.id,
    uploader: firstUser,
    subject_id: null,
    file_name: documentId === wordId ? wordName : pdfName,
    mime_type:
      documentId === wordId
        ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        : "application/pdf",
    file_size: documentId === wordId ? 1000 : bytes().length,
    visibility: "PUBLIC",
    processing_status: "READY",
    created_at: stamp,
    updated_at: stamp,
  });
  const conversation = {
    id: "search-source",
    user_id: firstUser.id,
    title: "Nguồn kiểm thử",
    scope: "DOCUMENT",
    document_id: pdfId,
    subject_id: null,
    created_at: stamp,
    updated_at: stamp,
  };
  const source = {
    id: "source",
    document_id: pdfId,
    document_chunk_id: "evidence",
    chunk_id: "evidence",
    document_name: pdfName,
    page_number: 2,
    score: 0.8,
    rank: 1,
    text: excerpt,
  };
  await page.addInitScript(() =>
    sessionStorage.setItem(
      "smart-learning-rag.access-token",
      "synthetic-viewer-session",
    ),
  );
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    unexpected.push(`External ${url.origin}${url.pathname}`);
    return route.abort();
  });
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request(),
      url = new URL(request.url()),
      path = url.pathname.replace(/^\/api\/v1/, "");
    const headers = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "authorization,content-type",
      "access-control-expose-headers": "X-Total-Count",
    };
    const json = (body: unknown) => route.fulfill({ headers, json: body });
    const collection = (rows: unknown[]) =>
      route.fulfill({
        headers: { ...headers, "X-Total-Count": String(rows.length) },
        json: rows,
      });
    if (request.method() === "OPTIONS")
      return route.fulfill({ headers, status: 204 });
    if (request.method() !== "GET") {
      mutations.push(`${request.method()} ${path}`);
      return route.fulfill({
        headers,
        status: 405,
        json: { detail: "Read-only fixture" },
      });
    }
    if (path === "/study-sets") return json([]);
    if (path === "/auth/me") return json(actor);
    if (["/subjects", "/majors", "/documents/private-owners"].includes(path))
      return collection([]);
    if (path === "/users") return collection([actor]);
    if (path === "/documents") return collection([doc(pdfId), doc(wordId)]);
    if (path === `/documents/${pdfId}` || path === `/documents/${wordId}`)
      return json(doc(path.split("/").at(-1)!));
    if (path === `/documents/${pdfId}/file`) {
      reads.push(path);
      return route.fulfill({
        headers,
        contentType: "application/pdf",
        body: bytes(),
      });
    }
    if (path === `/documents/${wordId}/content`) {
      reads.push(path);
      return json({
        document_id: wordId,
        document_name: wordName,
        location_type: "SEGMENT",
        fidelity: "EXTRACTED_TEXT",
        physical_page_numbers_available: false,
        content_sha256: "d".repeat(64),
        segments: [
          { segment_number: 1, text: "Giới thiệu tiếng Việt." },
          {
            segment_number: 7,
            text: "A database stores structured information.",
          },
          {
            segment_number: 12,
            text: "DATABASE có thể được gọi là cơ sở dữ liệu.",
          },
        ],
      });
    }
    if (path === `/documents/${wordId}/preview`)
      return json({
        document_id: wordId,
        document_name: wordName,
        preview_id: "e".repeat(64),
        renderer: "LIBREOFFICE",
        original_layout_verified: false,
        page_count: assets.pages.length,
        pages: assets.pages.map(
          ({ page_number, width, height, pixel_width, pixel_height }) => ({
            page_number,
            width,
            height,
            pixel_width,
            pixel_height,
          }),
        ),
      });
    if (path.startsWith(`/documents/${wordId}/preview/pages/`)) {
      const number = Number(path.split("/").at(-1));
      expect(url.searchParams.get("preview_id")).toBe("e".repeat(64));
      return route.fulfill({
        headers,
        contentType: "image/png",
        body: images[number - 1],
      });
    }
    if (path === "/conversations") return collection([conversation]);
    if (path === "/conversations/search-source")
      return json({
        ...conversation,
        messages: [
          {
            id: "answer",
            conversation_id: conversation.id,
            role: "ASSISTANT",
            content: "Database evidence. [Nguồn](source:evidence)",
            sources: [source],
            evidence_status: "CITED",
            created_at: stamp,
          },
        ],
      });
    if (path === "/conversations/search-source/messages") return json([]);
    if (path === "/usage/me") return json({});
    if (path === "/notebook/saved") return json({});
    // Library header counts; not what this spec checks.
    if (path === "/documents/status-counts")
      return json({
        total: 0,
        uploaded: 0,
        processing: 0,
        ready: 0,
        failed: 0,
      });
    unexpected.push(`Unknown GET ${path}`);
    return route.fulfill({
      headers,
      status: 501,
      json: { detail: "Unexpected fixture API" },
    });
  });
  return {
    reads,
    unexpected,
    mutations,
    changeVersion: () => {
      version = "second";
    },
    changeActor: (userId: string, role: User["role"] = "ADMIN") => {
      actor = { ...actor, id: userId, role };
    },
  };
}
async function control(
  page: Page,
  surface: Locator,
  name: string,
  role: "button" | "spinbutton" = "button",
) {
  await expect(surface.locator(".document-viewer-toolbar")).toBeVisible();
  const direct = surface.getByRole(role, { name, exact: true });
  if (await direct.isVisible()) return direct;
  const menu = page.locator(".document-viewer-tools-menu");
  if (!(await menu.isVisible()))
    await surface
      .getByRole("button", { name: "Công cụ xem tài liệu", exact: true })
      .click();
  const result = menu.getByRole(role, { name, exact: true });
  await expect(result).toBeVisible();
  return result;
}
async function closeTools(page: Page) {
  const menu = page.locator(".document-viewer-tools-menu");
  if (await menu.isVisible())
    await menu
      .getByRole("button", { name: "Đóng công cụ xem tài liệu", exact: true })
      .click();
  await expect(menu).toHaveCount(0);
}
async function openOriginal(page: Page, name = pdfName) {
  await page.getByRole("button", { name, exact: true }).click();
  const surface = page.getByRole("dialog", { name, exact: true });
  await surface.getByRole("tab", { name: "Nội dung gốc", exact: true }).click();
  await expect(
    await control(
      page,
      surface,
      `Phóng to ${name === wordName ? "Word" : "PDF"}`,
    ),
  ).toBeEnabled();
  await closeTools(page);
  return surface;
}
async function expectPage(
  page: Page,
  surface: Locator,
  number: number,
  type = "PDF",
) {
  await expect(
    await control(page, surface, `Trang ${type}`, "spinbutton"),
  ).toHaveValue(String(number));
  await closeTools(page);
}
async function searchFor(page: Page, surface: Locator, query: string) {
  await (await control(page, surface, "Tìm trong tài liệu")).click();
  const input = surface.getByRole("searchbox", {
    name: "Từ khóa trong tài liệu",
    exact: true,
  });
  await expect(input).toBeFocused();
  await input.fill(query);
  return input;
}
async function memoryPanel(page: Page, surface: Locator) {
  await (await control(page, surface, "Vị trí đọc trên thiết bị")).click();
  const panel = surface.getByRole("region", {
    name: "Vị trí đọc trên thiết bị",
    exact: true,
  });
  await expect(panel).toBeVisible();
  return panel;
}
async function contained(page: Page, surface: Locator) {
  await expect
    .poll(() =>
      page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
    )
    .toBeLessThanOrEqual(1);
  const header = surface.locator(".document-viewer-header"),
    bounds = (await header.boundingBox())!;
  for (const button of await header.getByRole("button").all()) {
    if (!(await button.isVisible())) continue;
    const box = (await button.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(bounds.x - 1);
    expect(box.x + box.width).toBeLessThanOrEqual(bounds.x + bounds.width + 1);
  }
}
for (const width of [1440, 820, 390]) {
  test(`real PDF text search and device-local resume at ${width}px`, async ({
    page,
  }) => {
    test.setTimeout(60000);
    await page.setViewportSize({ width, height: 1000 });
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const api = await fixture(page);
    await page.goto("/admin/documents");
    let surface = await openOriginal(page);
    await control(page, surface, "Phóng to PDF");
    // PDFs open fitted to the whole page, so the percentage depends on the reader size.
    await expect(page.getByLabel("Tỷ lệ PDF", { exact: true })).toHaveText(
      /^\d+%$/,
    );
    await closeTools(page);
    await surface.locator(".pdf-page-scroll").focus();
    await page.keyboard.press(width === 820 ? "Meta+f" : "Control+f");
    const searchInput = surface.getByRole("searchbox", {
      name: "Từ khóa trong tài liệu",
      exact: true,
    });
    await expect(searchInput).toBeFocused();
    await searchInput.fill("database");
    await expect(
      surface.getByText("1 / 3 · Trang 1", { exact: true }),
    ).toBeVisible();
    await expect(
      surface.getByText(/1 trang không có lớp văn bản/),
    ).toBeVisible();
    await expect(
      surface.locator(".pdf-search-highlight.is-current").first(),
    ).toBeVisible();
    await surface
      .getByRole("button", { name: "Kết quả tìm kiếm tiếp theo" })
      .click();
    await expect(
      surface.getByText("2 / 3 · Trang 2", { exact: true }),
    ).toBeVisible();
    await surface
      .getByRole("button", { name: "Kết quả tìm kiếm tiếp theo" })
      .click();
    await expect(
      surface.getByText("3 / 3 · Trang 4", { exact: true }),
    ).toBeVisible();
    await surface
      .getByRole("button", { name: "Kết quả tìm kiếm trước" })
      .click();
    await expect(
      surface.getByText("2 / 3 · Trang 2", { exact: true }),
    ).toBeVisible();
    // Wrapping a single result is a deliberate navigation request, even though its ID stays the same.
    await surface.getByRole("searchbox").fill("near the end");
    await expect(
      surface.getByText("1 / 1 · Trang 4", { exact: true }),
    ).toBeVisible();
    const scroller = surface.locator(".pdf-page-scroll");
    await scroller.evaluate((node) => {
      node.scrollTop = Math.max(0, node.scrollTop - 250);
    });
    await surface
      .getByRole("button", { name: "Kết quả tìm kiếm tiếp theo" })
      .click();
    await expect
      .poll(async () => {
        const area = await scroller.boundingBox(),
          hit = await surface
            .locator(".pdf-search-highlight.is-current")
            .first()
            .boundingBox();
        if (!area || !hit) return false;
        // The current hit must be fully visible in the reader and not hidden behind
        // the floating search panel. (A fitted last page cannot scroll it to the centre.)
        const panel = await surface
          .getByRole("searchbox")
          .locator("xpath=ancestor::*[contains(@class,'search')][1]")
          .boundingBox();
        const top = Math.max(area.y, panel ? panel.y + panel.height : area.y);
        return (
          hit.y >= top - 1 && hit.y + hit.height <= area.y + area.height + 1
        );
      })
      .toBe(true);
    await contained(page, surface);
    await mkdir(proof, { recursive: true });
    await surface.screenshot({
      path: new URL(`synthetic-pdf-search-${width}.png`, proof).pathname,
    });
    const foundScroll = await scroller.evaluate((node) => node.scrollTop);
    await page.keyboard.press("Escape");
    await expect(surface.getByRole("searchbox")).toHaveCount(0);
    await expect(surface).toBeVisible();
    await expect
      .poll(() => scroller.evaluate((node) => node.scrollTop))
      .toBe(foundScroll);
    expect(await page.evaluate(() => localStorage.length)).toBe(0);
    await (await control(page, surface, "Trang PDF", "spinbutton")).fill("4");
    await closeTools(page);
    let memory = await memoryPanel(page, surface);
    await memory
      .getByRole("checkbox", { name: "Ghi nhớ vị trí đọc trên thiết bị này" })
      .check();
    await expect(memory.getByText(/Trang PDF 4/)).toBeVisible();
    await memory.getByRole("button", { name: "Đóng vị trí đọc" }).click();
    await surface
      .getByRole("button", { name: "Đóng chi tiết tài liệu", exact: true })
      .click();
    surface = await openOriginal(page);
    await expectPage(page, surface, 1);
    memory = await memoryPanel(page, surface);
    await expect(memory.getByText(/Trang PDF 4/)).toBeVisible();
    await memory
      .getByRole("button", { name: "Tiếp tục đọc", exact: true })
      .click();
    await expectPage(page, surface, 4);
    await surface
      .getByRole("button", { name: "Đóng chi tiết tài liệu", exact: true })
      .click();
    api.changeVersion();
    surface = await openOriginal(page);
    memory = await memoryPanel(page, surface);
    await expect(
      memory.getByText("Chưa có vị trí đã lưu cho phiên bản này.", {
        exact: true,
      }),
    ).toBeVisible();
    await surface
      .getByRole("button", { name: "Đóng chi tiết tài liệu", exact: true })
      .click();
    api.changeActor(id(2));
    await page.reload();
    surface = await openOriginal(page);
    memory = await memoryPanel(page, surface);
    await expect(
      memory.getByRole("checkbox", {
        name: "Ghi nhớ vị trí đọc trên thiết bị này",
      }),
    ).not.toBeChecked();
    await expect(
      memory.getByText("Chưa có vị trí đã lưu cho phiên bản này.", {
        exact: true,
      }),
    ).toBeVisible();
    expect(api.mutations).toEqual([]);
    expect(api.unexpected).toEqual([]);
    expect(errors).toEqual([]);
  });
}
for (const width of [1440, 820, 390]) {
  test(`native Word searches real segments without inventing PNG page mapping at ${width}px`, async ({
    page,
  }) => {
    test.setTimeout(60000);
    await page.setViewportSize({ width, height: 1000 });
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const api = await fixture(page);
    await page.goto("/admin/documents");
    const surface = await openOriginal(page, wordName);
    await expectPage(page, surface, 1, "Word");
    await searchFor(page, surface, "database");
    await expect(
      surface.getByText("1 / 2 · Đoạn trích 7", { exact: true }),
    ).toBeVisible();
    await surface
      .getByRole("button", { name: "Kết quả tìm kiếm tiếp theo" })
      .click();
    await expect(
      surface.getByText("2 / 2 · Đoạn trích 12", { exact: true }),
    ).toBeVisible();
    await expect(
      surface.getByText(/chưa được ánh xạ với các trang ảnh Word/),
    ).toBeVisible();
    await expect(
      surface.locator(".document-search-snippets mark").first(),
    ).toBeVisible();
    await surface
      .getByRole("button", { name: "Đóng tìm kiếm tài liệu" })
      .click();
    await expectPage(page, surface, 1, "Word");
    expect(api.reads.filter((path) => path.endsWith("/content"))).toHaveLength(
      1,
    );
    await contained(page, surface);
    await (await control(page, surface, "Trang Word", "spinbutton")).fill("2");
    await closeTools(page);
    let wordMemory = await memoryPanel(page, surface);
    await wordMemory
      .getByRole("checkbox", { name: "Ghi nhớ vị trí đọc trên thiết bị này" })
      .check();
    await expect(
      wordMemory.getByText(/Trang dựng bằng LibreOffice 2/),
    ).toBeVisible();
    await wordMemory.getByRole("button", { name: "Đóng vị trí đọc" }).click();
    await surface
      .getByRole("button", { name: "Đóng chi tiết tài liệu", exact: true })
      .click();
    await openOriginal(page, wordName);
    await expectPage(page, surface, 1, "Word");
    wordMemory = await memoryPanel(page, surface);
    await expect(
      wordMemory.getByText(/Trang dựng bằng LibreOffice 2/),
    ).toBeVisible();
    await wordMemory
      .getByRole("button", { name: "Tiếp tục đọc", exact: true })
      .click();
    await expectPage(page, surface, 2, "Word");
    await (await control(page, surface, "Mở rộng khung tài liệu")).click();
    await control(page, surface, "Phóng to Word");
    await expect(page.getByLabel("Tỷ lệ Word", { exact: true })).toHaveText(
      "100%",
    );
    await closeTools(page);
    await searchFor(page, surface, "cơ sở dữ liệu");
    await expect(
      surface.getByText("1 / 1 · Đoạn trích 12", { exact: true }),
    ).toBeVisible();
    await mkdir(proof, { recursive: true });
    await surface.screenshot({
      path: new URL(`synthetic-word-search-${width}.png`, proof).pathname,
    });
    expect(api.mutations).toEqual([]);
    expect(api.unexpected).toEqual([]);
    expect(errors).toEqual([]);
  });
}
test("a PDF citation keeps its real target instead of restoring a different saved page", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const api = await fixture(page);
  await page.goto("/admin/documents");
  let surface = await openOriginal(page);
  await (await control(page, surface, "Trang PDF", "spinbutton")).fill("4");
  let memory = await memoryPanel(page, surface);
  await memory.getByRole("checkbox").check();
  await expect(memory.getByText(/Trang PDF 4/)).toBeVisible();
  await surface
    .getByRole("button", { name: "Đóng chi tiết tài liệu", exact: true })
    .click();
  api.changeActor(firstUser.id, "STUDENT");
  await page.goto("/student/conversations/search-source");
  await page
    .getByRole("button", { name: `Xem nguồn ${pdfName}, trang 2`, exact: true })
    .click();
  surface = page.getByRole("complementary", { name: "Đối chiếu nguồn PDF" });
  await expectPage(page, surface, 2);
  memory = await memoryPanel(page, surface);
  await expect(memory.getByText(/vị trí trích dẫn được ưu tiên/)).toBeVisible();
  await expect(
    memory.getByRole("button", { name: "Tiếp tục đọc", exact: true }),
  ).toBeDisabled();
  expect(api.mutations).toEqual([]);
  expect(api.unexpected).toEqual([]);
});
