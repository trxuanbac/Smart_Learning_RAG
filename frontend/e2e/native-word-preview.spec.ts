import { origin } from "./origin";
/** Native-first Word coverage; real PNGs contain only synthetic test paragraphs. */
import { expect, test, type Locator, type Page } from "@playwright/test";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import type {
  Document,
  NativeWordPage,
  NativeWordPreview,
  User,
} from "../src/types/domain";
import { learningDocx, wordFixtureTitle } from "./wordFixture";

const assets = JSON.parse(
  await readFile(
    new URL("./fixtures/native-word-pages.json", import.meta.url),
    "utf8",
  ),
) as {
  provenance: string;
  pages: (NativeWordPage & { file: string; sha256: string })[];
};
const rasters = await Promise.all(
  assets.pages.map((item) =>
    readFile(new URL(`./fixtures/${item.file}`, import.meta.url)),
  ),
);
const hashes = rasters.map((bytes) =>
  createHash("sha256").update(bytes).digest("hex"),
);
const time = "2026-10-31T10:00:00Z";
const id = (number: number) =>
  `80000000-0000-4000-8000-${String(number).padStart(12, "0")}`;
const filename = "Bài học tổng hợp phân trang Word.docx";
const mime =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const original = learningDocx();
const token = "synthetic-native-word-browser";
const admin: User = {
  id: id(1),
  full_name: "Quản trị viên Word",
  email: "native-admin@example.test",
  role: "ADMIN",
  is_active: true,
  created_at: time,
  updated_at: time,
};
const owners: User[] = [2, 3].map((number) => ({
  ...admin,
  id: id(number),
  full_name: `Người tải tổng hợp ${number}`,
  email: `native-owner-${number}@example.test`,
  role: "LECTURER",
}));
const documents: Document[] = owners.map((owner, index) => ({
  id: id(100 + index),
  uploader_id: owner.id,
  uploader: owner,
  subject_id: null,
  file_name: filename,
  mime_type: mime,
  file_size: original.length,
  visibility: "PUBLIC",
  processing_status: "READY",
  created_at: time,
  updated_at: time,
}));
const version = (documentId: string) =>
  (documentId === documents[0].id ? "a" : "b").repeat(64);
function manifest(document: Document): NativeWordPreview {
  return {
    document_id: document.id,
    document_name: document.file_name,
    preview_id: version(document.id),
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
  };
}
type State = {
  reads: { path: string; query: string; authorization?: string }[];
  statuses: Map<string, number[]>;
  gates: Map<string, Promise<void>>;
  completed: string[];
  unexpected: string[];
  mutations: string[];
};
type BlobAudit = { created: string[]; revoked: string[] };
const fixtures = new WeakMap<Page, State>();

