/** Synthetic browser acceptance only: every /api/v1 request is fulfilled locally. */
import { expect, test, type Page } from "@playwright/test";
import { mkdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type {
  Document,
  PrivateDocumentOwner,
  Subject,
  User,
} from "../src/types/domain";
import { chooseOption } from "./choose";

test.use({ viewport: { width: 1440, height: 900 } });

const timestamp = "2026-10-27T08:00:00Z";
const uuid = (number: number) =>
  `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;
const admin: User = {
  id: uuid(1),
  full_name: "Nguyễn An",
  email: "admin@example.test",
  role: "ADMIN",
  is_active: true,
  created_at: timestamp,
  updated_at: timestamp,
};
const owners: User[] = Array.from({ length: 25 }, (_, index) => ({
  ...admin,
  id: uuid(index + 2),
  full_name:
    index < 2
      ? "Nguyễn An"
      : `Người sở hữu ${String(index + 1).padStart(2, "0")}`,
  email: `owner${String(index + 1).padStart(2, "0")}@example.test`,
  role: index === 0 ? "LECTURER" : "STUDENT",
  is_active: index !== 0,
}));
const primary = owners[0];
const secondary = owners[1];
const subject: Subject = {
  id: uuid(50),
  major_id: uuid(51),
  code: "NET101",
  name: "Máy chủ và hệ thống mạng",
  description: null,
  created_at: timestamp,
  updated_at: timestamp,
};
const duplicateName = "Bài giảng trùng tên.pdf";
const longName =
  "Chương 02 — Cấu hình hệ thống mạng, máy chủ và triển khai ứng dụng — tài liệu có tên dài để kiểm tra hiển thị.pdf";
const original = Buffer.from(
  "PK\u0003\u0004 Synthetic original Word bytes — no conversion or extraction\n",
  "utf8",
);
const proofDirectory = fileURLToPath(
  new URL(
    "../../docs/verification/admin-documents-2026-10-27/",
    import.meta.url,
  ),
);

function document(
  number: number,
  owner: User,
  changes: Partial<Document> = {},
): Document {
  return {
    id: uuid(number),
    uploader_id: owner.id,
    uploader: owner,
    subject_id: null,
    file_name: `Tài liệu dùng chung ${number}.pdf`,
    mime_type: changes.file_name?.endsWith(".docx")
      ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
      : "application/pdf",
    file_size: 2048,
    visibility: "PUBLIC",
    processing_status: "READY",
    created_at: timestamp,
    updated_at: timestamp,
    ...changes,
  };
}

function documents(): Document[] {
  const shared = [
    document(100, primary, { file_name: duplicateName }),
    document(101, secondary, { file_name: duplicateName }),
    document(102, admin, { file_name: longName }),
    document(103, primary, {
      file_name: "Giáo trình gốc.docx",
      mime_type:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      visibility: "SUBJECT",
      subject_id: subject.id,
      processing_status: "FAILED",
      processing_stage: "EXTRACTING",
      processing_error: "Không trích xuất được văn bản. Tệp gốc vẫn còn.",
      processing_attempts: 1,
      created_at: "2026-10-26T17:00:00Z",
    }),
    document(104, primary, {
      file_name: "Trước ngày đầu.docx",
      created_at: "2026-10-26T16:59:59Z",
    }),
    document(105, primary, {
      file_name: "Trong ngày cuối.docx",
      visibility: "SUBJECT",
      subject_id: subject.id,
      created_at: "2026-10-27T16:59:59Z",
    }),
    document(106, primary, {
      file_name: "Sau ngày cuối.docx",
      created_at: "2026-10-27T17:00:00Z",
    }),
    document(107, primary, { file_name: "Ngày giữa.pdf" }),
    ...Array.from({ length: 22 }, (_, index) =>
      document(108 + index, secondary),
    ),
  ];
  const privateDocuments = [
    ...Array.from({ length: 24 }, (_, index) =>
      document(200 + index, primary, {
        file_name:
          index === 0
            ? duplicateName
            : `Tệp riêng ${String(index + 1).padStart(2, "0")}.pdf`,
        visibility: "PRIVATE",
        processing_status: index === 23 ? "FAILED" : "READY",
      }),
    ),
    ...owners.slice(1).map((owner, index) =>
      document(300 + index, owner, {
        file_name: "Tệp riêng của người khác.pdf",
        visibility: "PRIVATE",
      }),
    ),
  ];
  return [...shared, ...privateDocuments];
}

type ApiState = {
  documents: Document[];
  lists: URLSearchParams[];
  ownerQueries: URLSearchParams[];
  userQueries: URLSearchParams[];
  reads: string[];
  unexpected: string[];
  retries: string[];
  deletes: string[];
  deleteFails: boolean;
};
const fixtures = new WeakMap<Page, ApiState>();

async function fixture(page: Page) {
  const state: ApiState = {
    documents: documents(),
    lists: [],
    ownerQueries: [],
    userQueries: [],
    reads: [],
    unexpected: [],
    retries: [],
    deletes: [],
    deleteFails: true,
  };
  fixtures.set(page, state);
  await page.addInitScript(() =>
    sessionStorage.setItem(
      "smart-learning-rag.access-token",
      "synthetic-admin-documents",
    ),
  );
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/^\/api\/v1/, "");
    const params = url.searchParams;
    const method = request.method();
    const headers = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "authorization,content-type",
      "access-control-allow-methods": "GET,POST,DELETE,OPTIONS",
      "access-control-expose-headers": "X-Total-Count",
    };
    const json = (body: unknown, status = 200) =>
      route.fulfill({ status, headers, json: body });
    const pageOf = (rows: unknown[]) =>
      route.fulfill({
        headers: { ...headers, "X-Total-Count": String(rows.length) },
        json: rows.slice(
          Number(params.get("offset") ?? 0),
          Number(params.get("offset") ?? 0) +
            Number(params.get("limit") ?? 100),
        ),
      });
    if (method === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (path === "/auth/me" && method === "GET") return json(admin);
    if (path === "/subjects" && method === "GET") return pageOf([subject]);
    if (path === "/users" && method === "GET") {
      state.userQueries.push(new URLSearchParams(params));
      const q = (params.get("q") ?? "").toLocaleLowerCase("vi");
      return pageOf(
        [admin, ...owners].filter((owner) =>
          `${owner.full_name} ${owner.email}`
            .toLocaleLowerCase("vi")
            .includes(q),
        ),
      );
    }
    const user = [admin, ...owners].find(
      (owner) => path === `/users/${owner.id}`,
    );
    if (user && method === "GET") return json(user);
    function summary(owner: User): PrivateDocumentOwner {
      const records = state.documents.filter(
        (item) =>
          item.visibility === "PRIVATE" && item.uploader_id === owner.id,
      );
      return {
        uploader_id: owner.id,
        full_name: owner.full_name,
        email: owner.email,
        role: owner.role,
        is_active: owner.is_active,
        document_count: records.length,
        storage_bytes: records.reduce((sum, item) => sum + item.file_size, 0),
      };
    }
    if (path === "/documents/private-owners" && method === "GET") {
      state.ownerQueries.push(new URLSearchParams(params));
      const q = (params.get("q") ?? "").toLocaleLowerCase("vi");
      return pageOf(
        owners
          .map(summary)
          .filter(
            (owner) =>
              owner.document_count > 0 &&
              `${owner.full_name} ${owner.email}`
                .toLocaleLowerCase("vi")
                .includes(q),
          ),
      );
    }
    const privateOwner = owners.find(
      (owner) => path === `/documents/private-owners/${owner.id}`,
    );
    if (privateOwner && method === "GET") return json(summary(privateOwner));
    if (path === "/documents/status-counts" && method === "GET") {
      const shared = state.documents.filter(
        (item) => item.visibility !== "PRIVATE",
      );
      const stage = (status: string) =>
        shared.filter((item) => item.processing_status === status).length;
      return json({
        total: shared.length,
        uploaded: stage("UPLOADED"),
        processing: stage("PROCESSING"),
        ready: stage("READY"),
        failed: stage("FAILED"),
      });
    }
    if (path === "/documents" && method === "GET") {
      state.lists.push(new URLSearchParams(params));
      const q = (params.get("q") ?? "").toLocaleLowerCase("vi");
      const rows = state.documents
        .filter((item) => {
          const vietnamDate = new Date(
            Date.parse(item.created_at) + 7 * 60 * 60 * 1000,
          )
            .toISOString()
            .slice(0, 10);
          return (
            item.file_name.toLocaleLowerCase("vi").includes(q) &&
            (params.get("shared_only") !== "true" ||
              item.visibility !== "PRIVATE") &&
            (!params.get("uploader_id") ||
              item.uploader_id === params.get("uploader_id")) &&
            (!params.get("visibility") ||
              item.visibility === params.get("visibility")) &&
            (!params.get("processing_status") ||
              item.processing_status === params.get("processing_status")) &&
            (!params.get("subject_id") ||
              item.subject_id === params.get("subject_id")) &&
            (!params.get("file_type") ||
              item.file_name
                .toUpperCase()
                .endsWith(`.${params.get("file_type")}`)) &&
            (!params.get("date_from") ||
              vietnamDate >= params.get("date_from")!) &&
            (!params.get("date_to") || vietnamDate <= params.get("date_to")!)
          );
        })
        .sort(
          (left, right) =>
            right.created_at.localeCompare(left.created_at) ||
            right.id.localeCompare(left.id),
        );
      return pageOf(rows);
    }
    const item = state.documents.find(
      (item) =>
        path === `/documents/${item.id}` ||
        path.startsWith(`/documents/${item.id}/`),
    );
    if (item && path.endsWith("/retry") && method === "POST") {
      state.retries.push(item.id);
      Object.assign(item, {
        processing_status: "UPLOADED",
        processing_stage: "QUEUED",
        processing_error: null,
        processing_attempts: 2,
      });
      return json(item);
    }
    if (item && path.endsWith("/file") && method === "GET") {
      state.reads.push(path);
      return route.fulfill({
        headers,
        contentType:
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        body: original,
      });
    }
    if (item && path === `/documents/${item.id}` && method === "GET") {
      state.reads.push(path);
      return json(item);
    }
    if (item && path === `/documents/${item.id}` && method === "DELETE") {
      state.deletes.push(item.id);
      if (state.deleteFails)
        return json({ detail: "Synthetic delete failure" }, 503);
      state.documents = state.documents.filter(
        (record) => record.id !== item.id,
      );
      return route.fulfill({ status: 204, headers });
    }
    state.unexpected.push(`${method} ${path}`);
    return json({ detail: "Unhandled synthetic fixture request" }, 501);
  });
  return state;
}

async function noOverflow(page: Page) {
  const dimensions = await page.evaluate(() => ({
    viewport: innerWidth,
    scrollWidth: document.documentElement.scrollWidth,
    containers: [
      ".workspace-body",
      ".workspace-main",
      ".collection-page",
      ".collection-surface",
      "#admin-document-tabpanel",
      ".admin-doc-table-wrap",
      ".admin-doc-table",
    ].map((selector) => {
      const element = document.querySelector(selector);
      const box = element?.getBoundingClientRect();
      return {
        selector,
        width: box?.width,
        right: box?.right,
        scrollWidth: element?.scrollWidth,
        overflow: element && getComputedStyle(element).overflowX,
      };
    }),
  }));
  expect(
    dimensions.scrollWidth,
    JSON.stringify(dimensions),
  ).toBeLessThanOrEqual(dimensions.viewport);
}
async function proof(page: Page, name: string) {
  await mkdir(proofDirectory, { recursive: true });
  await page.screenshot({
    path: `${proofDirectory}/${name}.png`,
    fullPage: !/drawer|retry|delete/.test(name),
  });
}
const rows = (page: Page) => page.locator(".admin-doc-row");
const namedRow = (page: Page, name: string) =>
  rows(page).filter({ has: page.getByRole("button", { name, exact: true }) });

test.afterEach(async ({ page }) => {
  expect(
    fixtures.get(page)?.unexpected ?? [],
    "Every API request must be handled by the synthetic fixture",
  ).toEqual([]);
});

for (const width of [1440, 900, 390]) {
  test(`shared documents show owner identities and accessible details without overflow at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    const api = await fixture(page);
    await page.goto("/admin/documents");
    await expect(
      page.getByRole("tab", { name: "Dùng chung", exact: true }),
    ).toHaveAttribute("aria-selected", "true");
    await expect(
      page.getByText("1–20 / 30 tài liệu", { exact: true }),
    ).toBeVisible();
    expect(
      api.lists.every(
        (params) =>
          params.get("shared_only") === "true" &&
          params.get("visibility") !== "PRIVATE",
      ),
    ).toBe(true);
    await page.getByLabel("Tìm tài liệu", { exact: true }).fill("trùng tên");
    await expect(rows(page)).toHaveCount(2);
    await expect(rows(page).filter({ hasText: primary.email })).toHaveCount(1);
    await expect(rows(page).filter({ hasText: secondary.email })).toHaveCount(
      1,
    );
    await expect(
      rows(page).filter({ hasText: primary.email }).getByText("Đã vô hiệu hóa"),
    ).toBeVisible();
    await expect(rows(page).getByText("Riêng tư", { exact: true })).toHaveCount(
      0,
    );
    await page.getByLabel("Tìm tài liệu", { exact: true }).fill("");
    await expect(
      page.getByText("1–20 / 30 tài liệu", { exact: true }),
    ).toBeVisible();
    await noOverflow(page);
    await proof(page, `shared-${width}`);
    await page
      .getByRole("button", { name: "Bộ lọc nâng cao", exact: true })
      .click();
    await noOverflow(page);
    await proof(page, `filters-${width}`);
    await page.getByLabel("Tìm tài liệu", { exact: true }).fill("Chương 02");
    await expect(rows(page)).toHaveCount(1);
    const trigger = page.getByRole("button", {
      name: `Thao tác tài liệu ${longName}`,
      exact: true,
    });
    await trigger.click();
    await page
      .getByRole("button", { name: "Xem chi tiết", exact: true })
      .click();
    const drawer = page
      .getByRole("dialog")
      .filter({ has: page.locator(".document-viewer-header") });
    await expect(drawer).toBeVisible();
    await expect(drawer.getByText(admin.email, { exact: true })).toBeVisible();
    await expect(
      drawer.getByText("Quản trị viên", { exact: true }),
    ).toBeVisible();
    await expect
      .poll(() =>
        drawer.evaluate((element) => element.contains(document.activeElement)),
      )
      .toBe(true);
    for (let index = 0; index < 6; index++) await page.keyboard.press("Tab");
    expect(
      await drawer.evaluate((element) =>
        element.contains(document.activeElement),
      ),
    ).toBe(true);
    await noOverflow(page);
    await proof(page, `drawer-${width}`);
    await page.keyboard.press("Escape");
    await expect(drawer).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });
}

