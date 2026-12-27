/** Synthetic Word text and download fixtures; no conversion, document upload or provider call. */
import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

async function fixture(
  page: Page,
  extension: "doc" | "docx",
  failExtraction = false,
) {
  const name = `Bài học tiếng Anh và tiếng Việt.${extension}`;
  const reads: string[] = [];
  const conversation = {
    id: "word-chat",
    title: name,
    user_id: "student",
    scope: "DOCUMENT",
    document_id: "word",
    subject_id: null,
    created_at: "",
    updated_at: "",
  };
  const excerpt =
    "A computer network connects devices. Mạng máy tính kết nối các thiết bị.";
  const source = {
    id: "source",
    chunk_id: "word-chunk",
    document_chunk_id: null,
    document_id: "word",
    document_name: name,
    page_number: 2,
    rank: 1,
    score: 0.88,
    text: excerpt,
  };
  await page.addInitScript(() =>
    sessionStorage.setItem("smart-learning-rag.access-token", "word-fixture"),
  );
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace("/api/v1", "");
    const headers = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "authorization,content-type",
      "access-control-allow-methods": "GET,OPTIONS",
    };
    if (request.method() === "OPTIONS")
      return route.fulfill({ status: 204, headers });
    expect(request.method()).toBe("GET");
    if (path === "/study-sets" && request.method() === "GET")
      return route.fulfill({ headers, json: [] });
    if (path === "/auth/me")
      return route.fulfill({
        headers,
        json: {
          id: "student",
          full_name: "Sinh viên kiểm thử",
          email: "fixture@example.test",
          role: "STUDENT",
          is_active: true,
          created_at: "",
          updated_at: "",
        },
      });
    if (path === "/conversations")
      return route.fulfill({ headers, json: [conversation] });
    if (path === "/conversations/word-chat")
      return route.fulfill({
        headers,
        json: {
          ...conversation,
          messages: [
            {
              id: "answer",
              conversation_id: "word-chat",
              role: "ASSISTANT",
              content:
                "Mạng máy tính kết nối các thiết bị. [Nguồn](source:word-chunk)",
              sources: [source],
              evidence_status: "CITED",
              created_at: "",
            },
          ],
        },
      });
    if (path === "/documents/word/content") {
      reads.push(path);
      if (failExtraction)
        return route.fulfill({
          headers,
          status: 503,
          json: { detail: "Text extraction unavailable" },
        });
      return route.fulfill({
        headers,
        json: {
          document_id: "word",
          document_name: name,
          location_type: "SEGMENT",
          segments: [
            {
              segment_number: 1,
              text:
                "Introduction — Giới thiệu. " +
                "Văn bản nguồn Word. ".repeat(30),
            },
            { segment_number: 2, text: excerpt },
            {
              segment_number: 3,
              text: "<img src=x onerror=alert('untrusted')>",
            },
          ],
        },
      });
    }
    if (path === "/documents/word/file") {
      reads.push(path);
      return route.fulfill({
        headers,
        contentType:
          extension === "doc"
            ? "application/msword"
            : "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        body: Buffer.from("Synthetic original Word download fixture"),
      });
    }
    if (path === "/notebook/saved") return route.fulfill({ headers, json: {} });
    throw new Error(`Unexpected Word fixture request ${path}`);
  });
  await page.goto("/student/conversations/word-chat");
  return { name, reads, excerpt };
}

