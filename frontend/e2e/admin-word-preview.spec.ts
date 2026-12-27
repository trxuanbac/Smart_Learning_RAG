import { origin } from "./origin";
/** Explicit approximate Word renderer coverage after native-preview failure and user opt-in. All files/APIs are synthetic. */
import { expect, test, type Locator, type Page } from "@playwright/test";
import { tmpdir } from "node:os";
import { mkdir, readFile } from "node:fs/promises";
import type { Document, User } from "../src/types/domain";
import pagination from "../src/test/fixtures/word-pagination-docx.json" with { type: "json" };
import {
  learningDocx,
  wordFixtureEnd,
  wordFixtureText,
  wordFixtureTitle,
  wordUntrustedText,
} from "./wordFixture";

test.use({ viewport: { width: 1440, height: 900 } });

const timestamp = "2026-10-28T10:00:00Z";
const uuid = (number: number) =>
  `10000000-0000-4000-8000-${String(number).padStart(12, "0")}`;
const filename = "Bài học mạng máy tính — tài liệu Word gốc.docx";
const legacyFilename = "Bản thảo mạng máy tính gốc.doc";
const secondTitle = "Tài liệu của người khác — Different owner";
const original = learningDocx();
const secondOriginal = learningDocx(secondTitle);
const legacyOriginal = Buffer.from("Synthetic original legacy DOC bytes");
const mime =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const admin: User = {
  id: uuid(1),
  full_name: "Quản trị viên kiểm thử Word",
  email: "admin-word-preview@example.test",
  role: "ADMIN",
  is_active: true,
  created_at: timestamp,
  updated_at: timestamp,
};
const owners: User[] = [2, 3].map((number) => ({
  ...admin,
  id: uuid(number),
  full_name: `Người tải Word ${number}`,
  email: `owner-word-${number}@example.test`,
  role: "LECTURER",
}));

function createDocument(
  number: number,
  changes: Partial<Document> = {},
): Document {
  return {
    id: uuid(number),
    uploader_id: owners[0].id,
    uploader: owners[0],
    subject_id: null,
    file_name: filename,
    mime_type: mime,
    file_size: original.length,
    visibility: "PUBLIC",
    processing_status: "READY",
    created_at: timestamp,
    updated_at: timestamp,
    ...changes,
  };
}

type State = {
  documents: Document[];
  reads: { path: string; authorization: string | undefined }[];
  mutations: string[];
  unexpected: string[];
  alerts: string[];
  statuses: Map<string, number[]>;
  gates: Map<string, Promise<void>>;
  completed: string[];
  files: Map<string, Buffer>;
};
const fixtures = new WeakMap<Page, State>();

