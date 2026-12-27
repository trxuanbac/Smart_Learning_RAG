import { origin } from "./origin";
/** Compact controls in the explicit approximate Word renderer; synthetic OOXML and intercepted APIs only. */
import { expect, test, type Locator, type Page } from "@playwright/test";
import { tmpdir } from "node:os";
import { mkdir } from "node:fs/promises";
import type { Document, User } from "../src/types/domain";
import { learningDocx, wordFixtureTitle } from "./wordFixture";

const timestamp = "2026-10-28T10:00:00Z";
const id = (number: number) =>
  `90000000-0000-4000-8000-${String(number).padStart(12, "0")}`;
const filename = "Bài học mạng máy tính — tài liệu Word gốc.docx";
const original = learningDocx();
const mime =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const admin: User = {
  id: id(1),
  full_name: "Quản trị viên bố cục Word",
  email: "word-layout-admin@example.test",
  role: "ADMIN",
  is_active: true,
  created_at: timestamp,
  updated_at: timestamp,
};
const document: Document = {
  id: id(100),
  uploader_id: admin.id,
  uploader: admin,
  subject_id: null,
  file_name: filename,
  mime_type: mime,
  file_size: original.length,
  visibility: "PUBLIC",
  processing_status: "READY",
  created_at: timestamp,
  updated_at: timestamp,
};
const notice =
  "Bố cục xem trước có thể khác ứng dụng Word. Số trang vật lý chưa được xác minh.";
const evidence = `${tmpdir()}/smart-learning-rag-word-toolbar-layout`;

type State = { reads: string[]; unexpected: string[]; mutations: string[] };
const fixtures = new WeakMap<Page, State>();

async function fixture(page: Page): Promise<State> {
  const state: State = { reads: [], unexpected: [], mutations: [] };
  fixtures.set(page, state);
  await page.addInitScript(() =>
    sessionStorage.setItem(
      "smart-learning-rag.access-token",
      "synthetic-word-toolbar-layout",
    ),
  );
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    state.unexpected.push(`External: ${url.origin}${url.pathname}`);
    return route.abort();
  });
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace(/^\/api\/v1/, "");
    const headers = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "authorization,content-type",
      "access-control-allow-methods": "GET,OPTIONS",
      "access-control-expose-headers": "X-Total-Count",
    };
    const json = (body: unknown, status = 200) =>
      route.fulfill({ headers, status, json: body });
    const collection = (body: unknown[]) =>
      route.fulfill({
        headers: { ...headers, "X-Total-Count": String(body.length) },
        json: body,
      });
    if (request.method() === "OPTIONS")
      return route.fulfill({ headers, status: 204 });
    if (request.method() !== "GET") {
      state.mutations.push(`${request.method()} ${path}`);
      return json({ detail: "Read-only fixture" }, 405);
    }
    if (path === "/auth/me") return json(admin);
    if (path === "/subjects") return collection([]);
    if (path === "/users") return collection([admin]);
    if (path === "/documents") return collection([document]);
    if (path === `/documents/${document.id}`) return json(document);
    if (path === `/documents/${document.id}/preview`) {
      expect(request.headers().authorization).toBe(
        "Bearer synthetic-word-toolbar-layout",
      );
      return json(
        { detail: "Synthetic native Word renderer unavailable" },
        503,
      );
    }
    if (path === `/documents/${document.id}/file`) {
      expect(request.headers().authorization).toBe(
        "Bearer synthetic-word-toolbar-layout",
      );
      state.reads.push(path);
      return route.fulfill({ headers, contentType: mime, body: original });
    }
    // Library header counts; not what this spec checks.
    if (path === "/documents/status-counts")
      return json({
        total: 0,
        uploaded: 0,
        processing: 0,
        ready: 0,
        failed: 0,
      });
    state.unexpected.push(`Unhandled: ${path}`);
    return json({ detail: "Unknown synthetic API" }, 501);
  });
  return state;
}

async function openWord(page: Page) {
  await page.goto("/admin/documents");
  await page
    .locator(".admin-doc-row")
    .getByRole("button", { name: filename, exact: true })
    .click();
  const surface = page.getByRole("dialog", {
    name: filename,
    exact: true,
  });
  await surface.getByRole("tab", { name: "Nội dung gốc", exact: true }).click();
  const fallback = surface.getByRole("button", {
    name: "Xem bản văn bản gần đúng",
    exact: true,
  });
  await expect(fallback).toBeVisible();
  await expect(surface.locator("iframe")).toHaveCount(0);
  await fallback.click();
  const frame = surface.frameLocator(
    `iframe[title="Bản xem Word — ${filename}"]`,
  );
  await expect(frame.getByText(wordFixtureTitle, { exact: true })).toBeVisible({
    timeout: 15_000,
  });
  return { surface, frame };
}

async function bounds(page: Page, surface: Locator) {
  const viewport = page.viewportSize()!;
  const box = (await surface.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(15);
  expect(box.y).toBeGreaterThanOrEqual(15);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width - 15);
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height - 15);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  expect(
    await surface.evaluate(
      (element) => element.scrollWidth <= element.clientWidth,
    ),
  ).toBe(true);
}

async function revealControl(page: Page, surface: Locator, label: string) {
  const direct = surface.getByRole("button", { name: label, exact: true });
  if (await direct.isVisible()) return direct;
  const menu = page.locator(".document-viewer-tools-menu");
  if (!(await menu.isVisible()))
    await surface
      .getByRole("button", { name: "Công cụ xem tài liệu", exact: true })
      .click();
  return menu.getByRole("button", { name: label, exact: true });
}