for (const width of [1440, 390]) {
  test(`keeps unchanged Word download available after extraction failure at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 1000 });
    const api = await fixture(page, "docx", true);
    await page
      .getByRole("button", { name: `Xem nguồn ${api.name}, đoạn 2` })
      .click();
    const surface =
      width > 1100
        ? page.getByRole("complementary", { name: "Đối chiếu nguồn Word" })
        : page.getByRole("dialog");
    await expect(surface).toBeVisible();
    expect(api.reads).toEqual([]);
    await surface
      .getByText("Văn bản trích xuất dùng cho tìm kiếm", { exact: true })
      .click();
    await expect(surface.getByRole("alert")).toContainText(
      "Máy chủ chưa xử lý được yêu cầu",
    );
    await expect(page.getByRole("alert")).toHaveCount(1);
    await expect(
      surface.getByRole("button", { name: "Thử lại trích xuất" }),
    ).toBeEnabled();
    const download = page.waitForEvent("download");
    await surface
      .getByRole("button", { name: "Tải Word gốc", exact: true })
      .click();
    expect((await download).suggestedFilename()).toBe(api.name);
    expect(api.reads).toEqual([
      "/documents/word/content",
      "/documents/word/file",
    ]);
  });
}

for (const [width, extension] of [
  [1440, "docx"],
  [390, "doc"],
] as const) {
  test(`prioritizes unchanged original ${extension} and reveals extracted text on request at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 1000 });
    const api = await fixture(page, extension);
    const citation = page.getByRole("button", {
      name: `Xem nguồn ${api.name}, đoạn 2`,
    });
    await expect(citation).toHaveText("Đoạn 2");
    await citation.click();
    const surface =
      width > 1100
        ? page.getByRole("complementary", { name: "Đối chiếu nguồn Word" })
        : page.getByRole("dialog");
    await expect(surface).toBeVisible();
    await expect(
      surface.getByRole("heading", { name: "Tệp Word gốc" }),
    ).toBeVisible();
    await expect(
      surface.getByText("Số trang Word chưa được xác minh."),
    ).toBeVisible();
    await expect(surface.getByTestId("word-evidence-highlight")).toHaveCount(0);
    expect(api.reads).toEqual([]);
    await page.screenshot({
      path: `test-results/original-word-${width}.png`,
      fullPage: true,
    });
    const download = page.waitForEvent("download");
    await surface
      .getByRole("button", { name: "Tải Word gốc", exact: true })
      .click();
    const original = await download;
    expect(original.suggestedFilename()).toBe(api.name);
    expect(await readFile((await original.path())!)).toEqual(
      Buffer.from("Synthetic original Word download fixture"),
    );
    expect(api.reads).toEqual(["/documents/word/file"]);
    await surface
      .getByText("Văn bản trích xuất dùng cho tìm kiếm", { exact: true })
      .click();
    await expect(surface.getByTestId("word-evidence-highlight")).toHaveText(
      /A computer network connects devices/,
    );
    await expect(surface.getByLabel("Mã đoạn", { exact: true })).toHaveValue(
      "2",
    );
    await expect(surface.locator("iframe, canvas, img")).toHaveCount(0);
    await expect(surface).toContainText("không phải bản xem trang gốc");
    expect(api.reads).toEqual([
      "/documents/word/file",
      "/documents/word/content",
    ]);
    await surface.getByLabel("Mã đoạn", { exact: true }).fill("3");
    await expect(
      surface.getByText("<img src=x onerror=alert('untrusted')>", {
        exact: true,
      }),
    ).toBeVisible();
    await page.setViewportSize({
      width: width > 1100 ? 1280 : 430,
      height: 900,
    });
    await expect(surface.getByLabel("Mã đoạn", { exact: true })).toHaveValue(
      "3",
    );
    await expect(surface.locator(".word-extracted-text")).toHaveAttribute(
      "open",
      "",
    );
    await expect(
      surface.getByText("<img src=x onerror=alert('untrusted')>", {
        exact: true,
      }),
    ).toBeVisible();
    await page.setViewportSize({ width, height: 1000 });
    await expect(surface.getByLabel("Mã đoạn", { exact: true })).toHaveValue(
      "3",
    );
    // Capture after content interactions: full-page screenshots can briefly resize Chromium to 1x1.
    await page.screenshot({
      path: `test-results/direct-word-${width}.png`,
      fullPage: true,
    });
    await surface
      .getByRole("button", {
        name: width > 1100 ? "Đóng khung đối chiếu" : "Đóng tài liệu",
      })
      .click();
    await expect(surface).toHaveCount(0);
    await expect(citation).toBeFocused();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  });
}