async function fixture(page: Page): Promise<State> {
  const state: State = {
    documents: [
      createDocument(100),
      createDocument(101, {
        uploader_id: owners[1].id,
        uploader: owners[1],
        file_size: secondOriginal.length,
        processing_status: "FAILED",
        processing_error: "Synthetic indexing failure; original stays intact.",
      }),
      createDocument(102, {
        file_name: legacyFilename,
        mime_type: "application/msword",
        file_size: legacyOriginal.length,
      }),
    ],
    reads: [],
    mutations: [],
    unexpected: [],
    alerts: [],
    statuses: new Map(),
    gates: new Map(),
    completed: [],
    files: new Map([
      [uuid(100), original],
      [uuid(101), secondOriginal],
      [uuid(102), legacyOriginal],
    ]),
  };
  fixtures.set(page, state);
  page.on("dialog", async (dialog) => {
    state.alerts.push(dialog.message());
    await dialog.dismiss();
  });
  await page.addInitScript(() =>
    sessionStorage.setItem(
      "smart-learning-rag.access-token",
      "synthetic-admin-word-preview",
    ),
  );
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    state.unexpected.push(`External request: ${url.origin}${url.pathname}`);
    return route.abort();
  });
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/^\/api\/v1/, "");
    const headers = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "authorization,content-type",
      "access-control-allow-methods": "GET,OPTIONS",
      "access-control-expose-headers": "X-Total-Count",
    };
    const json = (body: unknown, status = 200) =>
      route.fulfill({ headers, status, json: body });
    const collection = (items: unknown[]) =>
      route.fulfill({
        headers: { ...headers, "X-Total-Count": String(items.length) },
        json: items,
      });
    if (request.method() === "OPTIONS")
      return route.fulfill({ headers, status: 204 });
    if (request.method() !== "GET") {
      state.mutations.push(`${request.method()} ${path}`);
      return json({ detail: "Synthetic preview is read-only" }, 405);
    }
    if (path === "/auth/me") return json(admin);
    if (path === "/subjects") return collection([]);
    if (path === "/users") return collection([admin, ...owners]);
    if (path === "/documents") return collection(state.documents);
    const item = state.documents.find(
      (item) =>
        path === `/documents/${item.id}` ||
        path.startsWith(`/documents/${item.id}/`),
    );
    if (item && path === `/documents/${item.id}/preview`) {
      expect(request.headers().authorization).toBe(
        "Bearer synthetic-admin-word-preview",
      );
      return json(
        { detail: "Synthetic native Word renderer unavailable" },
        503,
      );
    }
    if (item && (path.endsWith("/file") || path.endsWith("/content"))) {
      state.reads.push({
        path,
        authorization: request.headers().authorization,
      });
      await state.gates.get(path);
      const status = state.statuses.get(path)?.shift() ?? 200;
      if (status !== 200) {
        await json({ detail: "Synthetic original unavailable" }, status);
      } else if (path.endsWith("/file")) {
        await route.fulfill({
          headers,
          contentType: item.mime_type ?? mime,
          body: state.files.get(item.id)!,
        });
      } else {
        await json({
          document_id: item.id,
          document_name: item.file_name,
          location_type: "SEGMENT",
          fidelity: "EXTRACTED_TEXT",
          physical_page_numbers_available: false,
          segments: [
            { segment_number: 1, text: wordFixtureText },
            { segment_number: 2, text: wordUntrustedText },
            { segment_number: 3, text: wordFixtureEnd },
          ],
        });
      }
      state.completed.push(path);
      return;
    }
    if (item && path === `/documents/${item.id}`) return json(item);
    // Library header counts; not what this spec checks.
    if (path === "/documents/status-counts")
      return json({
        total: 0,
        uploaded: 0,
        processing: 0,
        ready: 0,
        failed: 0,
      });
    state.unexpected.push(`Unhandled API: ${path}`);
    return json({ detail: "Unhandled synthetic API" }, 501);
  });
  return state;
}

const drawer = (page: Page) =>
  page
    .getByRole("dialog")
    .filter({ has: page.locator(".document-viewer-header") });

/** The same controls move into More on narrow document containers. */
async function control(page: Page, surface: Locator, name: string) {
  await expect(
    surface.getByRole("toolbar", { name: "Điều khiển Word", exact: true }),
  ).toBeVisible();
  const direct = surface.getByRole("button", { name, exact: true });
  if (await direct.isVisible()) return direct;
  const menu = page.locator(".document-viewer-tools-menu");
  if (!(await menu.isVisible()))
    await surface
      .getByRole("button", { name: "Công cụ xem tài liệu", exact: true })
      .click();
  const action = menu.getByRole("button", { name, exact: true });
  await expect(action).toBeVisible();
  return action;
}
async function zoomValue(page: Page, surface: Locator) {
  const direct = surface.getByLabel("Tỷ lệ Word", { exact: true });
  if (await direct.isVisible()) return direct;
  await control(page, surface, "Phóng to Word");
  return page.locator(".document-viewer-tools-menu").getByLabel("Tỷ lệ Word", {
    exact: true,
  });
}
async function closeTools(page: Page) {
  const menu = page.locator(".document-viewer-tools-menu");
  if (await menu.isVisible()) {
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
  }
}

async function openDetails(
  page: Page,
  name = filename,
  ownerEmail = owners[0].email,
) {
  const row = page.locator(".admin-doc-row").filter({ hasText: ownerEmail });
  await row.getByRole("button", { name, exact: true }).click();
  await expect(drawer(page)).toBeVisible();
  const header = drawer(page).locator(".document-viewer-header");
  await expect(
    header.getByRole("heading", { name, exact: true }),
  ).toHaveAttribute("title", name);
  await expect(
    drawer(page).getByText("Chi tiết tài liệu", { exact: true }),
  ).toHaveCount(0);
  return drawer(page);
}

