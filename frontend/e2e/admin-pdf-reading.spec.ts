/** PDF-reading acceptance: generated PDF bytes, real PDF.js, intercepted API only. */
import { expect, test, type Locator, type Page } from "@playwright/test";
import { mkdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { Document, User } from "../src/types/domain";

test.use({ viewport: { width: 1440, height: 900 } });

const timestamp = "2026-10-28T08:00:00Z";
const uuid = (number: number) =>
  `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;
const admin: User = {
  id: uuid(1),
  full_name: "Quản trị viên kiểm thử",
  email: "admin-reading@example.test",
  role: "ADMIN",
  is_active: true,
  created_at: timestamp,
  updated_at: timestamp,
};
const owner: User = {
  ...admin,
  id: uuid(2),
  full_name: "Người tải tài liệu kiểm thử",
  email: "owner-reading@example.test",
  role: "LECTURER",
};
const fileName =
  "Chương 02 — Tài liệu gốc nhiều trang ngang và dọc để kiểm tra đọc liên tục.pdf";
const pageCount = 73;

/** Same small ASCII PDF format as textPdf; alternating page geometry is deliberate. */
function mixedGeometryPdf(): Buffer {
  const objects: string[] = [];
  const pageIds = Array.from(
    { length: pageCount },
    (_, index) => 4 + index * 2,
  );
  objects.push("<< /Type /Catalog /Pages 2 0 R >>");
  objects.push(
    `<< /Type /Pages /Count ${pageCount} /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] >>`,
  );
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  pageIds.forEach((id, index) => {
    const [width, height] = index % 2 === 0 ? [1000, 500] : [500, 1000];
    const stream = [
      "0.12 0.16 0.22 rg",
      `32 ${height - 70} ${width - 64} 38 re f`,
      "1 1 1 rg",
      `BT /F1 20 Tf 44 ${height - 57} Td (Synthetic physical page ${index + 1} / ${pageCount}) Tj ET`,
      "0.15 0.18 0.22 rg",
      `BT /F1 16 Tf 40 ${height - 114} Td (${width > height ? "Landscape 1000 x 500" : "Portrait 500 x 1000"}) Tj ET`,
      ...Array.from(
        { length: 8 },
        (_, line) =>
          `BT /F1 12 Tf 40 ${height - 155 - line * 28} Td (Generated reading fixture: row ${line + 1}, page ${index + 1}.) Tj ET`,
      ),
      `0.3 0.4 0.5 RG 40 32 ${width - 80} ${height - 64} re S`,
    ].join("\n");
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /Font << /F1 3 0 R >> >> /Contents ${id + 1} 0 R >>`,
    );
    objects.push(
      `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
    );
  });
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const start = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets
    .slice(1)
    .map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`)
    .join("");
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`;
  return Buffer.from(pdf);
}

const originalPdf = mixedGeometryPdf();
const documentFixture: Document = {
  id: uuid(100),
  uploader_id: owner.id,
  uploader: owner,
  subject_id: null,
  file_name: fileName,
  mime_type: "application/pdf",
  file_size: originalPdf.byteLength,
  visibility: "PUBLIC",
  processing_status: "READY",
  created_at: timestamp,
  updated_at: timestamp,
};
const proofDirectory = fileURLToPath(
  new URL(
    "../../docs/verification/admin-pdf-reading-2026-10-28/",
    import.meta.url,
  ),
);
type ApiState = {
  fileRequests: { id: string; authorization: string | undefined }[];
  contentRequests: string[];
  mutations: string[];
  unexpected: string[];
};
type TrackedUrlWindow = Window & {
  __pdfReadingUrls: { created: string[]; revoked: string[] };
};
const fixtures = new WeakMap<Page, ApiState>();

async function fixture(page: Page) {
  const state: ApiState = {
    fileRequests: [],
    contentRequests: [],
    mutations: [],
    unexpected: [],
  };
  fixtures.set(page, state);
  await page.addInitScript(() => {
    sessionStorage.setItem(
      "smart-learning-rag.access-token",
      "synthetic-admin-pdf-reading",
    );
    const urls = { created: [] as string[], revoked: [] as string[] };
    (window as TrackedUrlWindow).__pdfReadingUrls = urls;
    const create = URL.createObjectURL.bind(URL);
    const revoke = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (blob) => {
      const url = create(blob);
      urls.created.push(url);
      return url;
    };
    URL.revokeObjectURL = (url) => {
      urls.revoked.push(url);
      revoke(url);
    };
  });
  // Same authentication/network boundary as admin-original-preview.spec.ts.
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === "http://127.0.0.1:5173") return route.continue();
    state.unexpected.push(`External request: ${url.origin}${url.pathname}`);
    return route.abort();
  });
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/^\/api\/v1/, "");
    const method = request.method();
    const headers = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "authorization,content-type",
      "access-control-allow-methods": "GET,POST,DELETE,OPTIONS",
      "access-control-expose-headers": "X-Total-Count",
    };
    const json = (body: unknown, status = 200) =>
      route.fulfill({ status, headers, json: body });
    const collection = (rows: unknown[]) =>
      route.fulfill({
        headers: { ...headers, "X-Total-Count": String(rows.length) },
        json: rows.slice(
          Number(url.searchParams.get("offset") ?? 0),
          Number(url.searchParams.get("offset") ?? 0) +
            Number(url.searchParams.get("limit") ?? 100),
        ),
      });
    if (method === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (method !== "GET") state.mutations.push(`${method} ${path}`);
    if (path === "/auth/me" && method === "GET") return json(admin);
    if (path === "/subjects" && method === "GET") return collection([]);
    if (path === "/users" && method === "GET")
      return collection([admin, owner]);
    if (path === "/documents" && method === "GET")
      return collection([documentFixture]);
    if (path === `/documents/${documentFixture.id}/file` && method === "GET") {
      state.fileRequests.push({
        id: documentFixture.id,
        authorization: request.headers().authorization,
      });
      return route.fulfill({
        headers,
        contentType: "application/pdf",
        body: originalPdf,
      });
    }
    if (path === `/documents/${documentFixture.id}` && method === "GET")
      return json(documentFixture);
    if (path.endsWith("/content")) state.contentRequests.push(path);
    state.unexpected.push(`${method} ${path}`);
    return json({ detail: "Unhandled synthetic request" }, 501);
  });
  return state;
}

const drawer = (page: Page) =>
  page
    .getByRole("dialog")
    .filter({ has: page.locator(".document-viewer-header") });
const pageInput = (surface: Locator) =>
  surface.page().getByLabel("Trang PDF", { exact: true });
const reader = (surface: Locator) => surface.locator(".pdf-page-scroll");
const sourceButton = (page: Page) =>
  page.getByRole("button", { name: fileName, exact: true });

/** Narrow readers keep controls in an accessible popover attached to their header. */
async function control(
  surface: Locator,
  name: string,
  role: "button" | "spinbutton" = "button",
) {
  await expect(surface.locator(".document-viewer-toolbar")).toBeVisible();
  const direct = surface.getByRole(role, { name, exact: true });
  if (await direct.isVisible()) return direct;
  const menu = surface.page().locator(".document-viewer-tools-menu");
  if (!(await menu.isVisible()))
    await (await control(surface, "Công cụ xem tài liệu")).click();
  const result = menu.getByRole(role, { name, exact: true });
  await expect(result).toBeVisible();
  return result;
}

async function closeTools(surface: Locator) {
  const menu = surface.page().locator(".document-viewer-tools-menu");
  if (await menu.isVisible()) {
    await menu
      .getByRole("button", { name: "Đóng công cụ xem tài liệu", exact: true })
      .click();
    await expect(menu).toHaveCount(0);
    // Radix restores the trigger after the content unmounts; wait for that
    // documented lifecycle boundary before sending the next keyboard action.
    await expect(
      surface.getByRole("button", {
        name: "Công cụ xem tài liệu",
        exact: true,
      }),
    ).toBeFocused();
  }
}

async function openOriginal(page: Page) {
  await sourceButton(page).click();
  const surface = drawer(page);
  await expect(surface).toBeVisible();
  await surface.getByRole("tab", { name: "Nội dung gốc", exact: true }).click();
  await renderedPage(surface, 1);
  return surface;
}

async function renderedPage(surface: Locator, number: number) {
  await control(surface, "Trang PDF", "spinbutton");
  const canvas = surface.getByLabel(`Nội dung PDF trang ${number}`, {
    exact: true,
  });
  await expect(pageInput(surface)).toHaveValue(String(number));
  await expect(canvas).toBeVisible();
  // The real renderer must paint both the fixture's dark banner and white paper.
  await expect
    .poll(() =>
      canvas.evaluate((element) => {
        const node = element as HTMLCanvasElement;
        if (!node.width || !node.height) return false;
        const pixels = node
          .getContext("2d")!
          .getImageData(0, 0, node.width, node.height).data;
        let dark = 0;
        let white = 0;
        for (let index = 0; index < pixels.length; index += 4) {
          if (pixels[index + 3] && pixels[index] < 100) dark++;
          if (pixels[index + 3] && pixels[index] > 245) white++;
        }
        return dark > 100 && white > 1000;
      }),
    )
    .toBe(true);
  await expect(await control(surface, "Phóng to PDF")).toBeEnabled();
  await expect(pageInput(surface)).toHaveValue(String(number));
  return canvas;
}

async function jump(surface: Locator, number: number) {
  await (
    await control(surface, "Trang PDF", "spinbutton")
  ).fill(String(number));
  return renderedPage(surface, number);
}

async function fitsPage(surface: Locator, number: number) {
  const canvas = await renderedPage(surface, number);
  await expect
    .poll(async () => {
      const [paper, viewport] = await Promise.all([
        canvas.boundingBox(),
        reader(surface).boundingBox(),
      ]);
      return (
        !!paper &&
        !!viewport &&
        paper.width <= viewport.width + 2 &&
        paper.height <= viewport.height + 2 &&
        paper.x >= viewport.x - 1 &&
        paper.y >= viewport.y - 1 &&
        paper.x + paper.width <= viewport.x + viewport.width + 1 &&
        paper.y + paper.height <= viewport.y + viewport.height + 1
      );
    })
    .toBe(true);
  const [paper, viewport] = await Promise.all([
    canvas.boundingBox(),
    reader(surface).boundingBox(),
  ]);
  expect(
    Math.max(paper!.width / viewport!.width, paper!.height / viewport!.height),
  ).toBeGreaterThan(0.85);
  return canvas;
}

async function contained(page: Page, surface: Locator) {
  const viewport = page.viewportSize()!;
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect(
    await surface.evaluate(
      (element) => element.scrollWidth <= element.clientWidth,
    ),
  ).toBe(true);
  const box = (await surface.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(-1);
  expect(box.y).toBeGreaterThanOrEqual(-1);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 1);
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height + 1);
  for (const name of [
    "Trang PDF trước",
    "Trang PDF tiếp",
    "Thu nhỏ PDF",
    "Phóng to PDF",
    "Vừa trang PDF",
    "Vừa chiều ngang PDF",
  ]) {
    const button = await control(surface, name);
    await expect(button).toBeVisible();
    const bounds = (await button.boundingBox())!;
    expect(bounds.x, name).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width, name).toBeLessThanOrEqual(
      viewport.width + 1,
    );
    expect(bounds.y + bounds.height, name).toBeLessThanOrEqual(
      viewport.height + 1,
    );
  }
  await closeTools(surface);
}

async function proof(page: Page, name: string) {
  await mkdir(proofDirectory, { recursive: true });
  await page.screenshot({ path: `${proofDirectory}/${name}.png` });
}

async function settleScroll(page: Page) {
  await page.evaluate(async () => {
    for (let frame = 0; frame < 4; frame++)
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => resolve()),
      );
  });
}

test.afterEach(async ({ page }) => {
  const api = fixtures.get(page);
  expect(api?.unexpected ?? [], "All network calls stay synthetic").toEqual([]);
  expect(
    api?.contentRequests ?? [],
    "Reading the original never extracts text",
  ).toEqual([]);
  expect(
    api?.mutations ?? [],
    "Reading the original never changes documents",
  ).toEqual([]);
});

test("fit page contains landscape and portrait paper while fit width uses the reader width", async ({
  page,
}) => {
  const api = await fixture(page);
  await page.goto("/admin/documents");
  const surface = await openOriginal(page);
  await expect(pageInput(surface)).toHaveAttribute("max", "73");
  await (await control(surface, "Vừa trang PDF")).click();
  await fitsPage(surface, 1);
  await proof(page, "landscape-fit-page-1440");
  await jump(surface, 2);
  await fitsPage(surface, 2);
  await proof(page, "portrait-fit-page-1440");
  const portrait = await renderedPage(surface, 2);
  const fitPageWidth = (await portrait.boundingBox())!.width;
  await (await control(surface, "Vừa chiều ngang PDF")).click();
  await expect
    .poll(async () => (await portrait.boundingBox())!.width)
    .toBeGreaterThan(fitPageWidth * 1.5);
  const [paper, viewport] = await Promise.all([
    portrait.boundingBox(),
    reader(surface).boundingBox(),
  ]);
  expect(paper!.width).toBeGreaterThan(viewport!.width * 0.9);
  expect(paper!.width).toBeLessThanOrEqual(viewport!.width + 2);
  expect(paper!.height).toBeGreaterThan(viewport!.height);
  await expect(
    surface.page().getByLabel("Tỷ lệ PDF", { exact: true }),
  ).toBeVisible();
  await expect(pageInput(surface)).toHaveValue("2");
  await proof(page, "portrait-fit-width-1440");
  expect(api.fileRequests).toEqual([
    { id: uuid(100), authorization: "Bearer synthetic-admin-pdf-reading" },
  ]);
});

test("ordinary wheel reads successive pages and far jumps stay bounded through zoom and download", async ({
  page,
}) => {
  const api = await fixture(page);
  await page.goto("/admin/documents");
  const surface = await openOriginal(page);
  await (await control(surface, "Mở rộng khung tài liệu")).click();
  await (await control(surface, "Vừa trang PDF")).click();
  await fitsPage(surface, 1);
  const scroll = reader(surface);
  const viewport = (await scroll.boundingBox())!;
  await page.mouse.move(
    viewport.x + viewport.width / 2,
    viewport.y + viewport.height / 2,
  );
  await page.mouse.wheel(0, viewport.height * 1.05);
  await expect
    .poll(async () => Number(await pageInput(surface).inputValue()))
    .toBeGreaterThan(1);
  const wheelPage = Number(await pageInput(surface).inputValue());
  await renderedPage(surface, wheelPage);
  const firstScrollTop = await scroll.evaluate((element) => element.scrollTop);
  expect(firstScrollTop).toBeGreaterThan(0);
  await page.mouse.wheel(0, viewport.height * 1.1);
  await expect
    .poll(async () => Number(await pageInput(surface).inputValue()))
    .toBeGreaterThan(wheelPage);
  await renderedPage(surface, Number(await pageInput(surface).inputValue()));
  await jump(surface, 57);
  expect(await scroll.evaluate((element) => element.scrollTop)).toBeGreaterThan(
    firstScrollTop * 10,
  );
  expect(await surface.locator("canvas").count()).toBeLessThanOrEqual(5);
  await expect(
    surface.getByLabel("Nội dung PDF trang 1", { exact: true }),
  ).toHaveCount(0);
  for (const name of [
    "Phóng to PDF",
    "Thu nhỏ PDF",
    "Vừa chiều ngang PDF",
    "Vừa trang PDF",
  ]) {
    await (await control(surface, name)).click();
    await renderedPage(surface, 57);
    expect(await surface.locator("canvas").count()).toBeLessThanOrEqual(5);
  }
  await fitsPage(surface, 57);
  await proof(page, "continuous-wheel-far-page-57-expanded-1440");
  await (await control(surface, "Trang PDF tiếp")).click();
  await fitsPage(surface, 58);
  await (await control(surface, "Trang PDF trước")).click();
  await fitsPage(surface, 57);
  await page.setViewportSize({ width: 1200, height: 900 });
  await fitsPage(surface, 57);
  const resized = (await scroll.boundingBox())!;
  await page.mouse.move(
    resized.x + resized.width / 2,
    resized.y + resized.height / 2,
  );
  await page.mouse.wheel(0, resized.height * 1.05);
  await expect
    .poll(async () => Number(await pageInput(surface).inputValue()))
    .toBeGreaterThan(57);
  await renderedPage(surface, Number(await pageInput(surface).inputValue()));
  await jump(surface, 57);
  expect(api.fileRequests).toHaveLength(1);
  await (await control(surface, "Thu gọn khung tài liệu")).click();
  await renderedPage(surface, 57);
  const downloadPromise = page.waitForEvent("download");
  await surface
    .getByRole("button", { name: "Tải tệp gốc", exact: true })
    .click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe(fileName);
  expect(await readFile((await download.path())!)).toEqual(originalPdf);
  expect(api.fileRequests).toHaveLength(2);
  await renderedPage(surface, 57);
});

for (const width of [1440, 900, 390]) {
  test(`expansion preserves maximum reading space and keeps controls, focus and Escape usable at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    const api = await fixture(page);
    await page.goto("/admin/documents");
    const surface = await openOriginal(page);
    await jump(surface, 2);
    await contained(page, surface);
    const originalBox = (await surface.boundingBox())!;
    const originalReader = (await reader(surface).boundingBox())!;
    const expand = await control(surface, "Mở rộng khung tài liệu");
    await expand.focus();
    await page.keyboard.press("Enter");
    const collapse = await control(surface, "Thu gọn khung tài liệu");
    await expect(collapse).toBeFocused();
    await expect(drawer(page)).toHaveCount(1);
    await contained(page, surface);
    const expandedBox = (await surface.boundingBox())!;
    const expandedReader = (await reader(surface).boundingBox())!;
    expect(expandedBox.width).toBeGreaterThanOrEqual(originalBox.width);
    if (width > 900)
      expect(expandedBox.width).toBeGreaterThan(originalBox.width + 100);
    expect(expandedReader.height).toBeGreaterThanOrEqual(
      originalReader.height - 1,
    );
    expect(expandedReader.height).toBeGreaterThan(450);
    await (await control(surface, "Vừa trang PDF")).click();
    await fitsPage(surface, 2);
    await proof(page, `expanded-fit-page-${width}`);
    // The modal must keep keyboard focus in its own surface in expanded mode.
    for (let index = 0; index < 16; index++) {
      await page.keyboard.press("Tab");
      expect(
        await page.evaluate(() => {
          const active = document.activeElement;
          return (
            !!active &&
            [
              ...document.querySelectorAll(
                ".admin-doc-drawer, .document-viewer-tools-menu",
              ),
            ].some((element) => element.contains(active))
          );
        }),
      ).toBe(true);
    }
    await closeTools(surface);
    await page.keyboard.press("Escape");
    await expect(surface).toBeVisible();
    await expect(
      width <= 600
        ? surface.getByRole("button", {
            name: "Công cụ xem tài liệu",
            exact: true,
          })
        : expand,
    ).toBeFocused();
    await expect(collapse).toHaveCount(0);
    await renderedPage(surface, 2);
    await contained(page, surface);
    await proof(page, `collapsed-after-escape-${width}`);
    expect(api.fileRequests).toHaveLength(1);
    await closeTools(surface);
    await page.keyboard.press("Escape");
    await expect(surface).toHaveCount(0);
    await expect(sourceButton(page)).toBeFocused();
  });
}

