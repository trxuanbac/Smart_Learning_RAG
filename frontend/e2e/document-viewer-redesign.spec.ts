import { origin } from "./origin";
/** Unified viewer acceptance: real synthetic PDF, DOCX and native PNG files; intercepted read-only APIs. */
import { expect, test, type Locator, type Page } from "@playwright/test";
import { tmpdir } from "node:os";
import { mkdir, readFile } from "node:fs/promises";
import type { Document, NativeWordPage, User } from "../src/types/domain";
import { textPdf } from "./pdfFixture";
import { learningDocx, wordFixtureTitle } from "./wordFixture";

const time = "2026-11-01T08:00:00Z";
const id = (number: number) =>
  `a0000000-0000-4000-8000-${String(number).padStart(12, "0")}`;
const token = "synthetic-viewer-redesign";
const admin: User = {
  id: id(1),
  full_name: "Quản trị viên kiểm thử giao diện",
  email: "viewer-admin@example.test",
  role: "ADMIN",
  is_active: true,
  created_at: time,
  updated_at: time,
};
const pdf = textPdf([
  "Synthetic viewer PDF page one",
  "Synthetic viewer PDF page two",
  "Synthetic viewer PDF page three",
]);
const docx = learningDocx();
const originalDoc = Buffer.from(
  "Synthetic legacy DOC download bytes; extracted text is supplied by the read-only fixture.",
);
const docxMime =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const files = [
  {
    name: "Tài liệu PDF — tên rất dài để kiểm tra rút gọn tiêu đề và giữ đầy đủ tên tệp gốc.pdf",
    mime: "application/pdf",
    bytes: pdf,
  },
  {
    name: "Tài liệu Word — nội dung tổng hợp tiếng Việt và tiếng Anh để kiểm tra header chung.docx",
    mime: docxMime,
    bytes: docx,
  },
  {
    name: "Tài liệu Word cũ — giữ nguyên tệp gốc.doc",
    mime: "application/msword",
    bytes: originalDoc,
  },
];
const documents: Document[] = files.map((file, index) => ({
  id: id(100 + index),
  uploader_id: admin.id,
  uploader: admin,
  subject_id: null,
  file_name: file.name,
  mime_type: file.mime,
  file_size: file.bytes.length,
  visibility: "PUBLIC",
  processing_status: "READY",
  created_at: time,
  updated_at: time,
}));
const assets = JSON.parse(
  await readFile(
    new URL("./fixtures/native-word-pages.json", import.meta.url),
    "utf8",
  ),
) as {
  pages: (NativeWordPage & { file: string })[];
};
const rasters = await Promise.all(
  assets.pages.map((item) =>
    readFile(new URL(`./fixtures/${item.file}`, import.meta.url)),
  ),
);
type State = {
  reads: string[];
  unexpected: string[];
  mutations: string[];
  approximate: boolean;
};
const states = new WeakMap<Page, State>();