test("private owner directory pages and searches real totals before requesting one owner's documents", async ({
  page,
}) => {
  const api = await fixture(page);
  await page.goto("/admin/documents?tab=private");
  await expect(
    page.getByText("1–20 / 25 người sở hữu", { exact: true }),
  ).toBeVisible();
  expect(api.lists).toEqual([]);
  await expect(
    page.getByRole("button", { name: new RegExp(primary.email) }),
  ).toContainText("24 tài liệu");
  await expect(
    page.getByRole("button", { name: new RegExp(primary.email) }),
  ).toContainText("Giảng viên · Đã khóa");
  await page.getByRole("button", { name: "Sau", exact: true }).click();
  await expect(
    page.getByText("21–25 / 25 người sở hữu", { exact: true }),
  ).toBeVisible();
  await expect(page).toHaveURL(/owners_page=2/);
  expect(api.ownerQueries.at(-1)?.get("offset")).toBe("20");
  await page.getByLabel("Tìm người có tài liệu riêng tư").fill(primary.email);
  await expect(
    page.getByText("1–1 / 1 người sở hữu", { exact: true }),
  ).toBeVisible();
  expect(api.ownerQueries.at(-1)?.get("q")).toBe(primary.email);
  expect(api.lists).toEqual([]);
  await proof(page, "private-directory-search-1440");
  await page.getByRole("button", { name: new RegExp(primary.email) }).click();
  await expect(
    page.getByRole("heading", { name: primary.full_name, exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("24 tài liệu riêng tư · 48 KB", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("1–20 / 24 tài liệu", { exact: true }),
  ).toBeVisible();
  await proof(page, "private-owner-1440");
  expect(
    api.lists.every(
      (params) =>
        params.get("visibility") === "PRIVATE" &&
        params.get("uploader_id") === primary.id,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "Sau", exact: true }).click();
  await expect(
    page.getByText("21–24 / 24 tài liệu", { exact: true }),
  ).toBeVisible();
  await page.getByLabel("Tìm tài liệu", { exact: true }).fill("trùng tên");
  await expect(
    page.getByText("1–1 / 1 tài liệu", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("24 tài liệu riêng tư · 48 KB", { exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Tìm tài liệu", { exact: true })).toHaveValue(
    "trùng tên",
  );
  await expect(
    page.getByText("1–1 / 1 tài liệu", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Bỏ chọn người sở hữu", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Người có tài liệu riêng tư" }),
  ).toBeVisible();
  const listCount = api.lists.length;
  await expect(
    page.getByText("1–1 / 1 người sở hữu", { exact: true }),
  ).toBeVisible();
  expect(api.lists).toHaveLength(listCount);
  await page.goBack();
  await expect(
    page.getByText("24 tài liệu riêng tư · 48 KB", { exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel("Tìm tài liệu", { exact: true })).toHaveValue(
    "trùng tên",
  );
});

test("an invalid private owner URL safely opens the directory without any document list query", async ({
  page,
}) => {
  const api = await fixture(page);
  await page.goto(
    "/admin/documents?tab=private&uploader_id=not-a-uuid&page=-3&visibility=PUBLIC",
  );
  await expect(
    page.getByText("1–20 / 25 người sở hữu", { exact: true }),
  ).toBeVisible();
  await expect(page).not.toHaveURL(/not-a-uuid|page=-3/);
  expect(api.lists).toEqual([]);
});

test("owner picker pages and disambiguates duplicate names; URL and mine tab preserve owner constraints", async ({
  page,
}) => {
  const api = await fixture(page);
  await page.goto("/admin/documents");
  await page
    .getByRole("button", { name: "Chọn người sở hữu", exact: true })
    .click();
  const picker = page.getByRole("dialog", {
    name: "Chọn người sở hữu tài liệu",
  });
  await expect(
    picker.getByText("1–20 / 26 người dùng", { exact: true }),
  ).toBeVisible();
  await picker.getByRole("button", { name: "Sau", exact: true }).click();
  await expect(
    picker.getByText("21–26 / 26 người dùng", { exact: true }),
  ).toBeVisible();
  expect(api.userQueries.at(-1)?.get("offset")).toBe("20");
  await picker
    .getByLabel("Tìm người sở hữu theo tên hoặc email")
    .fill(primary.email);
  await expect(
    picker.getByText("1–1 / 1 người dùng", { exact: true }),
  ).toBeVisible();
  await picker.getByRole("button", { name: new RegExp(primary.email) }).click();
  await expect(page).toHaveURL(new RegExp(`uploader_id=${primary.id}`));
  await expect(
    page.getByText("1–6 / 6 tài liệu", { exact: true }),
  ).toBeVisible();
  await expect(rows(page).filter({ hasNotText: primary.email })).toHaveCount(0);
  await page.reload();
  await expect(
    page.getByText("1–6 / 6 tài liệu", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", {
      name: `Đổi người sở hữu: ${primary.full_name}`,
      exact: true,
    }),
  ).toBeVisible();
  await chooseOption(
    page.getByLabel("Lọc trạng thái", { exact: true }),
    "FAILED",
  );
  await expect(
    page.getByText("1–1 / 1 tài liệu", { exact: true }),
  ).toBeVisible();
  await page.goBack();
  await expect(
    page.getByLabel("Lọc trạng thái", { exact: true }),
  ).toHaveAttribute("data-value", "");
  await expect(
    page.getByText("1–6 / 6 tài liệu", { exact: true }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Của tôi", exact: true }).click();
  await expect(
    page.getByText("1–1 / 1 tài liệu", { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /người sở hữu/i })).toHaveCount(
    0,
  );
  expect(api.lists.at(-1)?.get("uploader_id")).toBe(admin.id);
  await page.goto(`/admin/documents?tab=mine&uploader_id=${primary.id}`);
  await expect(page).toHaveURL(new RegExp(`uploader_id=${admin.id}`));
  await expect(namedRow(page, longName)).toBeVisible();
});

test("document server pagination and page size reflect fixture totals", async ({
  page,
}) => {
  const api = await fixture(page);
  await page.goto("/admin/documents");
  await expect(
    page.getByText("1–20 / 30 tài liệu", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Sau", exact: true }).click();
  await expect(
    page.getByText("21–30 / 30 tài liệu", { exact: true }),
  ).toBeVisible();
  expect(api.lists.at(-1)?.get("offset")).toBe("20");
  await page.reload();
  await expect(
    page.getByText("21–30 / 30 tài liệu", { exact: true }),
  ).toBeVisible();
  await chooseOption(page.getByLabel("Số tài liệu mỗi trang"), "50");
  await expect(
    page.getByText("1–30 / 30 tài liệu", { exact: true }),
  ).toBeVisible();
  await expect(rows(page)).toHaveCount(30);
  expect(api.lists.at(-1)?.get("limit")).toBe("50");
});

test("user directory links identify the UUID and keep shared and private scopes explicit", async ({
  page,
}) => {
  const api = await fixture(page);
  await page.goto("/admin/users");
  await expect(
    page.getByText("1–20 / 26 tài khoản", { exact: true }),
  ).toBeVisible();
  await page.getByLabel("Tìm người dùng", { exact: true }).fill(primary.email);
  await expect(
    page.getByText("1–1 / 1 tài khoản", { exact: true }),
  ).toBeVisible();
  const userRow = page.getByRole("row").filter({ hasText: primary.email });
  await userRow
    .getByRole("link", {
      name: `Xem tài liệu dùng chung của ${primary.full_name}`,
      exact: true,
    })
    .click();
  await expect(page).toHaveURL(
    (url) =>
      url.searchParams.get("tab") === "shared" &&
      url.searchParams.get("uploader_id") === primary.id,
  );
  await expect(
    page.getByText("1–6 / 6 tài liệu", { exact: true }),
  ).toBeVisible();
  await page.goBack();
  await page.getByLabel("Tìm người dùng", { exact: true }).fill(primary.email);
  await expect(
    page.getByText("1–1 / 1 tài khoản", { exact: true }),
  ).toBeVisible();
  await userRow
    .getByRole("link", {
      name: `Xem tài liệu riêng tư của ${primary.full_name}`,
      exact: true,
    })
    .click();
  await expect(page).toHaveURL(
    (url) =>
      url.searchParams.get("tab") === "private" &&
      url.searchParams.get("uploader_id") === primary.id,
  );
  await expect(
    page.getByText("24 tài liệu riêng tư · 48 KB", { exact: true }),
  ).toBeVisible();
  expect(api.lists.at(-1)?.get("visibility")).toBe("PRIVATE");
  expect(api.lists.at(-1)?.get("uploader_id")).toBe(primary.id);
});

test("status, type, subject and inclusive Vietnam dates remain authoritative after reload and clear", async ({
  page,
}) => {
  const api = await fixture(page);
  await page.goto(`/admin/documents?tab=shared&uploader_id=${primary.id}`);
  await expect(
    page.getByText("1–6 / 6 tài liệu", { exact: true }),
  ).toBeVisible();
  await chooseOption(
    page.getByLabel("Lọc trạng thái", { exact: true }),
    "READY",
  );
  await expect(
    page.getByText("1–5 / 5 tài liệu", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Bộ lọc nâng cao", exact: true })
    .click();
  await chooseOption(
    page.getByRole("combobox", { name: "Loại tệp", exact: true }),
    "DOCX",
  );
  await expect(
    page.getByText("1–3 / 3 tài liệu", { exact: true }),
  ).toBeVisible();
  await page
    .getByLabel("Tải lên từ ngày (giờ Việt Nam)", { exact: true })
    .fill("2026-10-27");
  await expect(
    page.getByText("1–2 / 2 tài liệu", { exact: true }),
  ).toBeVisible();
  await page
    .getByLabel("Tải lên đến ngày (giờ Việt Nam)", { exact: true })
    .fill("2026-10-27");
  await expect(
    page.getByText("1–1 / 1 tài liệu", { exact: true }),
  ).toBeVisible();
  await expect(namedRow(page, "Trong ngày cuối.docx")).toBeVisible();
  await chooseOption(
    page.getByRole("combobox", { name: "Môn học", exact: true }),
    subject.id,
  );
  await expect(rows(page)).toHaveCount(1);
  await chooseOption(
    page.getByRole("combobox", { name: "Phạm vi chia sẻ", exact: true }),
    "SUBJECT",
  );
  await expect(rows(page)).toHaveCount(1);
  // The previous filter already shows one row: wait for the new request.
  await expect
    .poll(() => Object.fromEntries(api.lists.at(-1)!))
    .toMatchObject({
      shared_only: "true",
      uploader_id: primary.id,
      processing_status: "READY",
      file_type: "DOCX",
      date_from: "2026-10-27",
      date_to: "2026-10-27",
      subject_id: subject.id,
      visibility: "SUBJECT",
    });
  await chooseOption(page.getByLabel("Lọc trạng thái", { exact: true }), "");
  await expect(
    page.getByText("1–2 / 2 tài liệu", { exact: true }),
  ).toBeVisible();
  await expect(namedRow(page, "Giáo trình gốc.docx")).toBeVisible();
  await chooseOption(
    page.getByLabel("Lọc trạng thái", { exact: true }),
    "FAILED",
  );
  await expect(
    page.getByText("1–1 / 1 tài liệu", { exact: true }),
  ).toBeVisible();
  await expect(namedRow(page, "Giáo trình gốc.docx")).toBeVisible();
  await chooseOption(
    page.getByLabel("Lọc trạng thái", { exact: true }),
    "READY",
  );
  await expect(namedRow(page, "Trong ngày cuối.docx")).toBeVisible();
  await page.reload();
  await expect(namedRow(page, "Trong ngày cuối.docx")).toBeVisible();
  await expect(
    page.getByLabel("Lọc trạng thái", { exact: true }),
  ).toHaveAttribute("data-value", "READY");
  await page
    .getByRole("button", { name: "Xóa tất cả bộ lọc", exact: true })
    .click();
  await expect(
    page.getByText("1–20 / 30 tài liệu", { exact: true }),
  ).toBeVisible();
  expect(api.lists.at(-1)?.get("shared_only")).toBe("true");
  expect(api.lists.at(-1)?.get("uploader_id")).toBeNull();
});

test("retry leaves FAILED results and keeps the drawer tracking the job without changing filtered totals", async ({
  page,
}) => {
  const api = await fixture(page);
  await page.goto("/admin/documents?tab=shared&processing_status=FAILED");
  await expect(
    page.getByText("1–1 / 1 tài liệu", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", {
      name: "Thao tác tài liệu Giáo trình gốc.docx",
      exact: true,
    })
    .click();
  await page
    .getByRole("button", { name: "Thử xử lý lại", exact: true })
    .click();
  const drawer = page
    .getByRole("dialog")
    .filter({ has: page.locator(".document-viewer-header") });
  await expect(drawer).toBeVisible();
  await expect(drawer.getByText("Đã tải lên", { exact: true })).toBeVisible();
  await expect(page.getByTestId("library-result-count")).toHaveText(
    "0 tài liệu phù hợp",
  );
  await expect(rows(page)).toHaveCount(0);
  expect(api.retries).toEqual([uuid(103)]);
  await proof(page, "retry-tracking-1440");
  Object.assign(
    api.documents.find((item) => item.id === uuid(103))!,
    { processing_status: "READY", processing_stage: "READY" },
  );
  await expect(drawer.getByText("Sẵn sàng", { exact: true })).toBeVisible({
    timeout: 7000,
  });
  await expect(page.getByTestId("library-result-count")).toHaveText(
    "0 tài liệu phù hợp",
  );
  expect(
    api.lists.every(
      (params) =>
        params.get("shared_only") === "true" &&
        params.get("processing_status") === "FAILED",
    ),
  ).toBe(true);
  await page.keyboard.press("Escape");
  await expect(
    page.getByText("0–0 / 0 tài liệu", { exact: true }),
  ).toBeVisible();
});

test("delete failure keeps the owner-aware confirmation and original row available", async ({
  page,
}) => {
  const api = await fixture(page);
  await page.goto("/admin/documents?tab=shared&q=Giáo%20trình%20gốc");
  await expect(rows(page)).toHaveCount(1);
  const trigger = page.getByRole("button", {
    name: "Thao tác tài liệu Giáo trình gốc.docx",
    exact: true,
  });
  await trigger.click();
  await page.getByRole("button", { name: "Xóa tài liệu", exact: true }).click();
  const confirmation = page.getByRole("dialog", {
    name: "Xóa tài liệu?",
    exact: true,
  });
  await expect(confirmation).toContainText(primary.full_name);
  await expect(confirmation).toContainText(primary.email);
  await confirmation
    .getByRole("button", { name: "Xóa tài liệu", exact: true })
    .click();
  await expect(confirmation.getByRole("alert")).toContainText(
    "Máy chủ chưa xử lý được yêu cầu",
  );
  await expect(rows(page)).toHaveCount(1);
  expect(api.deletes).toEqual([uuid(103)]);
  await proof(page, "delete-failure-1440");
  await confirmation.getByRole("button", { name: "Hủy", exact: true }).click();
  await expect(confirmation).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

for (const width of [1440, 390]) {
  test(`long original filename and owner email wrap in nested delete confirmation at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    const api = await fixture(page);
    const fileName = `${"TaiLieuGoc".repeat(30)}.docx`;
    const email = `${"syntheticowner".repeat(9)}@example.test`;
    const item = api.documents.find((item) => item.id === uuid(103))!;
    item.file_name = fileName;
    item.uploader = { ...primary, email };
    await page.goto("/admin/documents?tab=shared&processing_status=FAILED");
    await page.getByRole("button", { name: fileName, exact: true }).click();
    const drawer = page.getByRole("dialog", {
      name: fileName,
      exact: true,
    });
    await expect(drawer.getByText(email, { exact: true })).toBeVisible();
    const deleteButton = drawer.getByRole("button", {
      name: "Xóa tài liệu",
      exact: true,
    });
    await deleteButton.click();
    const confirmation = page.getByRole("dialog", {
      name: "Xóa tài liệu?",
      exact: true,
    });
    await expect(confirmation).toContainText(fileName);
    await expect(confirmation).toContainText(email);
    const layers = await page.evaluate(() => ({
      drawer: Number(
        getComputedStyle(document.querySelector(".admin-doc-drawer")!).zIndex,
      ),
      backdrop: Number(
        getComputedStyle(document.querySelector(".admin-doc-delete-overlay")!)
          .zIndex,
      ),
      confirmation: Number(
        getComputedStyle(document.querySelector(".admin-doc-delete-dialog")!)
          .zIndex,
      ),
    }));
    expect(
      layers.backdrop,
      "The nested delete backdrop covers the detail drawer",
    ).toBeGreaterThan(layers.drawer);
    expect(layers.confirmation).toBeGreaterThan(layers.backdrop);
    await expect
      .poll(() =>
        confirmation.evaluate((element) =>
          element.contains(document.activeElement),
        ),
      )
      .toBe(true);
    const box = await confirmation.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(width);
    expect(
      await confirmation.evaluate(
        (element) => element.scrollWidth <= element.clientWidth,
      ),
    ).toBe(true);
    await noOverflow(page);
    await proof(page, `delete-long-nested-${width}`);
    await confirmation
      .getByRole("button", { name: "Xóa tài liệu", exact: true })
      .click();
    await expect(confirmation.getByRole("alert")).toBeVisible();
    await expect(rows(page)).toHaveCount(1);
    await confirmation
      .getByRole("button", { name: "Hủy", exact: true })
      .click();
    await expect(confirmation).toHaveCount(0);
    await expect(drawer).toBeVisible();
    await expect(deleteButton).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(drawer).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: fileName, exact: true }),
    ).toBeFocused();
  });
}

test("failed Word original downloads exact fixture bytes without requesting extraction", async ({
  page,
}) => {
  const api = await fixture(page);
  await page.goto("/admin/documents?tab=shared&processing_status=FAILED");
  await page
    .getByRole("button", { name: "Giáo trình gốc.docx", exact: true })
    .click();
  const drawer = page
    .getByRole("dialog")
    .filter({ has: page.locator(".document-viewer-header") });
  await expect(
    drawer.getByText("Số trang vật lý của tệp Word chưa được xác minh.", {
      exact: false,
    }),
  ).toBeVisible();
  const downloadPromise = page.waitForEvent("download");
  await drawer
    .getByRole("button", { name: "Tải tệp gốc", exact: true })
    .click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("Giáo trình gốc.docx");
  expect(await readFile((await download.path())!)).toEqual(original);
  expect(api.reads.filter((path) => path.endsWith("/file"))).toEqual([
    `/documents/${uuid(103)}/file`,
  ]);
  expect(api.reads.some((path) => path.endsWith("/content"))).toBe(false);
});

for (const width of [900, 390]) {
  test(`private directory and selected-owner records fit ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await fixture(page);
    await page.goto("/admin/documents?tab=private");
    await expect(
      page.getByText("1–20 / 25 người sở hữu", { exact: true }),
    ).toBeVisible();
    await noOverflow(page);
    await proof(page, `private-directory-${width}`);
    await page.getByRole("button", { name: new RegExp(primary.email) }).click();
    await expect(
      page.getByText("24 tài liệu riêng tư · 48 KB", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("1–20 / 24 tài liệu", { exact: true }),
    ).toBeVisible();
    await noOverflow(page);
    await proof(page, `private-owner-${width}`);
  });
}