async function fixture(page: Page) {
  const state: State = {
    reads: [],
    statuses: new Map(),
    gates: new Map(),
    completed: [],
    unexpected: [],
    mutations: [],
  };
  fixtures.set(page, state);
  await page.addInitScript((value) => {
    sessionStorage.setItem("smart-learning-rag.access-token", value);
    const audit: BlobAudit = { created: [], revoked: [] };
    (
      window as unknown as { nativeWordBlobAudit: BlobAudit }
    ).nativeWordBlobAudit = audit;
    const create = URL.createObjectURL.bind(URL),
      revoke = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (blob) => {
      const url = create(blob);
      if (blob instanceof Blob && blob.type === "image/png")
        audit.created.push(url);
      return url;
    };
    URL.revokeObjectURL = (url) => {
      audit.revoked.push(url);
      revoke(url);
    };
  }, token);
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    state.unexpected.push(`External: ${url.origin}${url.pathname}`);
    return route.abort();
  });
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request(),
      url = new URL(request.url()),
      path = url.pathname.replace(/^\/api\/v1/, "");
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
      return json({ detail: "Read-only native fixture" }, 405);
    }
    if (path === "/auth/me") return json(admin);
    if (path === "/subjects") return collection([]);
    if (path === "/users") return collection([admin, ...owners]);
    if (path === "/documents") return collection(documents);
    const document = documents.find(
      (item) =>
        path === `/documents/${item.id}` ||
        path.startsWith(`/documents/${item.id}/`),
    );
    if (document && path === `/documents/${document.id}`) return json(document);
    if (
      document &&
      (path === `/documents/${document.id}/preview` ||
        /\/preview\/pages\/\d+$/.test(path) ||
        path === `/documents/${document.id}/file`)
    ) {
      state.reads.push({
        path,
        query: url.search,
        authorization: request.headers().authorization,
      });
      await state.gates.get(path);
      const status = state.statuses.get(path)?.shift() ?? 200;
      if (status !== 200)
        await json({ detail: "Synthetic native renderer unavailable" }, status);
      else if (path.endsWith("/preview")) await json(manifest(document));
      else if (path.endsWith("/file"))
        await route.fulfill({ headers, contentType: mime, body: original });
      else {
        const number = Number(path.split("/").at(-1));
        if (url.searchParams.get("preview_id") !== version(document.id)) {
          state.unexpected.push("Wrong preview version");
          return json({ detail: "Wrong version" }, 409);
        }
        if (number < 1 || number > rasters.length) {
          state.unexpected.push("Invalid page");
          return json({ detail: "Page unavailable" }, 404);
        }
        await route.fulfill({
          headers,
          contentType: "image/png",
          body: rasters[number - 1],
        });
      }
      state.completed.push(path);
      return;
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
    state.unexpected.push(`Unknown API: ${path}`);
    return json({ detail: "Unknown synthetic API" }, 501);
  });
  return state;
}
async function openOriginal(page: Page, owner = 0) {
  await page
    .locator(".admin-doc-row")
    .filter({ hasText: owners[owner].email })
    .getByRole("button", { name: filename, exact: true })
    .click();
  const dialog = page.getByRole("dialog", {
    name: filename,
    exact: true,
  });
  await dialog.getByRole("tab", { name: "Nội dung gốc", exact: true }).click();
  return dialog;
}
/** Small-container controls live in a body portal; the document itself stays mounted. */
async function control(
  page: Page,
  dialog: Locator,
  name: string,
  role: "button" | "spinbutton" = "button",
) {
  await expect(
    dialog.getByRole("toolbar", { name: "Điều khiển Word", exact: true }),
  ).toBeVisible();
  const direct = dialog.getByRole(role, { name, exact: true });
  if (await direct.isVisible()) return direct;
  const menu = page.locator(".document-viewer-tools-menu");
  if (!(await menu.isVisible()))
    await dialog
      .getByRole("button", { name: "Công cụ xem tài liệu", exact: true })
      .click();
  const action = menu.getByRole(role, { name, exact: true });
  await expect(action).toBeVisible();
  return action;
}
async function zoomValue(page: Page, dialog: Locator) {
  const direct = dialog.getByLabel("Tỷ lệ Word", { exact: true });
  if (await direct.isVisible()) return direct;
  await control(page, dialog, "Phóng to Word");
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
async function ready(page: Page, dialog: Locator) {
  await expect(
    await control(page, dialog, "Trang Word", "spinbutton"),
  ).toBeEnabled();
  await closeTools(page);
  const header = dialog.locator(".document-viewer-header");
  await expect(
    header.getByRole("heading", { name: filename, exact: true }),
  ).toHaveAttribute("title", filename);
  await expect(
    dialog.getByText("Chi tiết tài liệu", { exact: true }),
  ).toHaveCount(0);
  await expect(
    dialog.locator(".admin-doc-drawer-body").getByRole("toolbar"),
  ).toHaveCount(0);
  const image = dialog.getByRole("img", {
    name: "Trang Word 1 / 3",
    exact: true,
  });
  await expect(image).toBeVisible();
  await expect
    .poll(() =>
      image.evaluate((element) => (element as HTMLImageElement).naturalWidth),
    )
    .toBe(assets.pages[0].pixel_width);
  return image;
}
async function contained(page: Page, dialog: Locator) {
  const box = (await dialog.boundingBox())!,
    viewport = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(15);
  expect(box.y).toBeGreaterThanOrEqual(15);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width - 15);
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height - 15);
  expect(
    await dialog.evaluate(
      (element) => element.scrollWidth <= element.clientWidth,
    ),
  ).toBe(true);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  const host = dialog.locator(".document-viewer-toolbar-host"),
    toolbar = host.getByRole("toolbar", {
      name: "Điều khiển Word",
      exact: true,
    });
  await expect(toolbar).toBeVisible();
  const bound = (await host.boundingBox())!;
  for (const button of await toolbar.getByRole("button").all()) {
    const control = (await button.boundingBox())!;
    expect(control.x).toBeGreaterThanOrEqual(bound.x - 1);
    expect(control.x + control.width).toBeLessThanOrEqual(
      bound.x + bound.width + 1,
    );
  }
  expect(
    (await dialog.locator(".native-word-scroll").boundingBox())!.height,
  ).toBeGreaterThan(250);
}
async function screenshot(page: Page, name: string) {
  const directory = `${tmpdir()}/smart-learning-rag-native-word-browser`;
  await mkdir(directory, { recursive: true });
  await page.screenshot({ path: `${directory}/${name}.png` });
}
const audit = (page: Page) =>
  page.evaluate(
    () =>
      (window as unknown as { nativeWordBlobAudit: BlobAudit })
        .nativeWordBlobAudit,
  );