async function fixture(page: Page, approximate = false) {
  const state: State = {
    reads: [],
    unexpected: [],
    mutations: [],
    approximate,
  };
  states.set(page, state);
  await page.addInitScript(
    (value) => sessionStorage.setItem("smart-learning-rag.access-token", value),
    token,
  );
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    state.unexpected.push(`External: ${url.origin}${url.pathname}`);
    return route.abort();
  });
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request(),
      url = new URL(request.url());
    const path = url.pathname.replace(/^\/api\/v1/, "");
    const headers = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "authorization,content-type",
      "access-control-allow-methods": "GET,OPTIONS",
      "access-control-expose-headers": "X-Total-Count",
    };
    const json = (body: unknown, status = 200) =>
      route.fulfill({ status, headers, json: body });
    const list = (body: unknown[]) =>
      route.fulfill({
        headers: { ...headers, "X-Total-Count": String(body.length) },
        json: body,
      });
    if (request.method() === "OPTIONS")
      return route.fulfill({ headers, status: 204 });
    if (request.method() !== "GET") {
      state.mutations.push(`${request.method()} ${path}`);
      return json({ detail: "Read-only viewer fixture" }, 405);
    }
    if (path === "/auth/me") return json(admin);
    if (path === "/subjects") return list([]);
    if (path === "/users") return list([admin]);
    if (path === "/documents") return list(documents);
    const document = documents.find(
      (item) =>
        path === `/documents/${item.id}` ||
        path.startsWith(`/documents/${item.id}/`),
    );
    if (document && path === `/documents/${document.id}`) return json(document);
    if (document) {
      const index = documents.indexOf(document);
      state.reads.push(path);
      expect(request.headers().authorization).toBe(`Bearer ${token}`);
      if (path.endsWith("/file"))
        return route.fulfill({
          headers,
          contentType: files[index].mime,
          body: files[index].bytes,
        });
      if (path.endsWith("/preview")) {
        if (state.approximate)
          return json({ detail: "Synthetic native renderer unavailable" }, 503);
        return json({
          document_id: document.id,
          document_name: document.file_name,
          preview_id: "a".repeat(64),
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
      }
      if (/\/preview\/pages\/\d+$/.test(path)) {
        const number = Number(path.split("/").at(-1));
        expect(url.searchParams.get("preview_id")).toBe("a".repeat(64));
        return route.fulfill({
          headers,
          contentType: "image/png",
          body: rasters[number - 1],
        });
      }
      if (path.endsWith("/content") && index === 2)
        return json({
          document_id: document.id,
          document_name: document.file_name,
          location_type: "SEGMENT",
          fidelity: "EXTRACTED_TEXT",
          physical_page_numbers_available: false,
          segments: [
            {
              segment_number: 1,
              text: "Nội dung DOC kiểm thử — mạng máy tính và quản trị hệ thống.",
            },
          ],
        });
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
    state.unexpected.push(`${request.method()} ${path}`);
    return json({ detail: "Unknown synthetic API" }, 501);
  });
  return state;
}

async function openOriginal(page: Page, index: number) {
  await page.goto("/admin/documents");
  await page
    .locator(".admin-doc-row")
    .getByRole("button", { name: documents[index].file_name, exact: true })
    .click();
  const surface = page.getByRole("dialog", {
    name: documents[index].file_name,
    exact: true,
  });
  await surface.getByRole("tab", { name: "Nội dung gốc", exact: true }).click();
  return surface;
}

/** Tools are intentionally in a popover on small containers, not in an extra document row. */
async function control(
  page: Page,
  surface: Locator,
  label: string,
  role: "button" | "spinbutton" = "button",
) {
  const direct = surface.getByRole(role, { name: label, exact: true });
  if (await direct.isVisible()) return direct;
  const menu = page.locator(".document-viewer-tools-menu");
  if (!(await menu.isVisible()))
    await surface
      .getByRole("button", { name: "Công cụ xem tài liệu", exact: true })
      .click();
  return menu.getByRole(role, { name: label, exact: true });
}
async function closeMenu(page: Page) {
  if (await page.locator(".document-viewer-tools-menu").isVisible()) {
    await page.keyboard.press("Escape");
    await expect(page.locator(".document-viewer-tools-menu")).toHaveCount(0);
  }
}
async function headerLayout(page: Page, surface: Locator, index: number) {
  const header = surface.locator(".document-viewer-header");
  await expect(header).toHaveCount(1);
  const title = header.getByRole("heading", {
    name: documents[index].file_name,
    exact: true,
  });
  await expect(title).toBeVisible();
  await expect(title).toHaveAttribute("title", documents[index].file_name);
  await expect(
    surface.getByText("Chi tiết tài liệu", { exact: true }),
  ).toHaveCount(0);
  await expect(
    surface.getByRole("heading", {
      name: documents[index].file_name,
      exact: true,
    }),
  ).toHaveCount(1);
  const headerBox = (await header.boundingBox())!;
  expect(headerBox.height).toBeGreaterThanOrEqual(56);
  expect(headerBox.height).toBeLessThanOrEqual(64);
  const controls = header.locator(".document-viewer-toolbar");
  await expect(controls).toBeVisible();
  const close = header.getByRole("button", {
    name: "Đóng chi tiết tài liệu",
    exact: true,
  });
  await expect(
    header.getByRole("button", { name: "Tải tệp gốc", exact: true }),
  ).toBeVisible();
  await expect(close).toBeVisible();
  const titleBox = (await title.boundingBox())!,
    toolbarBox = (await controls.boundingBox())!;
  expect(titleBox.x + titleBox.width).toBeLessThanOrEqual(toolbarBox.x + 1);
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
  const reader = surface.locator(
    index === 0 ? ".pdf-page-scroll" : ".native-word-scroll",
  );
  const readerBox = (await reader.boundingBox())!;
  expect(readerBox.y - (headerBox.y + headerBox.height)).toBeLessThanOrEqual(2);
  expect(readerBox.height).toBeGreaterThan(page.viewportSize()!.height * 0.65);
  await expect(
    surface.locator(".admin-doc-drawer-body").getByRole("toolbar"),
  ).toHaveCount(0);
  expect(
    await surface.evaluate(
      (element) => element.scrollWidth <= element.clientWidth,
    ),
  ).toBe(true);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
}