async function openOriginal(surface: Locator) {
  await surface.getByRole("tab", { name: "Nội dung gốc", exact: true }).click();
  const fallback = surface.getByRole("button", {
    name: "Xem bản văn bản gần đúng",
    exact: true,
  });
  await expect(fallback).toBeVisible();
  await expect(surface.locator("iframe")).toHaveCount(0);
  await fallback.click();
  await expect(
    surface.locator(".document-viewer-header").getByRole("toolbar", {
      name: "Điều khiển Word",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    surface.locator(".admin-doc-drawer-body").getByRole("toolbar"),
  ).toHaveCount(0);
}

async function renderedWord(surface: Locator, title = wordFixtureTitle) {
  const frame = surface.frameLocator(
    `iframe[title="Bản xem Word — ${filename}"]`,
  );
  await expect(frame.getByText(title, { exact: true })).toBeVisible({
    timeout: 15_000,
  });
  await expect(
    frame.getByRole("cell", { name: "NL-DB-01", exact: true }),
  ).toBeVisible();
  await expect(frame.getByText(wordFixtureEnd, { exact: true })).toHaveCount(1);
  return frame;
}

async function noOverflow(page: Page, surface: Locator) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  const box = (await surface.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(15);
  expect(box.x + box.width).toBeLessThanOrEqual(
    page.viewportSize()!.width - 15,
  );
  expect(
    await surface.evaluate(
      (element) => element.scrollWidth <= element.clientWidth,
    ),
  ).toBe(true);
}

async function screenshot(page: Page, name: string) {
  const directory = `${tmpdir()}/smart-learning-rag-word-preview`;
  await mkdir(directory, { recursive: true });
  await page.screenshot({ path: `${directory}/${name}.png` });
}

async function paginationPreview(
  page: Page,
  scenario: keyof typeof pagination,
) {
  const state = await fixture(page);
  const bytes = Buffer.from(pagination[scenario], "base64");
  state.files.set(uuid(100), bytes);
  state.documents[0].file_size = bytes.length;
  await page.goto("/admin/documents");
  const surface = await openDetails(page);
  await openOriginal(surface);
  const frame = surface.frameLocator(
    `iframe[title="Bản xem Word — ${filename}"]`,
  );
  await expect(
    frame.getByText("Trang đầu — First sheet", { exact: true }),
  ).toBeVisible({ timeout: 15_000 });
  await expect(surface.getByLabel("Tỷ lệ Word", { exact: true })).toHaveText(
    "100%",
  );
  await expect(frame.locator("body")).toHaveCSS("zoom", "1");
  return { state, bytes, surface, frame };
}

/** DOCX source twips convert at 15 twips per CSS pixel at approximate renderer's 100% scale. */
async function nativePaperGeometry(sheet: Locator, landscape = false) {
  const geometry = await sheet.evaluate((element) => {
    const style = getComputedStyle(element);
    const box = element.getBoundingClientRect();
    const article = element.querySelector("article")!;
    const content = article.getBoundingClientRect();
    const paragraph = article.querySelector("p")!;
    // Word docDefaults apply run properties to spans, not the paragraph box.
    const text = getComputedStyle(paragraph.querySelector("span") ?? paragraph);
    const header = element.querySelector("header")!.getBoundingClientRect();
    const footer = element.querySelector("footer")!.getBoundingClientRect();
    return {
      width: box.width,
      height: box.height,
      padding: [
        style.paddingTop,
        style.paddingRight,
        style.paddingBottom,
        style.paddingLeft,
      ].map(Number.parseFloat),
      border: [
        style.borderTopWidth,
        style.borderRightWidth,
        style.borderBottomWidth,
        style.borderLeftWidth,
      ].map(Number.parseFloat),
      contentWidth: content.width,
      contentLeft: content.x - box.x,
      contentTop: content.y - box.y,
      headerTop: header.y - box.y,
      footerBottom: box.y + box.height - (footer.y + footer.height),
      fontFamily: text.fontFamily,
      fontSize: text.fontSize,
    };
  });
  const width = (landscape ? 16838 : 11906) / 15;
  const height = (landscape ? 11906 : 16838) / 15;
  expect(geometry.width).toBeCloseTo(width, 1);
  expect(geometry.height).toBeCloseTo(height, 1);
  for (const [index, twips] of [1134, 1134, 1134, 1417].entries()) {
    expect(geometry.padding[index]).toBeCloseTo(twips / 15, 1);
  }
  expect(
    geometry.border,
    "Reader chrome must not shrink the native Word content area",
  ).toEqual([0, 0, 0, 0]);
  expect(geometry.contentWidth).toBeCloseTo(width - (1417 + 1134) / 15, 1);
  expect(geometry.contentLeft).toBeCloseTo(1417 / 15, 1);
  expect(geometry.contentTop).toBeCloseTo(1134 / 15, 1);
  expect(geometry.headerTop).toBeCloseTo(720 / 15, 1);
  expect(geometry.footerBottom).toBeCloseTo(720 / 15, 1);
  expect(geometry.fontFamily).toContain("Arial");
  expect(geometry.fontSize).toBe("16px");
  await expect(sheet.locator("header")).toHaveText(
    "Tiêu đề đầu trang — Header",
  );
  await expect(sheet.locator("footer")).toHaveText("Chân trang — Footer");
}

async function paginationScreenshot(page: Page, name: string) {
  const directory = `${tmpdir()}/smart-learning-rag-word-breaks`;
  await mkdir(directory, { recursive: true });
  await page.screenshot({ path: `${directory}/${name}.png` });
}

test.afterEach(async ({ page }) => {
  const state = fixtures.get(page);
  expect(
    state?.unexpected ?? [],
    "No external viewer, model or unknown API call",
  ).toEqual([]);
  expect(
    state?.mutations ?? [],
    "Viewing never changes document records",
  ).toEqual([]);
  expect(state?.alerts ?? [], "Untrusted Word text never executes").toEqual([]);
  for (const read of state?.reads ?? []) {
    expect(read.authorization).toBe("Bearer synthetic-admin-word-preview");
  }
});

test("opens real DOCX heading, table and image locally at 100%, and downloads unchanged bytes", async ({
  page,
}) => {
  const state = await fixture(page);
  await page.goto("/admin/documents");
  const surface = await openDetails(page);
  expect(state.reads).toEqual([]);
  await openOriginal(surface);
  const frame = await renderedWord(surface);
  await expect(surface.getByLabel("Tỷ lệ Word", { exact: true })).toHaveText(
    "100%",
  );
  await expect(frame.locator("table")).toHaveCount(1);
  await expect(frame.getByText(wordFixtureText, { exact: true })).toBeVisible();
  await expect(
    frame.getByText(wordUntrustedText, { exact: true }),
  ).toBeVisible();
  const image = frame.locator("img");
  await expect(image).toHaveCount(1);
  await expect
    .poll(() =>
      image.evaluate((element) => (element as HTMLImageElement).naturalWidth),
    )
    .toBe(2);
  const headlineWeight = await frame
    .getByText(wordFixtureTitle, { exact: true })
    .evaluate((element) => getComputedStyle(element).fontWeight);
  expect(Number(headlineWeight)).toBeGreaterThanOrEqual(600);
  await surface
    .getByRole("button", { name: "Thông tin bản xem Word", exact: true })
    .click();
  const information = page.getByRole("dialog", {
    name: "Thông tin bản xem Word",
    exact: true,
  });
  await expect(information).toContainText("Số trang vật lý chưa được xác minh");
  await information
    .getByRole("button", { name: "Đóng thông tin bản xem Word", exact: true })
    .click();
  await expect(surface.getByLabel("Trang PDF", { exact: true })).toHaveCount(0);
  expect(state.reads.map((read) => read.path)).toEqual([
    `/documents/${uuid(100)}/file`,
  ]);
  await screenshot(page, "docx-rendered-desktop");
  const downloaded = page.waitForEvent("download");
  await surface
    .getByRole("button", { name: "Tải tệp gốc", exact: true })
    .click();
  const download = await downloaded;
  expect(download.suggestedFilename()).toBe(filename);
  expect(await readFile((await download.path())!)).toEqual(original);
});

test("isolates rendered DOCX in a script-free frame and removes active links", async ({
  page,
}) => {
  await fixture(page);
  await page.goto("/admin/documents");
  const surface = await openDetails(page);
  await openOriginal(surface);
  const frame = await renderedWord(surface);
  const iframe = surface.locator("iframe");
  const sandbox = (await iframe.getAttribute("sandbox"))!.split(/\s+/);
  expect(sandbox).toContain("allow-same-origin");
  expect(sandbox).not.toContain("allow-scripts");
  expect(sandbox).not.toContain("allow-forms");
  expect(sandbox).not.toContain("allow-popups");
  const policy = await frame
    .locator('meta[http-equiv="Content-Security-Policy"]')
    .getAttribute("content");
  expect(policy).toContain("default-src 'none'");
  expect(policy).toContain("script-src 'none'");
  expect(policy).toContain("connect-src 'none'");
  await expect(
    frame.locator("script, iframe, object, embed, form"),
  ).toHaveCount(0);
  await expect(
    frame.locator("[onclick], [onerror], a[href], a[target]"),
  ).toHaveCount(0);
  await expect(
    frame.getByText("Liên kết ngoài không được kích hoạt", { exact: true }),
  ).toBeVisible();
  await expect(
    frame.getByText("Liên kết script không được kích hoạt", { exact: true }),
  ).toBeVisible();
});

test("zoom, fit-width and expanded reading retain original Word content and reset expansion to 100%", async ({
  page,
}) => {
  await fixture(page);
  await page.goto("/admin/documents");
  const surface = await openDetails(page);
  await openOriginal(surface);
  const initialFrame = await renderedWord(surface);
  const zoom = surface.getByLabel("Tỷ lệ Word", { exact: true });
  await expect(initialFrame.locator("body")).toHaveCSS("zoom", "1");
  await surface
    .getByRole("button", { name: "Phóng to Word", exact: true })
    .click();
  await expect(zoom).not.toHaveText("100%");
  await expect(initialFrame.locator("body")).toHaveCSS("zoom", "1.25");
  await surface
    .getByRole("button", { name: "Kích thước gốc Word", exact: true })
    .click();
  await expect(zoom).toHaveText("100%");
  await expect(initialFrame.locator("body")).toHaveCSS("zoom", "1");
  await surface
    .getByRole("button", { name: "Vừa chiều ngang Word", exact: true })
    .click();
  await expect(zoom).toHaveText(/^\d+%$/);
  await surface
    .getByRole("button", { name: "Mở rộng khung tài liệu", exact: true })
    .click();
  await expect(zoom).toHaveText("100%");
  const frame = await renderedWord(surface);
  await expect(frame.locator("body")).toHaveCSS("zoom", "1");
  await expect(frame.getByText(wordFixtureEnd, { exact: true })).toHaveCount(1);
  await noOverflow(page, surface);
  await screenshot(page, "docx-expanded-desktop");
  await surface
    .getByRole("button", { name: "Phóng to Word", exact: true })
    .click();
  const expandedZoom = await zoom.textContent();
  // Escape must also work while keyboard focus belongs to the document frame.
  await frame.getByText(wordFixtureTitle, { exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(surface).toBeVisible();
  await expect(
    surface.getByRole("button", {
      name: "Mở rộng khung tài liệu",
      exact: true,
    }),
  ).toBeVisible();
  await expect(zoom).toHaveText(expandedZoom!);
  await page.keyboard.press("Escape");
  await expect(surface).toHaveCount(0);
});

for (const width of [900, 390]) {
  test(`Word preview fits ${width}px while wheel scrolling stays inside the document`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await fixture(page);
    await page.goto("/admin/documents");
    const surface = await openDetails(page);
    await openOriginal(surface);
    const frame = await renderedWord(surface);
    await expect(await zoomValue(page, surface)).toHaveText("100%");
    await closeTools(page);
    await noOverflow(page, surface);
    await (await control(page, surface, "Vừa chiều ngang Word")).click();
    await closeTools(page);
    await noOverflow(page, surface);
    const iframe = surface.locator("iframe");
    const box = (await iframe.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    const body = frame.locator("body");
    await page.mouse.wheel(0, 650);
    await expect
      .poll(() =>
        body.evaluate(
          (element) => element.ownerDocument.scrollingElement!.scrollTop,
        ),
      )
      .toBeGreaterThan(0);
    await expect
      .poll(() =>
        body.evaluate(
          (element) =>
            element.ownerDocument.documentElement.scrollWidth -
            element.ownerDocument.documentElement.clientWidth,
        ),
      )
      .toBeLessThanOrEqual(1);
    await screenshot(page, `docx-fit-scroll-${width}`);
    await (await control(page, surface, "Mở rộng khung tài liệu")).click();
    await expect(await zoomValue(page, surface)).toHaveText("100%");
    await closeTools(page);
    await noOverflow(page, surface);
    await screenshot(page, `docx-expanded-${width}`);
  });
}

for (const status of [403, 404, 409]) {
  test(`Word original error ${status} is recoverable without losing original download`, async ({
    page,
  }) => {
    const state = await fixture(page);
    const path = `/documents/${uuid(100)}/file`;
    state.statuses.set(path, [status]);
    await page.goto("/admin/documents");
    const surface = await openDetails(page);
    await openOriginal(surface);
    await expect(
      surface.getByRole("heading", { name: "Không xem được tài liệu Word" }),
    ).toBeVisible();
    await expect(surface.getByRole("alert")).toContainText(/\S/);
    await expect(surface.locator("iframe")).toHaveCount(0);
    await expect(
      surface.getByRole("button", { name: "Tải tệp gốc", exact: true }),
    ).toBeEnabled();
    expect(state.reads.map((read) => read.path)).toEqual([path]);
    await screenshot(page, `docx-error-${status}`);
    await surface
      .getByRole("button", { name: "Thử xem lại Word", exact: true })
      .click();
    await renderedWord(surface);
    await expect(surface.getByRole("alert")).toHaveCount(0);
    expect(state.reads.map((read) => read.path)).toEqual([path, path]);
  });
}

test("a corrupt DOCX never becomes blank success and can retry the untouched original", async ({
  page,
}) => {
  const state = await fixture(page);
  state.files.set(
    uuid(100),
    Buffer.from("Synthetic damaged ZIP, not an OOXML document"),
  );
  await page.goto("/admin/documents");
  const surface = await openDetails(page);
  await openOriginal(surface);
  await expect(
    surface.getByRole("heading", { name: "Không xem được tài liệu Word" }),
  ).toBeVisible();
  await expect(surface.getByRole("alert")).toContainText(/\S/);
  await expect(
    surface.getByRole("button", { name: "Tải tệp gốc", exact: true }),
  ).toBeEnabled();
  state.files.set(uuid(100), original);
  await surface
    .getByRole("button", { name: "Thử xem lại Word", exact: true })
    .click();
  await renderedWord(surface);
  await expect(surface.getByRole("alert")).toHaveCount(0);
});

test("legacy DOC displays escaped extracted segments without claiming physical pages or conversion", async ({
  page,
}) => {
  const state = await fixture(page);
  await page.goto("/admin/documents");
  const surface = await openDetails(page, legacyFilename);
  expect(state.reads).toEqual([]);
  await openOriginal(surface);
  const content = surface.getByRole("region", {
    name: "Văn bản DOC trích xuất",
    exact: true,
  });
  await expect(content).toBeVisible();
  await expect(content).toContainText(wordFixtureText);
  await expect(content).toContainText("Đoạn trích 1");
  await expect(content).toContainText("Đoạn trích 2");
  await expect(
    content.getByText(wordUntrustedText, { exact: true }),
  ).toBeVisible();
  await expect(content.locator("img, iframe, canvas")).toHaveCount(0);
  await expect(surface.getByLabel("Trang PDF", { exact: true })).toHaveCount(0);
  await (await control(page, surface, "Thông tin bản xem Word")).click();
  await expect(
    page.getByRole("dialog", {
      name: "Thông tin bản xem Word",
      exact: true,
    }),
  ).toContainText("vị trí đoạn không phải số trang Word");
  await page.keyboard.press("Escape");
  expect(state.reads.map((read) => read.path)).toEqual([
    `/documents/${uuid(102)}/content`,
  ]);
  await screenshot(page, "legacy-doc-extracted-segments");
  const downloaded = page.waitForEvent("download");
  await surface
    .getByRole("button", { name: "Tải tệp gốc", exact: true })
    .click();
  const download = await downloaded;
  expect(download.suggestedFilename()).toBe(legacyFilename);
  expect(await readFile((await download.path())!)).toEqual(legacyOriginal);
});

test("closing and switching same-name Word documents ignores an old response", async ({
  page,
}) => {
  const state = await fixture(page);
  const firstPath = `/documents/${uuid(100)}/file`;
  let release!: () => void;
  state.gates.set(
    firstPath,
    new Promise<void>((resolve) => {
      release = resolve;
    }),
  );
  try {
    await page.goto("/admin/documents");
    const first = await openDetails(page);
    await openOriginal(first);
    await expect.poll(() => state.reads.length).toBe(1);
    await first
      .getByRole("button", { name: "Đóng chi tiết tài liệu", exact: true })
      .click();
    const second = await openDetails(page, filename, owners[1].email);
    await expect(
      second.getByRole("tab", { name: "Thông tin", exact: true }),
    ).toHaveAttribute("aria-selected", "true");
    await openOriginal(second);
    const secondFrame = await renderedWord(second, secondTitle);
    release();
    await expect.poll(() => state.completed.includes(firstPath)).toBe(true);
    await page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
    await expect(
      secondFrame.getByText(secondTitle, { exact: true }),
    ).toBeVisible();
    await expect(
      secondFrame.getByText(wordFixtureTitle, { exact: true }),
    ).toHaveCount(0);
    await expect(second.getByLabel("Tỷ lệ Word", { exact: true })).toHaveText(
      "100%",
    );
    expect(state.reads.map((read) => read.path)).toEqual([
      firstPath,
      `/documents/${uuid(101)}/file`,
    ]);
    await screenshot(page, "docx-stale-response-ignored");
  } finally {
    release();
  }
});

test("returning to metadata disposes preview, and reopening fetches fresh Word at 100%", async ({
  page,
}) => {
  const state = await fixture(page);
  await page.goto("/admin/documents");
  const surface = await openDetails(page);
  await openOriginal(surface);
  await renderedWord(surface);
  await surface
    .getByRole("button", { name: "Phóng to Word", exact: true })
    .click();
  await expect(
    surface.getByLabel("Tỷ lệ Word", { exact: true }),
  ).not.toHaveText("100%");
  await surface.getByRole("tab", { name: "Thông tin", exact: true }).click();
  await expect(surface.locator("iframe")).toHaveCount(0);
  await openOriginal(surface);
  await renderedWord(surface);
  await expect(surface.getByLabel("Tỷ lệ Word", { exact: true })).toHaveText(
    "100%",
  );
  expect(state.reads.map((read) => read.path)).toEqual([
    `/documents/${uuid(100)}/file`,
    `/documents/${uuid(100)}/file`,
  ]);
});

test("saved DOCX page breaks preserve both native sheets, original margins, headers, fonts and source bytes", async ({
  page,
}) => {
  const { state, bytes, surface, frame } = await paginationPreview(
    page,
    "savedBreaks",
  );
  const sheets = frame.locator("section.word-document");
  await expect(sheets).toHaveCount(2);
  await expect(sheets.nth(0).locator("article")).toHaveText(
    "Trang đầu — First sheetTrước ngắt đã lưu",
  );
  await expect(sheets.nth(1).locator("article")).toHaveText(
    "Sau ngắt đã lưuKết thúc nguyên vẹn — Intact ending",
  );
  for (const sheet of await sheets.all()) await nativePaperGeometry(sheet);
  await paginationScreenshot(page, "saved-break-first-sheet");
  await frame
    .getByText("Sau ngắt đã lưu", { exact: true })
    .scrollIntoViewIfNeeded();
  await expect(
    frame.getByText("Sau ngắt đã lưu", { exact: true }),
  ).toBeVisible();
  await paginationScreenshot(page, "saved-break-second-sheet");
  expect(state.reads.map((read) => read.path)).toEqual([
    `/documents/${uuid(100)}/file`,
  ]);
  const downloaded = page.waitForEvent("download");
  await surface
    .getByRole("button", { name: "Tải tệp gốc", exact: true })
    .click();
  const download = await downloaded;
  expect(download.suggestedFilename()).toBe(filename);
  expect(await readFile((await download.path())!)).toEqual(bytes);
});

test("a continuous DOCX section stays on one native sheet without losing either article", async ({
  page,
}) => {
  const { frame } = await paginationPreview(page, "continuousSections");
  const sheets = frame.locator("section.word-document");
  await expect(sheets).toHaveCount(1);
  const articles = sheets.locator("article");
  await expect(articles).toHaveCount(2);
  await expect(articles.nth(0)).toHaveText(
    "Trang đầu — First sheetKết thúc section một",
  );
  await expect(articles.nth(1)).toHaveText(
    "Section hai — Second sectionKết thúc nguyên vẹn — Intact ending",
  );
  await nativePaperGeometry(sheets.first());
  await paginationScreenshot(page, "continuous-section-one-sheet");
});

for (const scenario of [
  "nextPageSections",
  "defaultSections",
  "landscapeSections",
] as const) {
  test(`${scenario} retains separate DOCX sheets and each section's native orientation`, async ({
    page,
  }) => {
    const { frame } = await paginationPreview(page, scenario);
    const sheets = frame.locator("section.word-document");
    await expect(sheets).toHaveCount(2);
    await expect(sheets.nth(0).locator("article")).toHaveText(
      "Trang đầu — First sheetKết thúc section một",
    );
    await expect(sheets.nth(1).locator("article")).toHaveText(
      "Section hai — Second sectionKết thúc nguyên vẹn — Intact ending",
    );
    await nativePaperGeometry(sheets.nth(0));
    await nativePaperGeometry(sheets.nth(1), scenario === "landscapeSections");
    await paginationScreenshot(page, `${scenario}-first-sheet`);
    await frame
      .getByText("Section hai — Second section", { exact: true })
      .scrollIntoViewIfNeeded();
    await expect(
      frame.getByText("Section hai — Second section", { exact: true }),
    ).toBeVisible();
    await paginationScreenshot(page, `${scenario}-second-sheet`);
  });
}

test("styled DOCX saved breaks retain four sheets and heading formatting without blank continuation pages", async ({
  page,
}) => {
  const { state, surface, frame } = await paginationPreview(
    page,
    "styledSavedBreaks",
  );
  const sheets = frame.locator("section.word-document");
  await expect(sheets).toHaveCount(4);
  await expect(sheets.locator(":scope > article")).toHaveText([
    "Trang đầu — First sheet",
    "Trước ngắt đã lưu",
    "Giữa hai ngắt đã lưu",
    "Sau ngắt thứ haiKết thúc nguyên vẹn — Intact ending",
  ]);
  for (const text of [
    "Trước ngắt đã lưu",
    "Giữa hai ngắt đã lưu",
    "Sau ngắt thứ hai",
  ]) {
    const run = frame.locator("article span").filter({ hasText: text });
    await expect(run).toHaveCount(1);
    await expect(run).toHaveCSS("font-family", "Arial");
    await expect(run).toHaveCSS("font-size", "24px");
    const weight = await run.evaluate(
      (element) => getComputedStyle(element).fontWeight,
    );
    expect(
      Number(weight),
      `Heading weight retained for ${text}`,
    ).toBeGreaterThanOrEqual(600);
  }
  for (const text of [
    "Trang đầu — First sheet",
    "Kết thúc nguyên vẹn — Intact ending",
  ]) {
    const run = frame.locator("article span").filter({ hasText: text });
    await expect(run).toHaveCount(1);
    await expect(run).toHaveCSS("font-family", "Arial");
    await expect(run).toHaveCSS("font-size", "16px");
    await expect(run).toHaveCSS("font-weight", "400");
  }
  await expect(surface.getByLabel("Trang PDF", { exact: true })).toHaveCount(0);
  await frame
    .getByText("Giữa hai ngắt đã lưu", { exact: true })
    .scrollIntoViewIfNeeded();
  await paginationScreenshot(page, "styledSavedBreaks-third-sheet");
  expect(state.reads.map((read) => read.path)).toEqual([
    `/documents/${uuid(100)}/file`,
  ]);
});

for (const scenario of [
  {
    key: "multipleSavedBreaks",
    name: "multiple DOCX saved breaks retain three native sheets with every fragment exactly once",
    articles: [
      "Trang đầu — First sheetTrước ngắt đã lưu",
      "Giữa hai ngắt đã lưu",
      "Sau ngắt thứ haiKết thúc nguyên vẹn — Intact ending",
    ],
    lastStart: "Sau ngắt thứ hai",
  },
  {
    key: "breakInsideSection",
    name: "DOCX internal saved breaks preserve the later next-page section boundary",
    articles: [
      "Trang đầu — First sheetTrước ngắt trong section",
      "Sau ngắt trong section",
      "Section hai — Second sectionKết thúc nguyên vẹn — Intact ending",
    ],
    lastStart: "Section hai — Second section",
  },
] as const) {
  test(scenario.name, async ({ page }) => {
    const { state, frame } = await paginationPreview(page, scenario.key);
    const sheets = frame.locator("section.word-document");
    await expect(sheets).toHaveCount(3);
    const articles = sheets.locator(":scope > article");
    await expect(articles).toHaveCount(3);
    await expect(articles).toHaveText([...scenario.articles]);
    for (const sheet of await sheets.all()) await nativePaperGeometry(sheet);
    await frame
      .getByText(scenario.lastStart, { exact: true })
      .scrollIntoViewIfNeeded();
    await expect(
      frame.getByText(scenario.lastStart, { exact: true }),
    ).toBeVisible();
    await paginationScreenshot(page, `${scenario.key}-third-sheet`);
    expect(state.reads.map((read) => read.path)).toEqual([
      `/documents/${uuid(100)}/file`,
    ]);
  });
}