test.use({ viewport: { width: 1440, height: 900 } });
test.afterEach(async ({ page }) => {
  const state = fixtures.get(page);
  expect(
    state?.unexpected ?? [],
    "No external viewer, LLM, unknown API, or wrong preview version",
  ).toEqual([]);
  expect(state?.mutations ?? [], "Viewing cannot mutate records").toEqual([]);
  for (const read of state?.reads ?? []) {
    expect(read.authorization).toBe(`Bearer ${token}`);
    expect(read.query).not.toContain(token);
  }
});

test("native Word uses authenticated images first and preserves source CSS geometry at 100%", async ({
  page,
}) => {
  const state = await fixture(page);
  await page.goto("/admin/documents");
  const dialog = await openOriginal(page);
  await ready(page, dialog);
  expect(new Set(hashes).size).toBe(3);
  expect(hashes).toEqual(assets.pages.map((item) => item.sha256));
  expect(assets.provenance).toContain("synthetic");
  await expect(dialog.getByLabel("Tỷ lệ Word", { exact: true })).toHaveText(
    "100%",
  );
  const sheet = (await dialog.locator('[data-word-page="1"]').boundingBox())!;
  expect(sheet.width).toBeCloseTo(assets.pages[0].width, 1);
  expect(sheet.height).toBeCloseTo(assets.pages[0].height, 1);
  expect(Math.abs(sheet.width - assets.pages[0].pixel_width)).toBeGreaterThan(
    1,
  );
  await expect(dialog.locator("iframe, canvas")).toHaveCount(0);
  await expect(dialog.getByLabel("Trang PDF", { exact: true })).toHaveCount(0);
  expect(state.reads.map((read) => read.path)).toEqual([
    `/documents/${documents[0].id}/preview`,
    `/documents/${documents[0].id}/preview/pages/1`,
    `/documents/${documents[0].id}/preview/pages/2`,
  ]);
  await screenshot(page, "native-word-original-100");
});

test("three real distinct native pages support next, previous and direct jumps", async ({
  page,
}) => {
  const state = await fixture(page);
  await page.goto("/admin/documents");
  const dialog = await openOriginal(page);
  await ready(page, dialog);
  const input = dialog.getByRole("spinbutton", {
    name: "Trang Word",
    exact: true,
  });
  await expect(input).toHaveAttribute("max", "3");
  await expect(
    dialog.getByRole("button", { name: "Trang Word trước", exact: true }),
  ).toBeDisabled();
  await input.fill("3");
  await expect(input).toHaveValue("3");
  const third = dialog.getByRole("img", {
    name: "Trang Word 3 / 3",
    exact: true,
  });
  await expect(third).toBeVisible();
  await expect
    .poll(() =>
      third.evaluate((element) => (element as HTMLImageElement).naturalWidth),
    )
    .toBe(assets.pages[2].pixel_width);
  expect((await third.getAttribute("src"))!.startsWith("blob:")).toBe(true);
  await expect(
    dialog.getByRole("button", { name: "Trang Word tiếp theo", exact: true }),
  ).toBeDisabled();
  await dialog
    .getByRole("button", { name: "Trang Word trước", exact: true })
    .click();
  await expect(input).toHaveValue("2");
  await dialog
    .getByRole("button", { name: "Trang Word tiếp theo", exact: true })
    .click();
  await expect(input).toHaveValue("3");
  await expect
    .poll(async () => (await audit(page)).revoked.length)
    .toBeGreaterThan(0);
  expect(
    state.reads.filter((read) => read.path.endsWith("/preview")),
  ).toHaveLength(1);
  expect(state.reads.some((read) => /\/(file|content)$/.test(read.path))).toBe(
    false,
  );
  await screenshot(page, "native-word-page-three");
});

