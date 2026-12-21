import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import { AnswerFeedback } from "./AnswerFeedback";
import { conversationApi } from "../api/conversationApi";
import type { Message } from "../types/domain";
import { chooseOption } from "../test/choose";

vi.mock("../api/conversationApi", () => ({
  conversationApi: { saveFeedback: vi.fn(), deleteFeedback: vi.fn() },
}));
const answer: Message = {
  id: "answer-1",
  conversation_id: "conversation-1",
  role: "ASSISTANT",
  content: "A saved answer",
  created_at: "",
  sources: [],
};
beforeEach(() => vi.clearAllMocks());

test("saves helpful feedback and removes it by clicking the selected control", async () => {
  vi.mocked(conversationApi.saveFeedback).mockResolvedValue({
    ...answer,
    feedback_rating: "HELPFUL",
  });
  vi.mocked(conversationApi.deleteFeedback).mockResolvedValue();
  const user = userEvent.setup();
  render(<AnswerFeedback message={answer} />);
  const helpful = screen.getByRole("button", { name: "Câu trả lời hữu ích" });
  await user.click(helpful);
  expect(conversationApi.saveFeedback).toHaveBeenCalledWith(
    "conversation-1",
    "answer-1",
    { rating: "HELPFUL" },
  );
  await waitFor(() => expect(helpful).toHaveAttribute("aria-pressed", "true"));
  await user.click(helpful);
  expect(conversationApi.deleteFeedback).toHaveBeenCalledWith(
    "conversation-1",
    "answer-1",
  );
  await waitFor(() => expect(helpful).toHaveAttribute("aria-pressed", "false"));
});

test("opens an optional negative detail form without sending until saved; reload supports editing", async () => {
  vi.mocked(conversationApi.saveFeedback).mockImplementation(
    async (_c, _m, body) => ({
      ...answer,
      feedback_rating: body.rating,
      feedback_reason: body.reason,
      feedback_note: body.note,
    }),
  );
  const user = userEvent.setup();
  render(<AnswerFeedback message={answer} />);
  await user.click(
    screen.getByRole("button", { name: "Câu trả lời chưa hữu ích" }),
  );
  expect(conversationApi.saveFeedback).not.toHaveBeenCalled();
  await chooseOption(
    user,
    screen.getByLabelText("Điểm cần cải thiện"),
    "WRONG_SOURCES",
  );
  await user.type(
    screen.getByLabelText("Góp ý thêm (không bắt buộc)"),
    "Cần đối chiếu nguồn.",
  );
  await user.click(screen.getByRole("button", { name: "Gửi phản hồi" }));
  expect(conversationApi.saveFeedback).toHaveBeenCalledWith(
    "conversation-1",
    "answer-1",
    {
      rating: "UNHELPFUL",
      reason: "WRONG_SOURCES",
      note: "Cần đối chiếu nguồn.",
    },
  );
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
  await user.click(
    screen.getByRole("button", { name: "Câu trả lời chưa hữu ích" }),
  );
  expect(screen.getByLabelText("Điểm cần cải thiện")).toHaveValue(
    "WRONG_SOURCES",
  );
  expect(screen.getByLabelText("Góp ý thêm (không bắt buộc)")).toHaveValue(
    "Cần đối chiếu nguồn.",
  );
  expect(screen.getByRole("button", { name: "Gỡ phản hồi" })).toBeVisible();
});

test("preserves the current opinion and typed draft when a request fails", async () => {
  vi.mocked(conversationApi.saveFeedback).mockRejectedValue(
    new Error("Không thể lưu phản hồi."),
  );
  const user = userEvent.setup();
  render(
    <AnswerFeedback message={{ ...answer, feedback_rating: "HELPFUL" }} />,
  );
  await user.click(
    screen.getByRole("button", { name: "Câu trả lời chưa hữu ích" }),
  );
  await user.type(
    screen.getByLabelText("Góp ý thêm (không bắt buộc)"),
    "Nguồn còn thiếu.",
  );
  await user.click(screen.getByRole("button", { name: "Gửi phản hồi" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Không thể lưu phản hồi.",
  );
  expect(screen.getByLabelText("Góp ý thêm (không bắt buộc)")).toHaveValue(
    "Nguồn còn thiếu.",
  );
  expect(
    screen.getByRole("button", { name: "Câu trả lời hữu ích" }),
  ).toHaveAttribute("aria-pressed", "true");
});

test("uses saved feedback when reopened and supports removal from negative details", async () => {
  vi.mocked(conversationApi.deleteFeedback).mockResolvedValue();
  const user = userEvent.setup();
  render(
    <AnswerFeedback
      message={{
        ...answer,
        feedback_rating: "UNHELPFUL",
        feedback_reason: "UNCLEAR",
        feedback_note: "Khó hiểu.",
      }}
    />,
  );
  const unhelpful = screen.getByRole("button", {
    name: "Câu trả lời chưa hữu ích",
  });
  expect(unhelpful).toHaveAttribute("aria-pressed", "true");
  await user.click(unhelpful);
  expect(screen.getByLabelText("Điểm cần cải thiện")).toHaveValue("UNCLEAR");
  await user.click(screen.getByRole("button", { name: "Gỡ phản hồi" }));
  await waitFor(() =>
    expect(unhelpful).toHaveAttribute("aria-pressed", "false"),
  );
});

test("cancelling a draft makes no request and returns focus to its trigger", async () => {
  const user = userEvent.setup();
  render(<AnswerFeedback message={answer} />);
  const unhelpful = screen.getByRole("button", {
    name: "Câu trả lời chưa hữu ích",
  });
  await user.click(unhelpful);
  await user.type(
    screen.getByLabelText("Góp ý thêm (không bắt buộc)"),
    "Bản nháp",
  );
  await user.keyboard("{Escape}");
  await waitFor(() => expect(unhelpful).toHaveFocus());
  expect(conversationApi.saveFeedback).not.toHaveBeenCalled();
});

test("disables both opinion controls while a save is pending", async () => {
  let finish!: (message: Message) => void;
  vi.mocked(conversationApi.saveFeedback).mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const user = userEvent.setup();
  render(<AnswerFeedback message={answer} />);
  await user.click(screen.getByRole("button", { name: "Câu trả lời hữu ích" }));
  expect(
    screen.getByRole("button", { name: "Câu trả lời hữu ích" }),
  ).toBeDisabled();
  expect(
    screen.getByRole("button", { name: "Câu trả lời chưa hữu ích" }),
  ).toBeDisabled();
  finish({ ...answer, feedback_rating: "HELPFUL" });
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "Câu trả lời hữu ích" }),
    ).toBeEnabled(),
  );
});