test.afterEach(async ({ page }) => {
  const state = states.get(page);
  expect(state?.unexpected ?? []).toEqual([]);
  expect(state?.mutations ?? []).toEqual([]);
});

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 900, height: 900 },
  { width: 390, height: 844 },
]) {
  for (const index of [0, 1]) {
    const format = index === 0 ? "PDF" : "Word";
    test(`${format} shared header maximizes reading space at ${viewport.width}px and preserves working controls`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      const state = await fixture(page);
      const surface = await openOriginal(page, index);
      if (index === 0)
        await expect(
          surface.getByLabel("Nội dung PDF trang 1", { exact: true }),
        ).toBeVisible();
      else
        await expect(
          surface.getByRole("img", { name: "Trang Word 1 / 3", exact: true }),
        ).toBeVisible();
      await headerLayout(page, surface, index);
      const input = await control(
        page,
        surface,
        `Trang ${format}`,
        "spinbutton",
      );
      await expect(input).toHaveValue("1");
      await input.fill("2");
      await expect(input).toHaveValue("2");
      await closeMenu(page);
      const zoomIn = await control(page, surface, `Phóng to ${format}`);
      const scale = page.getByLabel(`Tỷ lệ ${format}`, { exact: true });
      const before = parseInt((await scale.textContent()) ?? "0", 10);
      await zoomIn.click();
      if (index === 0)
        // PDFs open fitted to the page, so zooming in grows from that fitted scale.
        await expect
          .poll(async () => parseInt((await scale.textContent()) ?? "0", 10))
          .toBeGreaterThan(before);
      else await expect(scale).toHaveText("125%");
      await closeMenu(page);
      await (await control(page, surface, `Vừa chiều ngang ${format}`)).click();
      await closeMenu(page);
      const scroller = surface.locator(
        index === 0 ? ".pdf-page-scroll" : ".native-word-scroll",
      );
      expect(
        await scroller.evaluate(
          (element) => element.scrollWidth - element.clientWidth,
        ),
      ).toBeLessThanOrEqual(1);
      if (index === 0) {
        await (await control(page, surface, "Vừa trang PDF")).click();
        await closeMenu(page);
      } else
        await expect(
          surface.getByRole("button", { name: "Vừa trang PDF" }),
        ).toHaveCount(0);
      const downloadsBeforeExpansion = state.reads.filter((path) =>
        path.endsWith(index === 0 ? "/file" : "/preview"),
      ).length;
      await (await control(page, surface, "Mở rộng khung tài liệu")).click();
      // Expanding re-fits PDFs to the page (scale depends on the frame); Word stays at 100%.
      const expandedScale =
        viewport.width <= 600
          ? page.getByLabel(`Tỷ lệ ${format}`, { exact: true })
          : surface.getByLabel(`Tỷ lệ ${format}`, { exact: true });
      await expect(expandedScale).toHaveText(index === 0 ? /^\d+%$/ : "100%");
      await closeMenu(page);
      await headerLayout(page, surface, index);
      expect(
        state.reads.filter((path) =>
          path.endsWith(index === 0 ? "/file" : "/preview"),
        ).length,
      ).toBe(downloadsBeforeExpansion);
      const box = (await scroller.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.wheel(0, 650);
      await expect
        .poll(() => scroller.evaluate((element) => element.scrollTop))
        .toBeGreaterThan(0);
      await mkdir(`${tmpdir()}/smart-learning-rag-document-viewer-redesign`, {
        recursive: true,
      });
      await page.screenshot({
        path: `${tmpdir()}/smart-learning-rag-document-viewer-redesign/${format.toLowerCase()}-${viewport.width}.png`,
      });
      const downloadPromise = page.waitForEvent("download");
      await surface
        .locator(".document-viewer-header")
        .getByRole("button", { name: "Tải tệp gốc", exact: true })
        .click();
      const download = await downloadPromise;
      expect(download.suggestedFilename()).toBe(documents[index].file_name);
      expect(await readFile((await download.path())!)).toEqual(
        files[index].bytes,
      );
      await surface
        .getByRole("button", { name: "Đóng chi tiết tài liệu", exact: true })
        .click();
      await expect(surface).toHaveCount(0);
    });
  }
}

