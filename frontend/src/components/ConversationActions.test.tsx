import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { ConversationActions } from "./ConversationActions";
import { conversationApi } from "../api/conversationApi";
import type { Conversation } from "../types/domain";

const conversation: Conversation = {
  id: "c1",
  title: "Old",
  scope: "SUBJECT",
  user_id: "u1",
  subject_id: "s1",
  document_id: null,
  created_at: "",
  updated_at: "",
};

test("rename validates a blank title and updates the caller after the owner API succeeds", async () => {
  const rename = vi
    .spyOn(conversationApi, "rename")
    .mockResolvedValue({ ...conversation, title: "New" });
  const onRenamed = vi.fn();
  render(
    <ConversationActions conversation={conversation} onRenamed={onRenamed} />,
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Thao tác hội thoại Old" }),
  );
  await userEvent.click(screen.getByRole("button", { name: "Đổi tên" }));
  const input = screen.getByLabelText("Tên hội thoại");
  await userEvent.clear(input);
  await userEvent.click(screen.getByRole("button", { name: "Lưu tên" }));
  expect(rename).not.toHaveBeenCalled();
  await userEvent.type(input, "  New  ");
  await userEvent.click(screen.getByRole("button", { name: "Lưu tên" }));
  await waitFor(() =>
    expect(onRenamed).toHaveBeenCalledWith(
      expect.objectContaining({ title: "New" }),
    ),
  );
  expect(rename).toHaveBeenCalledWith("c1", "New");
  rename.mockRestore();
});

test("an export permission error is recoverable and never downloads stale conversation props", async () => {
  const get = vi
    .spyOn(conversationApi, "get")
    .mockRejectedValue(new Error("Không có quyền đọc nguồn."));
  render(<ConversationActions conversation={conversation} />);
  await userEvent.click(
    screen.getByRole("button", { name: "Thao tác hội thoại Old" }),
  );
  await userEvent.click(screen.getByRole("button", { name: "Xuất Markdown" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Không có quyền đọc nguồn.",
  );
  expect(get).toHaveBeenCalledWith("c1");
  expect(screen.getByRole("button", { name: "Xuất Markdown" })).toBeEnabled();
  get.mockRestore();
});
