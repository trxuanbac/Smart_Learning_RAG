import { origin } from "./origin";
/** Original-preview acceptance: synthetic bytes and intercepted API only. */
import { expect, test, type Locator, type Page } from "@playwright/test";
import { mkdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { Document, User } from "../src/types/domain";
import { textPdf } from "./pdfFixture";

test.use({ viewport: { width: 1440, height: 900 } });

const timestamp = "2026-10-28T08:00:00Z";
const uuid = (number: number) =>
  `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;
const admin: User = {
  id: uuid(1),
  full_name: "Quản trị viên kiểm thử",
  email: "admin-preview@example.test",
  role: "ADMIN",
  is_active: true,
  created_at: timestamp,
  updated_at: timestamp,
};
const owners: User[] = [2, 3].map((number) => ({
  ...admin,
  id: uuid(number),
  full_name: `Người tải ${number}`,
  email: `owner-${number}@example.test`,
  role: "LECTURER",
}));
const duplicateName = "Bài giảng gốc trùng tên.pdf";
const longName =
  "Chương 02 — Tài liệu gốc về hệ thống mạng, máy chủ, bảng biểu và nội dung dài để kiểm tra khung xem.pdf";
const firstPdf = textPdf([
  "Synthetic original A, first physical page.",
  "Synthetic original A, second physical page.",
]);
const secondPdf = textPdf([
  "Synthetic original B, first physical page.",
  "Synthetic original B, second physical page.",
  "Synthetic original B, third physical page.",
]);
const originalWord = Buffer.from(
  "PK\u0003\u0004 Synthetic original Word bytes; no extraction or conversion.\n",
);
const proofDirectory = fileURLToPath(
  new URL(
    "../../docs/verification/admin-original-preview-2026-10-28/",
    import.meta.url,
  ),
);

function document(number: number, changes: Partial<Document> = {}): Document {
  return {
    id: uuid(number),
    uploader_id: owners[0].id,
    uploader: owners[0],
    subject_id: null,
    file_name: duplicateName,
    mime_type: "application/pdf",
    file_size: firstPdf.byteLength,
    visibility: "PUBLIC",
    processing_status: "READY",
    created_at: timestamp,
    updated_at: timestamp,
    ...changes,
  };
}

type ApiState = {
  documents: Document[];
  fileRequests: { id: string; authorization: string | undefined }[];
  completedFiles: string[];
  contentRequests: string[];
  expectedContentRequests: string[];
  mutations: string[];
  unexpected: string[];
  fileStatuses: Map<string, number[]>;
  fileGates: Map<string, Promise<void>>;
};
const fixtures = new WeakMap<Page, ApiState>();

async function fixture(page: Page) {
  const state: ApiState = {
    documents: [
      document(100),
      document(101, {
        uploader_id: owners[1].id,
        uploader: owners[1],
        file_size: secondPdf.byteLength,
        processing_status: "FAILED",
        processing_error: "Synthetic extraction failure; original is intact.",
      }),
      document(102, { file_name: longName }),
      document(103, {
        file_name: "Giáo trình Word gốc.docx",
        mime_type:
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        file_size: originalWord.byteLength,
        processing_status: "FAILED",
      }),
      document(104, {
        file_name: "Bản thảo Word gốc.doc",
        mime_type: "application/msword",
        file_size: originalWord.byteLength,
        processing_status: "UPLOADED",
      }),
    ],
    fileRequests: [],
    completedFiles: [],
    contentRequests: [],
    expectedContentRequests: [],
    mutations: [],
    unexpected: [],
    fileStatuses: new Map(),
    fileGates: new Map(),
  };
  fixtures.set(page, state);
  await page.addInitScript(() =>
    sessionStorage.setItem(
      "smart-learning-rag.access-token",
      "synthetic-admin-original-preview",
    ),
  );
  // Permit local frontend assets only. An unexpected external request never runs.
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
      return collection([admin, ...owners]);
    if (path === "/documents" && method === "GET") {
      const q = (url.searchParams.get("q") ?? "").toLocaleLowerCase("vi");
      return collection(
        state.documents.filter((item) =>
          item.file_name.toLocaleLowerCase("vi").includes(q),
        ),
      );
    }
    const item = state.documents.find(
      (item) =>
        path === `/documents/${item.id}` ||
        path.startsWith(`/documents/${item.id}/`),
    );
    if (item && path.endsWith("/preview") && method === "GET") {
      expect(request.headers().authorization).toBe(
        "Bearer synthetic-admin-original-preview",
      );
      return json({ detail: "Synthetic Office preview unavailable" }, 503);
    }
    if (item && path.endsWith("/file") && method === "GET") {
      state.fileRequests.push({
        id: item.id,
        authorization: request.headers().authorization,
      });
      await state.fileGates.get(item.id);
      const status = state.fileStatuses.get(item.id)?.shift() ?? 200;
      if (status !== 200) {
        await json(
          {
            detail:
              status === 409
                ? "The original document is unavailable. Upload the document again."
                : "Forbidden",
          },
          status,
        );
      } else {
        await route.fulfill({
          headers,
          contentType: item.mime_type ?? "application/octet-stream",
          body: item.file_name.endsWith(".pdf")
            ? item.id === uuid(101)
              ? secondPdf
              : firstPdf
            : originalWord,
        });
      }
      state.completedFiles.push(item.id);
      return;
    }
    if (path.endsWith("/content")) {
      state.contentRequests.push(path);
      if (item?.id === uuid(104) && method === "GET")
        return json({ detail: "Tài liệu chưa sẵn sàng để xem nội dung." }, 409);
    }
    if (item && path === `/documents/${item.id}` && method === "GET")
      return json(item);
    // Library header counts; not what this spec checks.
    if (path === "/documents/status-counts")
      return json({
        total: 0,
        uploaded: 0,
        processing: 0,
        ready: 0,
        failed: 0,
      });
    state.unexpected.push(`${method} ${path}`);
    return json({ detail: "Unhandled synthetic request" }, 501);
  });
  return state;
}

const drawer = (page: Page) =>
  page
    .getByRole("dialog")
    .filter({ has: page.locator(".document-viewer-header") });
const row = (page: Page, name: string, ownerEmail?: string) => {
  const matching = page.locator(".admin-doc-row").filter({
    has: page.getByRole("button", { name, exact: true }),
  });
  return ownerEmail ? matching.filter({ hasText: ownerEmail }) : matching;
};
async function openDetails(
  page: Page,
  name = duplicateName,
  ownerEmail = owners[0].email,
) {
  await row(page, name, ownerEmail)
    .getByRole("button", { name, exact: true })
    .click();
  await expect(drawer(page)).toBeVisible();
  return drawer(page);
}
async function openOriginal(surface: Locator) {
  await surface.getByRole("tab", { name: "Nội dung gốc", exact: true }).click();
  await expect(
    surface.getByRole("tab", { name: "Nội dung gốc", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
}
async function renderedPage(surface: Locator, number: number) {
  const canvas = surface.getByLabel(`Nội dung PDF trang ${number}`, {
    exact: true,
  });
  await expect(canvas).toBeVisible();
  const page = surface.page();
  const more = surface.getByRole("button", {
    name: "Công cụ xem tài liệu",
    exact: true,
  });
  if (
    (await more.isVisible()) &&
    (await surface
      .locator(".document-viewer-toolbar")
      .getAttribute("data-layout")) === "mobile" &&
    !(await page.locator(".document-viewer-tools-menu").isVisible())
  )
    await more.click();
  await expect(page.getByLabel("Trang PDF", { exact: true })).toHaveValue(
    String(number),
  );
  // A visible empty canvas would not prove that the real renderer ran.
  await expect
    .poll(() =>
      canvas.evaluate((element) => {
        const node = element as HTMLCanvasElement;
        const pixels = node
          .getContext("2d")!
          .getImageData(0, 0, node.width, node.height).data;
        let dark = 0;
        let white = 0;
        for (let index = 0; index < pixels.length; index += 4) {
          if (pixels[index + 3] && pixels[index] < 180) dark++;
          if (pixels[index + 3] && pixels[index] > 245) white++;
        }
        return dark > 20 && white > 1000;
      }),
    )
    .toBe(true);
  await expect(
    page.getByRole("button", { name: "Phóng to PDF", exact: true }),
  ).toBeEnabled();
  return canvas;
}
async function noOverflow(page: Page, surface = drawer(page)) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  const box = await surface.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  expect(
    await surface.evaluate(
      (element) => element.scrollWidth <= element.clientWidth,
    ),
  ).toBe(true);
}
async function proof(page: Page, name: string) {
  await mkdir(proofDirectory, { recursive: true });
  await page.screenshot({ path: `${proofDirectory}/${name}.png` });
}

test.afterEach(async ({ page }) => {
  const api = fixtures.get(page);
  expect(
    api?.unexpected ?? [],
    "All API and network calls stay synthetic",
  ).toEqual([]);
  expect(
    api?.contentRequests ?? [],
    "Only the explicit legacy DOC view loads its indexed text",
  ).toEqual(api?.expectedContentRequests ?? []);
  expect(
    api?.mutations ?? [],
    "Viewing originals never changes documents",
  ).toEqual([]);
});

test("metadata waits for explicit original preview, renders two pages and downloads unchanged bytes", async ({
  page,
}) => {
  const api = await fixture(page);
  await page.goto("/admin/documents");
  const surface = await openDetails(page);
  await expect(
    surface.getByRole("tab", { name: "Thông tin", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(surface.getByText(uuid(100), { exact: true })).toBeVisible();
  expect(api.fileRequests).toEqual([]);
  await surface
    .getByRole("button", { name: "Xem nội dung gốc", exact: true })
    .click();
  const firstCanvas = await renderedPage(surface, 1);
  await expect(
    surface.getByLabel("Trang PDF", { exact: true }),
  ).toHaveAttribute("max", "2");
  await expect(
    surface.getByRole("button", { name: "Trang PDF trước" }),
  ).toBeDisabled();
  expect(api.fileRequests).toEqual([
    { id: uuid(100), authorization: "Bearer synthetic-admin-original-preview" },
  ]);
  const pageOne = await firstCanvas.evaluate((element) =>
    (element as HTMLCanvasElement).toDataURL(),
  );
  await surface.getByRole("button", { name: "Trang PDF tiếp" }).click();
  const secondCanvas = await renderedPage(surface, 2);
  expect(
    await secondCanvas.evaluate((element) =>
      (element as HTMLCanvasElement).toDataURL(),
    ),
  ).not.toBe(pageOne);
  await expect(
    surface.getByRole("button", { name: "Trang PDF tiếp" }),
  ).toBeDisabled();
  const initialWidth = await secondCanvas.evaluate(
    (element) => (element as HTMLCanvasElement).width,
  );
  await surface.getByRole("button", { name: "Phóng to PDF" }).click();
  await expect
    .poll(() =>
      secondCanvas.evaluate((element) => (element as HTMLCanvasElement).width),
    )
    .toBeGreaterThan(initialWidth);
  await renderedPage(surface, 2);
  await surface.getByRole("button", { name: "Thu nhỏ PDF" }).click();
  await expect
    .poll(() =>
      secondCanvas.evaluate((element) => (element as HTMLCanvasElement).width),
    )
    .toBe(initialWidth);
  await surface.getByLabel("Trang PDF", { exact: true }).fill("1");
  await renderedPage(surface, 1);
  await proof(page, "pdf-two-pages-navigation-1440");
  const downloadPromise = page.waitForEvent("download");
  await surface
    .getByRole("button", { name: "Tải tệp gốc", exact: true })
    .click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe(duplicateName);
  expect(await readFile((await download.path())!)).toEqual(firstPdf);
  expect(api.fileRequests.map((request) => request.id)).toEqual([
    uuid(100),
    uuid(100),
  ]);
});

for (const width of [1440, 900, 390]) {
  test(`original preview and nested delete fit ${width}px and cancel safely`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await fixture(page);
    await page.goto("/admin/documents");
    const surface = await openDetails(page, longName);
    await noOverflow(page, surface);
    await proof(page, `metadata-${width}`);
    await openOriginal(surface);
    await renderedPage(surface, 1);
    await noOverflow(page, surface);
    await proof(page, `original-preview-${width}`);
    await page
      .getByRole("button", { name: "Phóng to PDF", exact: true })
      .click();
    await renderedPage(surface, 1);
    await noOverflow(page, surface);
    if (await page.locator(".document-viewer-tools-menu").isVisible())
      await page.keyboard.press("Escape");
    await surface.getByRole("tab", { name: "Thông tin", exact: true }).click();
    const deleteButton = surface.getByRole("button", {
      name: "Xóa tài liệu",
      exact: true,
    });
    await deleteButton.click();
    const confirmation = page.getByRole("dialog", {
      name: "Xóa tài liệu?",
      exact: true,
    });
    await expect(confirmation).toContainText(longName);
    await expect(confirmation).toContainText(owners[0].email);
    await noOverflow(page, confirmation);
    await proof(page, `nested-delete-${width}`);
    await confirmation
      .getByRole("button", { name: "Hủy", exact: true })
      .click();
    await expect(confirmation).toHaveCount(0);
    await expect(deleteButton).toBeFocused();
    await expect(
      surface.getByRole("tab", { name: "Thông tin", exact: true }),
    ).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Escape");
    await expect(surface).toHaveCount(0);
    await expect(
      row(page, longName).getByRole("button", { name: longName, exact: true }),
    ).toBeFocused();
  });
}

for (const status of [403, 404, 409]) {
  test(`original error ${status} keeps download independent and retries explicitly`, async ({
    page,
  }) => {
    const api = await fixture(page);
    api.fileStatuses.set(uuid(100), [status]);
    await page.goto("/admin/documents");
    const surface = await openDetails(page);
    await openOriginal(surface);
    await expect(surface.getByRole("alert")).toContainText(
      status === 403
        ? "không có quyền"
        : status === 409
          ? "gốc không còn khả dụng"
          : "không còn khả dụng",
    );
    await expect(surface.locator("canvas")).toHaveCount(0);
    await expect(
      surface.getByRole("button", { name: "Tải tệp gốc", exact: true }),
    ).toBeEnabled();
    expect(api.fileRequests).toHaveLength(1);
    await proof(page, `original-error-${status}-1440`);
    const downloadPromise = page.waitForEvent("download");
    await surface
      .getByRole("button", { name: "Tải tệp gốc", exact: true })
      .click();
    expect(await readFile((await (await downloadPromise).path())!)).toEqual(
      firstPdf,
    );
    await expect(surface.getByRole("alert")).toBeVisible();
    await surface
      .getByRole("button", { name: "Thử tải lại", exact: true })
      .click();
    await renderedPage(surface, 1);
    await expect(surface.getByRole("alert")).toHaveCount(0);
    expect(api.fileRequests.map((request) => request.id)).toEqual([
      uuid(100),
      uuid(100),
      uuid(100),
    ]);
  });
}

for (const extension of ["docx", "doc"]) {
  test(`unavailable ${extension.toUpperCase()} preview keeps original download byte-identical`, async ({
    page,
  }) => {
    const api = await fixture(page);
    const item = api.documents.find((item) =>
      item.file_name.endsWith(`.${extension}`),
    )!;
    await page.goto("/admin/documents");
    const surface = await openDetails(page, item.file_name);
    await openOriginal(surface);
    // Native-engine failure must leave original download available without
    // silently switching to HTML/text. Native success has its own browser suite.
    await expect(
      surface.getByRole("heading", { name: "Không xem được tài liệu Word" }),
    ).toBeVisible();
    await expect(surface.getByRole("alert")).toBeVisible();
    await expect(surface.locator("canvas, iframe, object, embed")).toHaveCount(
      0,
    );
    expect(api.fileRequests).toEqual([]);
    expect(api.contentRequests).toEqual([]);
    const downloadPromise = page.waitForEvent("download");
    await surface
      .getByRole("button", { name: "Tải tệp gốc", exact: true })
      .click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe(item.file_name);
    expect(await readFile((await download.path())!)).toEqual(originalWord);
    expect(api.fileRequests.map((request) => request.id)).toEqual([item.id]);
  });
}

test("returning to metadata and reopening resets page and zoom before another explicit fetch", async ({
  page,
}) => {
  const api = await fixture(page);
  await page.goto("/admin/documents");
  let surface = await openDetails(page);
  await openOriginal(surface);
  const first = await renderedPage(surface, 1);
  const initialWidth = await first.evaluate(
    (element) => (element as HTMLCanvasElement).width,
  );
  await surface.getByRole("button", { name: "Trang PDF tiếp" }).click();
  await renderedPage(surface, 2);
  await surface.getByRole("button", { name: "Phóng to PDF" }).click();
  await renderedPage(surface, 2);
  await surface.getByRole("tab", { name: "Thông tin", exact: true }).click();
  await expect(surface.locator("canvas")).toHaveCount(0);
  expect(api.fileRequests).toHaveLength(1);
  await openOriginal(surface);
  const reset = await renderedPage(surface, 1);
  expect(
    await reset.evaluate((element) => (element as HTMLCanvasElement).width),
  ).toBe(initialWidth);
  expect(api.fileRequests).toHaveLength(2);
  await surface
    .getByRole("button", { name: "Đóng chi tiết tài liệu", exact: true })
    .click();
  surface = await openDetails(page);
  await expect(
    surface.getByRole("tab", { name: "Thông tin", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(surface.locator("canvas")).toHaveCount(0);
  expect(api.fileRequests).toHaveLength(2);
  await openOriginal(surface);
  await renderedPage(surface, 1);
  expect(api.fileRequests).toHaveLength(3);
});

test("a late original response cannot replace a different document with the same filename", async ({
  page,
}) => {
  const api = await fixture(page);
  let releaseFirst!: () => void;
  api.fileGates.set(
    uuid(100),
    new Promise<void>((resolve) => {
      releaseFirst = resolve;
    }),
  );
  try {
    await page.goto("/admin/documents");
    const firstSurface = await openDetails(page);
    await openOriginal(firstSurface);
    await expect(firstSurface.getByRole("status")).toContainText(
      "Đang tải tệp PDF gốc",
    );
    await expect.poll(() => api.fileRequests.length).toBe(1);
    await firstSurface
      .getByRole("button", { name: "Đóng chi tiết tài liệu", exact: true })
      .click();
    const secondSurface = await openDetails(
      page,
      duplicateName,
      owners[1].email,
    );
    await expect(
      secondSurface.getByText(uuid(101), { exact: true }),
    ).toBeVisible();
    await openOriginal(secondSurface);
    await renderedPage(secondSurface, 1);
    await expect(
      secondSurface.getByLabel("Trang PDF", { exact: true }),
    ).toHaveAttribute("max", "3");
    const lateResponse = page.waitForResponse((response) =>
      response.url().endsWith(`/documents/${uuid(100)}/file`),
    );
    releaseFirst();
    await lateResponse;
    await page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
    await expect(
      secondSurface.getByLabel("Trang PDF", { exact: true }),
    ).toHaveAttribute("max", "3");
    await secondSurface.getByLabel("Trang PDF", { exact: true }).fill("3");
    await renderedPage(secondSurface, 3);
    expect(api.fileRequests.map((request) => request.id)).toEqual([
      uuid(100),
      uuid(101),
    ]);
    await proof(page, "same-name-distinct-document-late-response-1440");
  } finally {
    releaseFirst();
  }
});
