/** Synthetic private answer opinions only; no provider calls or research scores. */
import { expect, test, type Page } from "@playwright/test";
import type { AnswerFeedbackInput, Message } from "../src/types/domain";
import { chooseOption } from "./choose";

async function fixture(page: Page) {
  const conversation = {
    id: "feedback-chat",
    user_id: "student",
    title: "Phản hồi câu trả lời",
    scope: "DOCUMENT",
    document_id: "document",
    subject_id: null,
    created_at: "",
    updated_at: "",
  };
  const answer: Message = {
    id: "answer",
    conversation_id: conversation.id,
    role: "ASSISTANT",
    content: "Khóa chính xác định duy nhất mỗi hàng trong bảng.",
    created_at: "",
    sources: [],
  };
  const writes: (AnswerFeedbackInput | null)[] = [];
  let fail = false;
  await page.addInitScript(() =>
    sessionStorage.setItem(
      "smart-learning-rag.access-token",
      "synthetic-feedback-token",
    ),
  );
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace("/api/v1", "");
    const headers = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "authorization,content-type",
      "access-control-allow-methods": "GET,PUT,DELETE,OPTIONS",
    };
    if (request.method() === "OPTIONS")
      return route.fulfill({ status: 204, headers });
    if (path === "/conversations/feedback-chat/messages/answer/feedback") {
      if (fail)
        return route.fulfill({
          status: 503,
          headers,
          json: { detail: "Unavailable" },
        });
      if (request.method() === "DELETE") {
        writes.push(null);
        answer.feedback_rating = null;
        answer.feedback_reason = null;
        answer.feedback_note = null;
        return route.fulfill({ status: 204, headers });
      }
      expect(request.method()).toBe("PUT");
      const body = request.postDataJSON() as AnswerFeedbackInput;
      writes.push(body);
      answer.feedback_rating = body.rating;
      answer.feedback_reason = body.reason ?? null;
      answer.feedback_note = body.note ?? null;
      return route.fulfill({ headers, json: answer });
    }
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
    if (path === "/conversations/feedback-chat")
      return route.fulfill({
        headers,
        json: { ...conversation, messages: [answer] },
      });
    throw new Error(`Unexpected feedback fixture request: ${path}`);
  });
  await page.goto("/student/conversations/feedback-chat");
  return {
    writes,
    fail: () => {
      fail = true;
    },
  };
}

for (const width of [1440, 390]) {
  test(`persists and edits optional feedback without changing the answer at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 1000 });
    const api = await fixture(page);
    const helpful = page.getByRole("button", {
      name: "Câu trả lời hữu ích",
      exact: true,
    });
    const unhelpful = page.getByRole("button", {
      name: "Câu trả lời chưa hữu ích",
      exact: true,
    });
    await helpful.click();
    await expect(helpful).toHaveAttribute("aria-pressed", "true");
    expect(api.writes).toEqual([{ rating: "HELPFUL" }]);
    await unhelpful.click();
    const dialog = page.getByRole("dialog", { name: "Góp ý câu trả lời" });
    await expect(dialog).toBeVisible();
    expect(api.writes).toHaveLength(1);
    await chooseOption(
      dialog.getByLabel("Điểm cần cải thiện"),
      "WRONG_SOURCES",
    );
    await dialog
      .getByLabel("Góp ý thêm (không bắt buộc)")
      .fill("Nguồn cần đối chiếu thêm.");
    const bounds = await dialog.boundingBox();
    expect(bounds?.x).toBeGreaterThanOrEqual(0);
    expect((bounds?.x ?? 0) + (bounds?.width ?? 0)).toBeLessThanOrEqual(width);
    await page.screenshot({
      path: `../docs/verification/answer-feedback-2026-10-26/feedback-${width}.png`,
      fullPage: true,
    });
    await dialog.getByRole("button", { name: "Gửi phản hồi" }).click();
    await expect(dialog).not.toBeVisible();
    await expect(unhelpful).toHaveAttribute("aria-pressed", "true");
    expect(api.writes[1]).toEqual({
      rating: "UNHELPFUL",
      reason: "WRONG_SOURCES",
      note: "Nguồn cần đối chiếu thêm.",
    });
    await page.reload();
    await expect(unhelpful).toHaveAttribute("aria-pressed", "true");
    await unhelpful.click();
    await expect(dialog.getByLabel("Góp ý thêm (không bắt buộc)")).toHaveValue(
      "Nguồn cần đối chiếu thêm.",
    );
    await dialog.getByRole("button", { name: "Gỡ phản hồi" }).click();
    await expect(unhelpful).toHaveAttribute("aria-pressed", "false");
    await expect(
      page.getByText("Khóa chính xác định duy nhất mỗi hàng trong bảng.", {
        exact: true,
      }),
    ).toBeVisible();
    expect(api.writes).toHaveLength(3);
  });
}

test("a failed opinion save keeps its draft and the existing selected opinion", async ({
  page,
}) => {
  const api = await fixture(page);
  await page
    .getByRole("button", { name: "Câu trả lời hữu ích", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Câu trả lời hữu ích", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  api.fail();
  await page
    .getByRole("button", { name: "Câu trả lời chưa hữu ích", exact: true })
    .click();
  await page
    .getByLabel("Góp ý thêm (không bắt buộc)")
    .fill("Bản nháp chưa gửi được.");
  await page.getByRole("button", { name: "Gửi phản hồi" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Máy chủ chưa xử lý được yêu cầu",
  );
  await expect(page.getByLabel("Góp ý thêm (không bắt buộc)")).toHaveValue(
    "Bản nháp chưa gửi được.",
  );
  await expect(
    page.getByRole("button", { name: "Câu trả lời hữu ích", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  expect(api.writes).toHaveLength(1);
});