test("native DOC shares the same header, physical-page controller and unchanged original download", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await fixture(page);
  const surface = await openOriginal(page, 2);
  await expect(
    surface.getByRole("img", { name: "Trang Word 1 / 3", exact: true }),
  ).toBeVisible();
  await headerLayout(page, surface, 2);
  await surface
    .getByRole("spinbutton", { name: "Trang Word", exact: true })
    .fill("3");
  await expect(
    surface.getByRole("img", { name: "Trang Word 3 / 3", exact: true }),
  ).toBeVisible();
  await expect(
    surface.getByRole("spinbutton", { name: "Trang PDF", exact: true }),
  ).toHaveCount(0);
});

for (const index of [1, 2]) {
  test(`explicit ${index === 1 ? "DOCX" : "DOC"} fallback reuses the header and shows only meaningful controls`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await fixture(page, true);
    const surface = await openOriginal(page, index);
    await surface
      .getByRole("button", { name: "Xem bản văn bản gần đúng", exact: true })
      .click();
    const header = surface.locator(".document-viewer-header");
    await expect(
      header.getByRole("toolbar", { name: "Điều khiển Word", exact: true }),
    ).toBeVisible();
    await expect(
      surface.locator(".admin-doc-drawer-body").getByRole("toolbar"),
    ).toHaveCount(0);
    await expect(
      surface.getByRole("spinbutton", { name: "Trang Word", exact: true }),
    ).toHaveCount(0);
    await expect(
      surface.getByRole("button", { name: "Vừa trang PDF", exact: true }),
    ).toHaveCount(0);
    if (index === 1) {
      const frame = surface.frameLocator(
        `iframe[title="Bản xem Word — ${documents[index].file_name}"]`,
      );
      await expect(
        frame.getByText(wordFixtureTitle, { exact: true }),
      ).toBeVisible();
      await header
        .getByRole("button", { name: "Phóng to Word", exact: true })
        .click();
      await expect(frame.locator("body")).toHaveCSS("zoom", "1.25");
      await expect(
        header.getByRole("button", {
          name: "Vừa chiều ngang Word",
          exact: true,
        }),
      ).toBeVisible();
    } else {
      const text = surface.getByRole("region", {
        name: "Văn bản DOC trích xuất",
        exact: true,
      });
      await expect(text).toContainText("Nội dung DOC kiểm thử");
      await header
        .getByRole("button", { name: "Phóng to Word", exact: true })
        .click();
      await expect(text.locator("article")).toHaveCSS("zoom", "1.25");
      await expect(
        header.getByRole("button", {
          name: "Vừa chiều ngang Word",
          exact: true,
        }),
      ).toHaveCount(0);
    }
    await expect(surface.locator(".word-document-note")).toHaveCount(0);
    await header
      .getByRole("button", { name: "Thông tin bản xem Word", exact: true })
      .click();
    await expect(page.locator(".word-document-info-content")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(surface).toBeVisible();
  });
}
