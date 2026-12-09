import { expect, test, type Page } from "@playwright/test";
import { textPdf } from "./pdfFixture";

async function pdfPageInput(page: Page) {
  const input = page.getByRole("spinbutton", {
    name: "Trang PDF",
    exact: true,
  });
  if (!(await input.isVisible()))
    await page
      .getByRole("button", { name: "Công cụ xem tài liệu", exact: true })
      .click();
  await expect(input).toBeVisible();
  return input;
}

async function closePdfTools(page: Page) {
  const menu = page.locator(".document-viewer-tools-menu");
  if (await menu.isVisible())
    await menu
      .getByRole("button", { name: "Đóng công cụ xem tài liệu", exact: true })
      .click();
  await expect(menu).toHaveCount(0);
}

for (const width of [1440, 390]) {
  test(`safe answers, stable citations and scoped summary at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.addInitScript(() =>
      sessionStorage.setItem(
        "smart-learning-rag.access-token",
        "fixture-token",
      ),
    );
    const sources = Array.from({ length: 5 }, (_, i) => ({
      id: `source-${i}`,
      document_id: `document-${i}`,
      document_chunk_id: `sql-${i}`,
      chunk_id: `11111111-1111-4111-8111-${String(i).padStart(12, "0")}`,
      document_name: `${i === 4 ? "Giáo trình Mạng máy tính với tên tài liệu rất dài để kiểm tra khả năng ngắt dòng" : "Bài giảng " + (i + 1)}.pdf`,
      page_number: i + 6,
      rank: i + 1,
      score: 0.91 - i / 100,
      text: `Source evidence fixture number ${i} contains the network definition.`,
    }));
    const content = `## Tổng quan\n\n**Nội dung có đối chiếu** [Đọc bằng chứng](source:${sources[4].chunk_id}). [Nguồn bị xóa](source:unknown).\n\n- Mạng cục bộ\n- Mạng diện rộng\n\n| Khái niệm | Mô tả đầy đủ của từng khái niệm | Các trường hợp ứng dụng thường gặp |\n| --- | --- | --- |\n| LAN | Một mạng trong khu vực giới hạn | Phòng thực hành, thư viện, trường học |\n\n\`\`\`txt\n${"example_long_code_without_wrapping_".repeat(9)}\n\`\`\`\n\n![remote](https://evil.test/tracker.png) [unsafe](javascript:alert%281%29)\n\n<script>window.answerInjected=true</script>`;
    const assistant = {
      id: "a1",
      conversation_id: "fixture-conversation",
      role: "ASSISTANT",
      content,
      sources,
      created_at: "",
    };
    const conversation = {
      id: "fixture-conversation",
      user_id: "student",
      title: "Ôn tập tài liệu đang chọn",
      scope: "PRIVATE_DOCUMENT",
      subject_id: null,
      document_id: null,
      created_at: "",
      updated_at: "",
    };
    let historyLoads = 0;
    let denyPdf = true;
    let releaseSummary: (() => void) | undefined;
    const pdfRequests: string[] = [];
    const remoteRequests: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("evil.test"))
        remoteRequests.push(request.url());
    });
    await page.route("**/api/v1/**", async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      const headers = {
        "access-control-allow-origin": "*",
        "access-control-allow-headers": "authorization,content-type",
        "access-control-allow-methods": "GET,POST,OPTIONS",
      };
      if (request.method() === "OPTIONS")
        return route.fulfill({ status: 204, headers });
      if (path.endsWith("/auth/me"))
        return route.fulfill({
          headers,
          json: {
            id: "student",
            role: "STUDENT",
            full_name: "Kiểm thử giao diện",
            email: "fixture@example.test",
            is_active: true,
            created_at: "",
            updated_at: "",
          },
        });
      if (path.endsWith("/conversations/fixture-conversation/messages")) {
        expect(request.method()).toBe("POST");
        expect(request.postDataJSON()).toEqual({
          content: "Tóm tắt nội dung chính của tài liệu.",
        });
        await new Promise<void>((resolve) => {
          releaseSummary = resolve;
        });
        return route.fulfill({
          headers,
          json: {
            user_message: {
              id: "u2",
              conversation_id: conversation.id,
              role: "USER",
              content: "Tóm tắt nội dung chính của tài liệu.",
              created_at: "",
              sources: [],
            },
            assistant_message: {
              ...assistant,
              id: "a2",
              content: "## Tóm tắt mới\n\nDựa trên văn bản đã lập chỉ mục.",
              sources: [],
            },
          },
        });
      }
      if (path.endsWith("/conversations/fixture-conversation")) {
        historyLoads += 1;
        return route.fulfill({
          headers,
          json: {
            ...conversation,
            messages: [
              {
                id: "u1",
                conversation_id: conversation.id,
                role: "USER",
                content: "**Câu hỏi nguyên văn**",
                sources: [],
                created_at: "",
              },
              {
                ...assistant,
                sources:
                  historyLoads > 1
                    ? [...sources].reverse().map((source, index) => ({
                        ...source,
                        rank: index + 1,
                      }))
                    : sources,
              },
            ],
          },
        });
      }
      if (path.endsWith("/conversations"))
        return route.fulfill({ headers, json: [conversation] });
      if (path.includes("/documents/") && path.endsWith("/file")) {
        expect(request.headers()["authorization"]).toBe("Bearer fixture-token");
        pdfRequests.push(path);
        if (denyPdf) {
          denyPdf = false;
          return route.fulfill({
            status: 403,
            headers,
            json: { detail: "Forbidden" },
          });
        }
        return route.fulfill({
          headers,
          contentType: "application/pdf",
          body: textPdf(
            Array.from({ length: 10 }, (_, index) =>
              index === 9 ? sources[4].text : `Synthetic page ${index + 1}.`,
            ),
          ),
        });
      }
      return route.fulfill({ headers, json: [] });
    });
    await page.goto("/student/conversations/fixture-conversation");
    await expect(
      page.getByRole("heading", { name: "Tổng quan", level: 2 }),
    ).toBeVisible();
    await expect(
      page.getByText("**Câu hỏi nguyên văn**", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("Nguồn không còn khả dụng", { exact: false }),
    ).toBeVisible();
    await expect(page.locator(".source-card")).toHaveCount(3);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    const overflow = await page
      .locator(".answer-code-scroll")
      .evaluate((node) => ({
        client: node.clientWidth,
        scroll: node.scrollWidth,
      }));
    expect(overflow.scroll).toBeGreaterThan(overflow.client);
    await expect(
      page.locator(".answer-content script, .answer-content img"),
    ).toHaveCount(0);
    expect(remoteRequests).toEqual([]);
    await page.screenshot({
      path: `test-results/answer-quality-${width}.png`,
      fullPage: true,
    });
    await page
      .getByRole("button", {
        name: `Xem nguồn ${sources[4].document_name}, trang 10`,
        exact: true,
      })
      .click();
    await expect(page.getByRole("alert")).toContainText("không có quyền");
    await page.getByRole("button", { name: "Thử lại nguồn" }).click();
    await expect(await pdfPageInput(page)).toHaveValue("10");
    await closePdfTools(page);
    await expect(page.getByTestId("pdf-evidence-highlight")).toHaveCount(1);
    await expect(page.getByLabel("Nội dung PDF trang 10")).toBeVisible();
    await page.screenshot({
      path: `test-results/pdf-evidence-${width}.png`,
      fullPage: true,
    });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await (await pdfPageInput(page)).fill("9");
    await closePdfTools(page);
    await expect(page.getByLabel("Nội dung PDF trang 9")).toBeVisible();
    await expect(page.getByTestId("pdf-evidence-highlight")).toHaveCount(0);
    await page
      .getByRole("button", {
        name: width >= 1100 ? "Đóng khung đối chiếu" : "Đóng tài liệu",
      })
      .click();
    expect(
      pdfRequests.every((path) => path.endsWith("/documents/document-4/file")),
    ).toBe(true);
    await page.getByRole("button", { name: "Xem tất cả 5 nguồn" }).click();
    await expect(page.locator(".source-card")).toHaveCount(5);
    await page.reload();
    await page
      .getByRole("button", {
        name: `Xem nguồn ${sources[4].document_name}, trang 10`,
        exact: true,
      })
      .click();
    await expect(await pdfPageInput(page)).toHaveValue("10");
    await closePdfTools(page);
    await expect(page.getByTestId("pdf-evidence-highlight")).toHaveCount(1);
    await page
      .getByRole("button", {
        name: width >= 1100 ? "Đóng khung đối chiếu" : "Đóng tài liệu",
      })
      .click();
    await page
      .getByRole("button", { name: "Tóm tắt tài liệu", exact: true })
      .click();
    await expect(page.getByRole("status")).toContainText(
      "Đang tổng hợp nội dung tài liệu",
    );
    await expect(
      page.getByRole("button", { name: "Tóm tắt tài liệu", exact: true }),
    ).toBeDisabled();
    await expect(page.getByText(/Phạm vi: Tài liệu riêng tư/)).toContainText(
      "văn bản đã được lập chỉ mục",
    );
    await expect.poll(() => !!releaseSummary).toBe(true);
    releaseSummary!();
    await expect(
      page.getByRole("heading", { name: "Tóm tắt mới" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Tóm tắt tài liệu", exact: true }),
    ).toBeEnabled();
  });
}
