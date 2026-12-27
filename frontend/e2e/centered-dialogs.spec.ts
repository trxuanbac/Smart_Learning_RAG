import { origin, localhost } from "./origin";
/** Modal geometry acceptance uses synthetic API responses and a real two-page PDF. */
import { expect, test, type Locator, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type {
  Conversation,
  Document,
  Message,
  User,
} from "../src/types/domain";
import { textPdf } from "./pdfFixture";

const timestamp = "2026-10-28T08:00:00Z";
const uuid = (number: number) =>
  `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;
const user: User = {
  id: uuid(1),
  full_name: "Người dùng kiểm thử khung hội thoại",
  email: `${"owner.with.a.very.long.account.name.".repeat(4)}@example.test`,
  role: "ADMIN",
  is_active: true,
  created_at: timestamp,
  updated_at: timestamp,
};
const fileName =
  "Tài liệu kiểm thử — " +
  "Tên tệp dài không làm tràn cửa sổ chi tiết. ".repeat(5) +
  ".pdf";
const pdf = textPdf([
  "Synthetic centered modal: first physical page.",
  "Synthetic centered modal: second physical page.",
]);
const item: Document = {
  id: uuid(100),
  uploader_id: user.id,
  uploader: user,
  subject_id: null,
  file_name: fileName,
  mime_type: "application/pdf",
  file_size: pdf.byteLength,
  visibility: "PUBLIC",
  processing_status: "FAILED",
  processing_error: "Synthetic processing error. ".repeat(45),
  created_at: timestamp,
  updated_at: timestamp,
};
const conversation: Conversation = {
  id: uuid(200),
  user_id: user.id,
  title: "Hội thoại tổng hợp tài liệu kiểm thử",
  scope: "DOCUMENT",
  subject_id: null,
  document_id: item.id,
  created_at: timestamp,
  updated_at: timestamp,
};
const answer: Message = {
  id: uuid(201),
  conversation_id: conversation.id,
  role: "ASSISTANT",
  content: "Nội dung trả lời kiểm thử có tài liệu tham chiếu.",
  created_at: timestamp,
  evidence_status: "CITED",
  sources: [
    {
      id: uuid(202),
      document_id: item.id,
      document_chunk_id: null,
      document_name: fileName,
      chunk_id: uuid(203),
      page_number: 1,
      score: 0.9,
      rank: 1,
      text: "Đoạn tham chiếu dài để kiểm tra cuộn nội dung. ".repeat(45),
    },
  ],
};
const proofDirectory = fileURLToPath(
  new URL(
    "../../docs/verification/centered-dialogs-2026-10-28/",
    import.meta.url,
  ),
);
const fixtures = new WeakMap<
  Page,
  { unexpected: string[]; mutations: string[] }
>();

async function fixture(page: Page, role: User["role"] = "ADMIN") {
  const state = { unexpected: [] as string[], mutations: [] as string[] };
  fixtures.set(page, state);
  await page.addInitScript(() => {
    sessionStorage.setItem(
      "smart-learning-rag.access-token",
      "synthetic-centered-dialogs",
    );
  });
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if ([origin, localhost].includes(url.origin)) return route.continue();
    state.unexpected.push(`External request: ${url.origin}${url.pathname}`);
    return route.abort();
  });
  await page.route("**/api/v1/**", (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace(/^\/api\/v1/, "");
    const method = request.method();
    const headers = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "authorization,content-type",
      "access-control-allow-methods": "GET,POST,PATCH,DELETE,OPTIONS",
      "access-control-expose-headers": "X-Total-Count",
    };
    const json = (body: unknown, status = 200) =>
      route.fulfill({ headers, status, json: body });
    const rows = (body: unknown[]) =>
      route.fulfill({
        headers: { ...headers, "X-Total-Count": String(body.length) },
        json: body,
      });
    if (method === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (method !== "GET") state.mutations.push(`${method} ${path}`);
    if (path === "/study-sets" && method === "GET") return json([]);
    if (path === "/auth/me" && method === "GET") return json({ ...user, role });
    if (path === "/subjects" && method === "GET") return rows([]);
    if (path === "/users" && method === "GET") return rows([{ ...user, role }]);
    if (path === "/documents" && method === "GET") return rows([item]);
    if (path === `/documents/${item.id}` && method === "GET") return json(item);
    if (path === `/documents/${item.id}/file` && method === "GET")
      return route.fulfill({
        headers,
        contentType: "application/pdf",
        body: pdf,
      });
    if (path === "/conversations" && method === "GET")
      return rows([conversation]);
    if (path === `/conversations/${conversation.id}` && method === "GET")
      return json({ ...conversation, messages: [answer] });
    if (path === "/auth/account" && method === "GET")
      return json({
        has_password: true,
        google_linked: false,
        password_reset_enabled: false,
      });
    if (path === "/auth/usage" && method === "GET")
      return json({ enabled: false });
    if (path === "/auth/google/config" && method === "GET")
      return json({ enabled: false, client_id: null, nonce: null });
    if (path === "/auth/recovery/config" && method === "GET")
      return json({ enabled: false });
    if (path === "/notebook/saved" && method === "GET") return json({});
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

const detail = (page: Page) =>
  page
    .getByRole("dialog")
    .filter({ has: page.locator(".document-viewer-header") });
const fileTrigger = (page: Page) =>
  page.getByRole("button", { name: fileName, exact: true });

/** A tool may live in the header or its responsive More popover. */
async function viewerControl(surface: Locator, name: string) {
  await expect(surface.locator(".document-viewer-toolbar")).toBeVisible();
  const direct = surface.getByRole("button", { name, exact: true });
  if (await direct.isVisible()) return direct;
  const menu = surface.page().locator(".document-viewer-tools-menu");
  if (!(await menu.isVisible()))
    await surface
      .getByRole("button", { name: "Công cụ xem tài liệu", exact: true })
      .click();
  const result = menu.getByRole("button", { name, exact: true });
  await expect(result).toBeVisible();
  return result;
}

async function closeViewerTools(surface: Locator) {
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

async function centered(page: Page, surface: Locator) {
  await expect(surface).toBeVisible();
  const viewport = page.viewportSize()!;
  const gutter = 16;
  // Wait for the open animation to settle before measuring.
  await expect
    .poll(async () => {
      const current = await surface.boundingBox();
      return current
        ? Math.abs(current.y + current.height / 2 - viewport.height / 2)
        : Infinity;
    })
    .toBeLessThanOrEqual(2);
  const box = (await surface.boundingBox())!;
  expect(
    Math.abs(box.x + box.width / 2 - viewport.width / 2),
    "horizontal modal center",
  ).toBeLessThanOrEqual(2);
  expect(
    Math.abs(box.y + box.height / 2 - viewport.height / 2),
    "vertical modal center",
  ).toBeLessThanOrEqual(2);
  expect(box.x, "left viewport gutter").toBeGreaterThanOrEqual(gutter - 1);
  expect(box.y, "top viewport gutter").toBeGreaterThanOrEqual(gutter - 1);
  expect(box.x + box.width, "right viewport gutter").toBeLessThanOrEqual(
    viewport.width - gutter + 1,
  );
  expect(box.y + box.height, "bottom viewport gutter").toBeLessThanOrEqual(
    viewport.height - gutter + 1,
  );
  expect(
    await surface.evaluate((node) => node.scrollWidth <= node.clientWidth + 1),
    "modal text wraps within its surface",
  ).toBe(true);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    "page has no horizontal overflow",
  ).toBe(true);
  return box;
}

async function proof(page: Page, name: string) {
  await mkdir(proofDirectory, { recursive: true });
  await page.screenshot({ path: `${proofDirectory}/${name}.png` });
}

async function renderedPdf(surface: Locator, number = 1) {
  const canvas = surface.getByLabel(`Nội dung PDF trang ${number}`, {
    exact: true,
  });
  await expect(canvas).toBeVisible();
  await expect
    .poll(() =>
      canvas.evaluate((element) => {
        const node = element as HTMLCanvasElement;
        if (!node.width || !node.height) return false;
        const pixels = node
          .getContext("2d")!
          .getImageData(0, 0, node.width, node.height).data;
        let white = 0;
        let ink = 0;
        for (let index = 0; index < pixels.length; index += 4) {
          if (pixels[index + 3] && pixels[index] > 245) white++;
          if (pixels[index + 3] && pixels[index] < 245) ink++;
        }
        // At small fit-page scales, text becomes antialiased gray. Require
        // real ink and paper relative to the canvas, rather than a fixed
        // count of solid black pixels that only works at larger zoom levels.
        const area = node.width * node.height;
        return (
          ink >= Math.max(1, Math.min(20, Math.floor(area / 1000))) &&
          white > Math.min(1000, area / 4)
        );
      }),
    )
    .toBe(true);
  return canvas;
}

async function fitsPdf(surface: Locator, number = 1) {
  await (await viewerControl(surface, "Vừa trang PDF")).click();
  const canvas = await renderedPdf(surface, number);
  await expect
    .poll(
      async () => {
        const [paper, reader] = await Promise.all([
          canvas.boundingBox(),
          surface.locator(".pdf-page-scroll").boundingBox(),
        ]);
        return (
          !!paper &&
          !!reader &&
          reader.height > 30 &&
          paper.x >= reader.x - 1 &&
          paper.y >= reader.y - 1 &&
          paper.x + paper.width <= reader.x + reader.width + 2 &&
          paper.y + paper.height <= reader.y + reader.height + 2
        );
      },
      { message: "The real PDF page fits inside the reading viewport" },
    )
    .toBe(true);
  await closeViewerTools(surface);
}

async function focusStaysInside(page: Page, surface: Locator, count = 12) {
  for (let index = 0; index < count; index++) {
    await page.keyboard.press("Tab");
    const state = await surface.evaluate((node) => {
      const active = document.activeElement;
      return {
        inside:
          node.contains(active) ||
          (node.classList.contains("admin-doc-drawer") &&
            !!document
              .querySelector(".document-viewer-tools-menu")
              ?.contains(active)),
        active: active?.outerHTML.slice(0, 450),
      };
    });
    expect(
      state.inside,
      `keyboard focus at step ${index}: ${state.active}`,
    ).toBe(true);
  }
}

async function scrollsInside(surface: Locator) {
  expect(
    await surface.evaluate(
      (node) => node.scrollHeight > node.clientHeight + 10,
    ),
    "long body actually overflows",
  ).toBe(true);
  await surface.evaluate((node) => {
    node.scrollTop = 100;
  });
  expect(
    await surface.evaluate((node) => node.scrollTop),
    "long body can scroll",
  ).toBeGreaterThan(0);
  await surface.evaluate((node) => {
    node.scrollTop = 0;
  });
}

test.afterEach(async ({ page }) => {
  expect(
    fixtures.get(page)?.unexpected ?? [],
    "Network stays synthetic",
  ).toEqual([]);
  expect(
    fixtures.get(page)?.mutations ?? [],
    "Cancel and preview do not change data",
  ).toEqual([]);
});

for (const width of [1440, 900, 390]) {
  test(`admin details, original PDF and nested delete stay centered at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await fixture(page);
    await page.goto("/admin/documents");
    await fileTrigger(page).click();
    const surface = detail(page);
    await centered(page, surface);
    await scrollsInside(surface.locator(".admin-doc-drawer-body"));
    await proof(page, `admin-metadata-${width}`);
    await surface
      .getByRole("tab", { name: "Nội dung gốc", exact: true })
      .click();
    await renderedPdf(surface);
    await centered(page, surface);
    await fitsPdf(surface);
    await proof(page, `admin-original-${width}`);
    const expand = await viewerControl(surface, "Mở rộng khung tài liệu");
    const originalReaderHeight = (await surface
      .locator(".pdf-page-scroll")
      .boundingBox())!.height;
    await expand.focus();
    await page.keyboard.press("Enter");
    const collapse = await viewerControl(surface, "Thu gọn khung tài liệu");
    await expect(collapse).toBeFocused();
    await centered(page, surface);
    expect(
      (await surface.locator(".pdf-page-scroll").boundingBox())!.height,
    ).toBeGreaterThanOrEqual(originalReaderHeight - 1);
    await fitsPdf(surface);
    await focusStaysInside(page, surface);
    await proof(page, `admin-expanded-${width}`);
    await closeViewerTools(surface);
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
    await centered(page, surface);
    // Administrative actions live in Information; the reading surface stays uncluttered.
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
    await centered(page, confirmation);
    await expect(confirmation).toContainText(fileName);
    await expect(confirmation).toContainText(user.email);
    expect(
      await confirmation.evaluate((node) => {
        const box = node.getBoundingClientRect();
        return node.contains(
          document.elementFromPoint(
            box.x + box.width / 2,
            box.y + box.height / 2,
          ),
        );
      }),
      "nested confirmation receives pointer hits above the original reader",
    ).toBe(true);
    const zOrder = await page
      .locator(
        ".admin-doc-drawer, .admin-doc-delete-dialog, .admin-doc-delete-overlay",
      )
      .evaluateAll((nodes) =>
        nodes.map((node) => ({
          className: node.className,
          z: Number(getComputedStyle(node).zIndex),
        })),
      );
    const parent = zOrder.find((node) =>
      node.className.includes("admin-doc-drawer"),
    )!;
    const overlay = zOrder.find((node) =>
      node.className.includes("admin-doc-delete-overlay"),
    )!;
    expect(overlay.z).toBeGreaterThan(parent.z);
    expect(
      Number(
        await confirmation.evaluate((node) => getComputedStyle(node).zIndex),
      ),
    ).toBeGreaterThan(parent.z);
    await focusStaysInside(page, confirmation, 4);
    await proof(page, `admin-nested-delete-${width}`);
    await confirmation
      .getByRole("button", { name: "Hủy", exact: true })
      .click();
    await expect(confirmation).toHaveCount(0);
    await expect(deleteButton).toBeFocused();
    await surface
      .getByRole("tab", { name: "Nội dung gốc", exact: true })
      .click();
    await renderedPdf(surface);
    await page.keyboard.press("Escape");
    await expect(surface).toHaveCount(0);
    await expect(fileTrigger(page)).toBeFocused();
  });
}