test("native zoom, fit-width, expansion and wheel retain a bounded continuous reader", async ({
  page,
}) => {
  await fixture(page);
  await page.goto("/admin/documents");
  const dialog = await openOriginal(page);
  await ready(page, dialog);
  const input = dialog.getByRole("spinbutton", {
    name: "Trang Word",
    exact: true,
  });
  await input.fill("2");
  await dialog
    .getByRole("button", { name: "Phóng to Word", exact: true })
    .click();
  await expect(dialog.getByLabel("Tỷ lệ Word", { exact: true })).toHaveText(
    "125%",
  );
  await dialog
    .getByRole("button", { name: "Mở rộng khung tài liệu", exact: true })
    .click();
  await expect(dialog.getByLabel("Tỷ lệ Word", { exact: true })).toHaveText(
    "100%",
  );
  await expect(input).toHaveValue("2");
  const scroller = dialog.locator(".native-word-scroll");
  await dialog
    .getByRole("button", { name: "Vừa chiều ngang Word", exact: true })
    .click();
  const expected = await scroller.evaluate(
    (element, width) => Math.round(((element.clientWidth - 32) / width) * 100),
    assets.pages[0].width,
  );
  await expect(dialog.getByLabel("Tỷ lệ Word", { exact: true })).toHaveText(
    `${expected}%`,
  );
  expect(
    (await dialog.locator('[data-word-page="2"]').boundingBox())!.width,
  ).toBeLessThanOrEqual(
    await scroller.evaluate((element) => element.clientWidth),
  );
  await input.fill("1");
  const box = (await scroller.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 2300);
  await expect
    .poll(() => scroller.evaluate((element) => element.scrollTop))
    .toBeGreaterThan(0);
  await expect.poll(() => input.inputValue()).not.toBe("1");
  expect(await page.evaluate(() => document.documentElement.scrollTop)).toBe(0);
  await screenshot(page, "native-word-expanded-fit-scroll");
  await scroller.focus();
  await page.keyboard.press("Escape");
  await expect(
    dialog.getByRole("button", { name: "Mở rộng khung tài liệu", exact: true }),
  ).toBeVisible();
  await expect(dialog).toBeVisible();
});