test("closing an expanded reader releases source URLs and reopening loads one fresh original", async ({
  page,
}) => {
  const api = await fixture(page);
  await page.goto("/admin/documents");
  let surface = await openOriginal(page);
  await (await control(surface, "Mở rộng khung tài liệu")).click();
  await jump(surface, 57);
  await (await control(surface, "Vừa trang PDF")).click();
  await fitsPage(surface, 57);
  await surface
    .getByRole("button", { name: "Đóng chi tiết tài liệu", exact: true })
    .click();
  await expect(surface).toHaveCount(0);
  await expect(page.locator("canvas")).toHaveCount(0);
  await expect
    .poll(() =>
      page.evaluate(() => {
        const urls = (window as TrackedUrlWindow).__pdfReadingUrls;
        return urls.created.every((url) => urls.revoked.includes(url));
      }),
    )
    .toBe(true);
  expect(api.fileRequests).toHaveLength(1);
  await sourceButton(page).click();
  surface = drawer(page);
  await expect(
    surface.getByRole("tab", { name: "Thông tin", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(surface.locator("canvas")).toHaveCount(0);
  expect(api.fileRequests).toHaveLength(1);
  await surface.getByRole("tab", { name: "Nội dung gốc", exact: true }).click();
  await renderedPage(surface, 1);
  await expect(
    surface.getByRole("button", {
      name: "Mở rộng khung tài liệu",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    surface.getByRole("button", {
      name: "Thu gọn khung tài liệu",
      exact: true,
    }),
  ).toHaveCount(0);
  expect(api.fileRequests).toHaveLength(2);
  expect(await surface.locator("canvas").count()).toBeLessThanOrEqual(5);
  await surface
    .getByRole("button", { name: "Đóng chi tiết tài liệu", exact: true })
    .click();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const urls = (window as TrackedUrlWindow).__pdfReadingUrls;
        return (
          urls.created.length > 0 &&
          urls.created.every((url) => urls.revoked.includes(url))
        );
      }),
    )
    .toBe(true);
});

test("mobile explicit first-page navigation stays at the top until ordinary wheel advances it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const api = await fixture(page);
  await page.goto("/admin/documents");
  const surface = await openOriginal(page);
  await (await control(surface, "Vừa trang PDF")).click();
  await jump(surface, 2);
  await pageInput(surface).fill("1");
  await settleScroll(page);
  await fitsPage(surface, 1);
  expect(
    await reader(surface).evaluate((element) => element.scrollTop),
  ).toBeLessThanOrEqual(1);
  await jump(surface, 2);
  await (await control(surface, "Trang PDF trước")).click();
  await settleScroll(page);
  await fitsPage(surface, 1);
  expect(
    await reader(surface).evaluate((element) => element.scrollTop),
  ).toBeLessThanOrEqual(1);
  await proof(page, "mobile-explicit-first-page-390");
  const viewport = (await reader(surface).boundingBox())!;
  await page.mouse.move(
    viewport.x + viewport.width / 2,
    viewport.y + viewport.height / 2,
  );
  await page.mouse.wheel(0, viewport.height * 0.7);
  await expect
    .poll(async () => Number(await pageInput(surface).inputValue()))
    .toBeGreaterThan(1);
  await settleScroll(page);
  await renderedPage(surface, Number(await pageInput(surface).inputValue()));
  expect(
    await reader(surface).evaluate((element) => element.scrollTop),
  ).toBeGreaterThan(50);
  expect(api.fileRequests).toHaveLength(1);
});

test("fit page reveals the whole current page after reading partway through a zoomed page", async ({
  page,
}) => {
  const api = await fixture(page);
  await page.goto("/admin/documents");
  const surface = await openOriginal(page);
  await (await control(surface, "Mở rộng khung tài liệu")).click();
  await jump(surface, 57);
  for (let index = 0; index < 2; index++) {
    await (await control(surface, "Phóng to PDF")).click();
    await renderedPage(surface, 57);
  }
  const scroll = reader(surface);
  const viewport = (await scroll.boundingBox())!;
  await page.mouse.move(
    viewport.x + viewport.width / 2,
    viewport.y + viewport.height / 2,
  );
  await page.mouse.wheel(0, viewport.height * 0.3);
  await settleScroll(page);
  const current = await renderedPage(surface, 57);
  expect((await current.boundingBox())!.y).toBeLessThan(viewport.y - 50);
  await (await control(surface, "Vừa trang PDF")).click();
  await settleScroll(page);
  await fitsPage(surface, 57);
  await proof(page, "partial-page-57-fit-whole-current-page-1440");
  expect(api.fileRequests).toHaveLength(1);
});

for (const width of [1440, 390]) {
  test(`opening and expanding use actual 100% without resetting the current page at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    const api = await fixture(page);
    await page.goto("/admin/documents");
    let surface = await openOriginal(page);
    const percent = () => page.getByLabel("Tỷ lệ PDF", { exact: true });
    await expect(percent()).toHaveText("100%");
    await expect
      .poll(
        async () =>
          (await surface
            .getByLabel("Nội dung PDF trang 1", { exact: true })
            .boundingBox())!.width,
      )
      .toBe(1000);
    await page.screenshot({
      path: testInfo.outputPath(`original-100-percent-${width}.png`),
    });
    await jump(surface, 57);
    await (await control(surface, "Vừa trang PDF")).click();
    await fitsPage(surface, 57);
    await (await control(surface, "Mở rộng khung tài liệu")).click();
    await renderedPage(surface, 57);
    await expect(percent()).toHaveText("100%");
    await expect
      .poll(
        async () =>
          (await surface
            .getByLabel("Nội dung PDF trang 57", { exact: true })
            .boundingBox())!.width,
      )
      .toBe(1000);
    await expect(pageInput(surface)).toHaveValue("57");
    await (await control(surface, "Phóng to PDF")).click();
    await renderedPage(surface, 57);
    await expect(percent()).toHaveText("125%");
    await (await control(surface, "Thu gọn khung tài liệu")).click();
    await expect(percent()).toHaveText("125%");
    await (await control(surface, "Mở rộng khung tài liệu")).click();
    await renderedPage(surface, 57);
    await expect(percent()).toHaveText("100%");
    await expect(pageInput(surface)).toHaveValue("57");
    await page.setViewportSize({
      width: width === 1440 ? 1200 : 430,
      height: 850,
    });
    await renderedPage(surface, 57);
    await expect(percent()).toHaveText("100%");
    expect(api.fileRequests).toHaveLength(1);
    await page.screenshot({
      path: testInfo.outputPath(`expanded-100-percent-${width}.png`),
    });
    await surface
      .getByRole("button", { name: "Đóng chi tiết tài liệu", exact: true })
      .click();
    surface = await openOriginal(page);
    await expect(percent()).toHaveText("100%");
    expect(api.fileRequests).toHaveLength(2);
  });
}