async function closeTools(page: Page) {
  if (await page.locator(".document-viewer-tools-menu").isVisible()) {
    await page.keyboard.press("Escape");
    await expect(page.locator(".document-viewer-tools-menu")).toHaveCount(0);
  }
}

async function compactLayout(page: Page, surface: Locator) {
  const header = surface.locator(".document-viewer-header");
  const title = header.getByRole("heading", { name: filename, exact: true });
  await expect(title).toHaveAttribute("title", filename);
  await expect(
    surface.getByText("Chi tiết tài liệu", { exact: true }),
  ).toHaveCount(0);
  const host = header.locator(".document-viewer-toolbar-host");
  const toolbar = host.getByRole("toolbar", {
    name: "Điều khiển Word",
    exact: true,
  });
  const viewer = surface.locator(".word-document-viewer");
  await expect(toolbar).toBeVisible();
  await expect(viewer.getByRole("toolbar")).toHaveCount(0);
  await expect(viewer.locator(".word-document-note")).toHaveCount(0);
  const headerBox = (await header.boundingBox())!;
  const titleBox = (await title.boundingBox())!;
  const hostBox = (await host.boundingBox())!;
  const viewerBox = (await viewer.boundingBox())!;
  const frameBox = (await viewer.locator("iframe").boundingBox())!;
  expect(headerBox.height).toBeGreaterThanOrEqual(56);
  expect(headerBox.height).toBeLessThanOrEqual(64);
  expect(titleBox.x + titleBox.width).toBeLessThanOrEqual(hostBox.x + 1);
  for (const button of await header.getByRole("button").all()) {
    if (!(await button.isVisible())) continue;
    const box = (await button.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(headerBox.y);
    expect(box.y + box.height).toBeLessThanOrEqual(
      headerBox.y + headerBox.height,
    );
    expect(box.x + box.width).toBeLessThanOrEqual(
      headerBox.x + headerBox.width,
    );
  }
  expect(viewerBox.y - (headerBox.y + headerBox.height)).toBeLessThanOrEqual(2);
  expect(frameBox.y - viewerBox.y).toBeLessThanOrEqual(2);
  expect(frameBox.height).toBeGreaterThan(
    page.viewportSize()!.height < 500 ? 200 : 500,
  );
  await bounds(page, surface);
  return frameBox.height;
}

async function informationPopover(page: Page, surface: Locator) {
  const trigger = await revealControl(page, surface, "Thông tin bản xem Word");
  await trigger.focus();
  await page.keyboard.press("Enter");
  const content = page.locator(".word-document-info-content");
  await expect(content).toBeVisible();
  await expect(content).toContainText(notice);
  const contentBox = (await content.boundingBox())!;
  expect(contentBox.x).toBeGreaterThanOrEqual(0);
  expect(contentBox.x + contentBox.width).toBeLessThanOrEqual(
    page.viewportSize()!.width,
  );
  await page.keyboard.press("Escape");
  await expect(content).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect(surface).toBeVisible();
  await closeTools(page);
}

async function expectZoom(page: Page, surface: Locator, value: string) {
  const output = surface.getByLabel("Tỷ lệ Word", { exact: true });
  if (await output.isVisible()) await expect(output).toHaveText(value);
  else {
    await revealControl(page, surface, "Phóng to Word");
    await expect(
      page
        .locator(".document-viewer-tools-menu")
        .getByLabel("Tỷ lệ Word", { exact: true }),
    ).toHaveText(value);
    await closeTools(page);
  }
}

async function screenshot(page: Page, name: string) {
  await mkdir(evidence, { recursive: true });
  await page.screenshot({ path: `${evidence}/${name}.png` });
}

test.afterEach(async ({ page }) => {
  const state = fixtures.get(page);
  expect(state?.unexpected ?? []).toEqual([]);
  expect(state?.mutations ?? []).toEqual([]);
});

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 900, height: 900 },
  { width: 390, height: 900 },
  { width: 844, height: 390 },
]) {
  test(`Word shared header fits ${viewport.width}x${viewport.height} with working tools and unchanged source`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    const state = await fixture(page);
    const { surface, frame } = await openWord(page);
    const initialHeight = await compactLayout(page, surface);
    await informationPopover(page, surface);
    await expectZoom(page, surface, "100%");
    await expect(frame.locator("body")).toHaveCSS("zoom", "1");
    await screenshot(
      page,
      `word-toolbar-normal-${viewport.width}x${viewport.height}`,
    );
    await (await revealControl(page, surface, "Phóng to Word")).click();
    await expect(frame.locator("body")).toHaveCSS("zoom", "1.25");
    await closeTools(page);
    await (
      await revealControl(page, surface, "Mở rộng khung tài liệu")
    ).click();
    await closeTools(page);
    await expectZoom(page, surface, "100%");
    await expect(frame.locator("body")).toHaveCSS("zoom", "1");
    expect(await compactLayout(page, surface)).toBeGreaterThanOrEqual(
      initialHeight - 1,
    );
    await informationPopover(page, surface);
    const box = (await surface.locator("iframe").boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, 650);
    await expect
      .poll(() =>
        frame
          .locator("body")
          .evaluate(
            (element) => element.ownerDocument.scrollingElement!.scrollTop,
          ),
      )
      .toBeGreaterThan(0);
    await screenshot(
      page,
      `word-toolbar-expanded-${viewport.width}x${viewport.height}`,
    );
    await (
      await revealControl(page, surface, "Thu gọn khung tài liệu")
    ).click();
    await closeTools(page);
    await compactLayout(page, surface);
    expect(state.reads).toEqual([`/documents/${document.id}/file`]);
    await surface
      .getByRole("button", { name: "Đóng chi tiết tài liệu", exact: true })
      .click();
    await expect(surface).toHaveCount(0);
  });
}