for (const width of [390, 900]) {
  test(`native Word portal controls and reader fit ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await fixture(page);
    await page.goto("/admin/documents");
    const dialog = await openOriginal(page);
    await ready(page, dialog);
    await contained(page, dialog);
    const button = await control(page, dialog, "Thông tin bản xem Word");
    await button.focus();
    await page.keyboard.press("Enter");
    const info = page.getByRole("dialog", {
      name: "Thông tin bản xem Word",
      exact: true,
    });
    await expect(info).toContainText("LibreOffice");
    await expect(info).toContainText("Microsoft Word");
    await page.keyboard.press("Escape");
    await expect(info).toHaveCount(0);
    await expect(button).toBeFocused();
    await expect(dialog).toBeVisible();
    await (await control(page, dialog, "Vừa chiều ngang Word")).click();
    await closeTools(page);
    expect(
      await dialog
        .locator(".native-word-scroll")
        .evaluate((element) => element.scrollWidth - element.clientWidth),
    ).toBeLessThanOrEqual(1);
    await screenshot(page, `native-word-fit-${width}`);
    await (await control(page, dialog, "Mở rộng khung tài liệu")).click();
    await expect(await zoomValue(page, dialog)).toHaveText("100%");
    await closeTools(page);
    await contained(page, dialog);
    await screenshot(page, `native-word-expanded-${width}`);
  });
}

test("native permission failure offers retry without automatically parsing approximate Word", async ({
  page,
}) => {
  const state = await fixture(page);
  state.statuses.set(`/documents/${documents[0].id}/preview`, [403]);
  await page.goto("/admin/documents");
  const dialog = await openOriginal(page);
  await expect(dialog.getByRole("alert")).toContainText("quyền");
  await expect(dialog.locator("iframe, img")).toHaveCount(0);
  expect(state.reads).toHaveLength(1);
  await expect(
    dialog.getByRole("button", {
      name: "Xem bản văn bản gần đúng",
      exact: true,
    }),
  ).toBeVisible();
  await screenshot(page, "native-word-forbidden");
  await dialog
    .getByRole("button", { name: "Thử xem lại Word", exact: true })
    .click();
  await ready(page, dialog);
  expect(state.reads.some((read) => /\/(file|content)$/.test(read.path))).toBe(
    false,
  );
});

test("approximate parsing requires explicit choice after native generation is unavailable", async ({
  page,
}) => {
  const state = await fixture(page);
  state.statuses.set(`/documents/${documents[0].id}/preview`, [503]);
  await page.goto("/admin/documents");
  const dialog = await openOriginal(page);
  await expect(dialog.getByRole("alert")).toBeVisible();
  await expect(dialog.locator("iframe, img")).toHaveCount(0);
  expect(state.reads).toHaveLength(1);
  await dialog
    .getByRole("button", { name: "Xem bản văn bản gần đúng", exact: true })
    .click();
  const frame = dialog.frameLocator(
    `iframe[title="Bản xem Word — ${filename}"]`,
  );
  await expect(
    frame.getByText(wordFixtureTitle, { exact: true }),
  ).toBeVisible();
  await expect(
    frame.getByRole("cell", { name: "NL-DB-01", exact: true }),
  ).toBeVisible();
  expect(state.reads.map((read) => read.path)).toEqual([
    `/documents/${documents[0].id}/preview`,
    `/documents/${documents[0].id}/file`,
  ]);
  await screenshot(page, "native-word-explicit-approximation");
});

test("close and switch ignore late native responses and release all page object URLs", async ({
  page,
}) => {
  const state = await fixture(page),
    firstManifest = `/documents/${documents[0].id}/preview`;
  let releaseManifest!: () => void, releasePage!: () => void;
  state.gates.set(
    firstManifest,
    new Promise<void>((resolve) => {
      releaseManifest = resolve;
    }),
  );
  try {
    await page.goto("/admin/documents");
    const first = await openOriginal(page);
    await expect
      .poll(() => state.reads.some((read) => read.path === firstManifest))
      .toBe(true);
    await first
      .getByRole("button", { name: "Đóng chi tiết tài liệu", exact: true })
      .click();
    const second = await openOriginal(page, 1);
    await ready(page, second);
    releaseManifest();
    await expect.poll(() => state.completed.includes(firstManifest)).toBe(true);
    expect(
      state.reads
        .filter((read) => read.path.includes("/preview/pages/"))
        .every((read) =>
          read.path.startsWith(`/documents/${documents[1].id}/`),
        ),
    ).toBe(true);
    await screenshot(page, "native-word-stale-manifest-ignored");
    await second
      .getByRole("button", { name: "Đóng chi tiết tài liệu", exact: true })
      .click();
    await expect
      .poll(async () => {
        const value = await audit(page);
        return value.created.filter((url) => !value.revoked.includes(url))
          .length;
      })
      .toBe(0);
    state.gates.delete(firstManifest);
    const firstPage = `/documents/${documents[0].id}/preview/pages/1`;
    state.gates.set(
      firstPage,
      new Promise<void>((resolve) => {
        releasePage = resolve;
      }),
    );
    const reopened = await openOriginal(page);
    await expect
      .poll(() => state.reads.some((read) => read.path === firstPage))
      .toBe(true);
    await expect(
      reopened.getByRole("img", { name: "Trang Word 2 / 3", exact: true }),
    ).toBeAttached();
    await reopened
      .getByRole("button", { name: "Đóng chi tiết tài liệu", exact: true })
      .click();
    const count = (await audit(page)).created.length;
    releasePage();
    await expect.poll(() => state.completed.includes(firstPage)).toBe(true);
    await expect
      .poll(async () => {
        const value = await audit(page);
        return value.created.filter((url) => !value.revoked.includes(url))
          .length;
      })
      .toBe(0);
    expect((await audit(page)).created.length).toBe(count);
  } finally {
    releaseManifest?.();
    releasePage?.();
  }
});