for (const width of [1440, 900, 390]) {
  test(`rename, confirmation, settings and logout stay centered at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await fixture(page, "STUDENT");
    await page.goto("/student/conversations");
    const actions = page.getByRole("button", {
      name: `Thao tác hội thoại ${conversation.title}`,
      exact: true,
    });
    await actions.click();
    const contextualMenu = page.getByRole("dialog", {
      name: "Thao tác hội thoại",
      exact: true,
    });
    await expect(contextualMenu).toBeVisible();
    await contextualMenu
      .getByRole("button", { name: "Đổi tên", exact: true })
      .click();
    const rename = page.getByRole("dialog", {
      name: "Đổi tên hội thoại",
      exact: true,
    });
    await centered(page, rename);
    await rename.getByLabel("Tên hội thoại", { exact: true }).fill(" ");
    await rename.getByRole("button", { name: "Lưu tên", exact: true }).click();
    await expect(rename.getByRole("alert")).toBeVisible();
    await centered(page, rename);
    await proof(page, `rename-validation-${width}`);
    await rename.getByRole("button", { name: "Hủy", exact: true }).click();
    await expect(actions).toBeFocused();
    await page
      .getByRole("button", { name: `Xóa ${conversation.title}`, exact: true })
      .click();
    const deletion = page.getByRole("dialog", {
      name: "Xóa hội thoại?",
      exact: true,
    });
    await centered(page, deletion);
    await page.keyboard.press("Escape");
    await expect(deletion).toHaveCount(0);

    const account = page.getByRole("button", {
      name: "Mở menu tài khoản",
      exact: true,
    });
    await account.click();
    await page
      .getByRole("dialog", { name: "Menu tài khoản", exact: true })
      .getByRole("link", { name: "Tài khoản", exact: true })
      .click();
    const settings = page.getByRole("dialog", { name: "Cài đặt", exact: true });
    await centered(page, settings);
    await expect(settings.getByText(user.email, { exact: true })).toBeVisible();
    await expect(
      settings.getByRole("tab", { name: "Hồ sơ", exact: true }),
    ).toBeFocused();
    await settings.getByRole("tab", { name: "Bảo mật", exact: true }).click();
    await settings
      .getByRole("button", { name: "Đổi mật khẩu", exact: true })
      .click();
    await centered(page, settings);
    if (width === 390) {
      await page.setViewportSize({ width, height: 390 });
      await centered(page, settings);
      await scrollsInside(settings.locator(".settings-content"));
      await proof(page, "settings-short-390x390");
      await page.setViewportSize({ width, height: 900 });
      await centered(page, settings);
    }
    await proof(page, `settings-${width}`);
    await focusStaysInside(page, settings);
    await page.keyboard.press("Escape");
    await expect(settings).toHaveCount(0);
    await expect(account).toBeFocused();
    await account.click();
    await page
      .getByRole("dialog", { name: "Menu tài khoản", exact: true })
      .getByRole("button", { name: "Đăng xuất", exact: true })
      .click();
    const logout = page.getByRole("dialog", {
      name: "Đăng xuất tài khoản?",
      exact: true,
    });
    await centered(page, logout);
    await expect(
      logout.getByRole("button", { name: "Hủy", exact: true }),
    ).toBeFocused();
    await proof(page, `logout-${width}`);
    await logout.getByRole("button", { name: "Hủy", exact: true }).click();
    await expect(account).toBeFocused();
    expect(
      await page.evaluate(() =>
        sessionStorage.getItem("smart-learning-rag.access-token"),
      ),
    ).toBe("synthetic-centered-dialogs");

    await page.goto(`/student/conversations/${conversation.id}`);
    const sourceTrigger = page.getByRole("button", {
      name: `Xem nguồn ${fileName}`,
      exact: true,
    });
    await sourceTrigger.click();
    if (width >= 1100) {
      // Wide evidence is an inline workspace, so it retains its contextual position.
      const evidence = page.getByRole("complementary", {
        name: "Đối chiếu nguồn PDF",
        exact: true,
      });
      await renderedPdf(evidence);
      await expect(page.locator(".source-preview")).toHaveCount(0);
      await page.keyboard.press("Escape");
      await expect(evidence).toHaveCount(0);
    } else {
      const source = page.getByRole("dialog", { name: fileName, exact: true });
      await centered(page, source);
      await renderedPdf(source);
      await proof(page, `source-preview-${width}`);
      await page.keyboard.press("Escape");
      await expect(source).toHaveCount(0);
    }
    await expect(sourceTrigger).toBeFocused();
  });
}

test("short landscape keeps long metadata and original-reader controls inside centered surfaces", async ({
  page,
}) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await fixture(page);
  await page.goto("/admin/documents");
  await fileTrigger(page).click();
  const surface = detail(page);
  await centered(page, surface);
  await scrollsInside(surface.locator(".admin-doc-drawer-body"));
  await proof(page, "admin-metadata-landscape-844x390");
  await surface.getByRole("tab", { name: "Nội dung gốc", exact: true }).click();
  await centered(page, surface);
  await renderedPdf(surface);
  await fitsPdf(surface);
  const expand = await viewerControl(surface, "Mở rộng khung tài liệu");
  await expect(expand).toBeInViewport();
  await expand.click();
  await centered(page, surface);
  await fitsPdf(surface);
  await proof(page, "admin-expanded-landscape-844x390");
  await page.keyboard.press("Escape");
  await expect(surface).toBeVisible();
  await expect(expand).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(surface).toHaveCount(0);
});

test("Google password-link confirmation stays centered with an error and cancels safely on mobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 500 });
  const unexpected: string[] = [];
  fixtures.set(page, { unexpected, mutations: [] });
  await page.addInitScript(() => {
    let callback: (value: { credential: string }) => void;
    window.google = {
      accounts: {
        id: {
          initialize: (options) => {
            callback = options.callback;
          },
          renderButton: (element) => {
            const button = document.createElement("button");
            button.type = "button";
            button.textContent = "Tiếp tục với Google";
            button.onclick = () =>
              callback({ credential: "synthetic-google-id-token" });
            element.appendChild(button);
          },
          disableAutoSelect: () => {},
        },
      },
    };
  });
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if ([origin, localhost].includes(url.origin)) return route.continue();
    unexpected.push(`External request: ${url.origin}${url.pathname}`);
    return route.abort();
  });
  await page.route("**/api/v1/**", (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace(/^\/api\/v1/, "");
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204 });
    if (path === "/auth/google/config")
      return route.fulfill({
        json: {
          enabled: true,
          client_id: "synthetic.apps.googleusercontent.com",
          nonce: "synthetic-browser-nonce",
        },
      });
    if (path === "/auth/recovery/config")
      return route.fulfill({ json: { enabled: false } });
    // The login page asks whether the development role switcher is available.
    if (path === "/auth/demo/config")
      return route.fulfill({ json: { enabled: false, accounts: [] } });
    if (path === "/auth/google/login" && request.method() === "POST") {
      const payload = request.postDataJSON() as { password?: string };
      return route.fulfill({
        status: payload.password ? 503 : 409,
        json: {
          detail: payload.password
            ? "Synthetic upstream unavailable"
            : "Google account needs password confirmation",
        },
      });
    }
    if (path === "/documents/status-counts")
      return route.fulfill({
        json: { total: 0, uploaded: 0, processing: 0, ready: 0, failed: 0 },
      });
    unexpected.push(`${request.method()} ${path}`);
    return route.fulfill({
      status: 501,
      json: { detail: "Unhandled synthetic request" },
    });
  });
  // Google OAuth rejects IP origins, so the app hides the button on 127.0.0.1.
  await page.goto(`${localhost}/login`);
  await page
    .getByRole("button", { name: "Tiếp tục với Google", exact: true })
    .click();
  const link = page.getByRole("dialog", {
    name: "Liên kết tài khoản Google",
    exact: true,
  });
  await centered(page, link);
  await link
    .getByLabel("Mật khẩu tài khoản hiện có", { exact: true })
    .fill("synthetic-password");
  await link
    .getByRole("button", { name: "Xác nhận liên kết", exact: true })
    .click();
  await expect(link.getByRole("alert")).toBeVisible();
  await centered(page, link);
  await proof(page, "google-link-error-390x500");
  await link.getByRole("button", { name: "Hủy", exact: true }).click();
  await expect(link).toHaveCount(0);
  await expect(page).toHaveURL(/\/login$/);
  expect(
    await page.evaluate(() =>
      sessionStorage.getItem("smart-learning-rag.access-token"),
    ),
  ).toBeNull();
});
