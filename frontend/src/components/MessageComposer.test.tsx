import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { MessageComposer } from "./MessageComposer";

test("does not render a duplicate answer language selector inside the composer", () => {
  render(
    <MessageComposer
      pending={false}
      onSend={vi.fn()}
      value="Read my English PDF"
    />,
  );
  expect(
    screen.queryByRole("button", { name: "Ngôn ngữ trả lời" }),
  ).not.toBeInTheDocument();
  const textbox = screen.getByRole("textbox");
  expect(textbox).toHaveValue("Read my English PDF");
  expect(textbox).toHaveAttribute("rows", "1");
  expect(textbox.style.height).toBe("36px");
});
test("rejects blank messages and preserves a failed question for retry", async () => {
  const send = vi.fn().mockRejectedValue(new Error("server unavailable"));
  render(<MessageComposer pending={false} onSend={send} />);
  expect(screen.getByRole("button", { name: "Gửi câu hỏi" })).toBeDisabled();
  await userEvent.type(
    screen.getByLabelText("Câu hỏi của bạn"),
    "Câu hỏi về tài liệu?",
  );
  await userEvent.click(screen.getByRole("button", { name: "Gửi câu hỏi" }));
  expect(send).toHaveBeenCalledWith("Câu hỏi về tài liệu?");
  expect(screen.getByLabelText("Câu hỏi của bạn")).toHaveValue(
    "Câu hỏi về tài liệu?",
  );
});
test("disables the input during generation", () => {
  render(<MessageComposer pending={true} onSend={vi.fn()} />);
  expect(screen.getByLabelText("Câu hỏi của bạn")).toBeDisabled();
});
test("omits preset summary and range buttons above the input so users type requests directly", async () => {
  const send = vi.fn().mockResolvedValue(undefined);
  render(
    <MessageComposer
      pending={false}
      onSend={send}
      scopeLabel="Tài liệu riêng"
    />,
  );
  expect(
    screen.queryByRole("button", { name: "Tóm tắt tài liệu" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Chọn phạm vi để tóm tắt" }),
  ).not.toBeInTheDocument();
  await userEvent.type(
    screen.getByLabelText("Câu hỏi của bạn"),
    "Tóm tắt nội dung chính của tài liệu.",
  );
  await userEvent.click(screen.getByRole("button", { name: "Gửi câu hỏi" }));
  expect(send).toHaveBeenCalledWith("Tóm tắt nội dung chính của tài liệu.");
});

test("accepts a saved draft and clears it only after a successful explicit send", async () => {
  const send = vi.fn().mockResolvedValue(undefined);
  const change = vi.fn();
  render(
    <MessageComposer
      pending={false}
      onSend={send}
      value="Bản nháp đã lưu"
      onChange={change}
    />,
  );
  expect(screen.getByRole("textbox")).toHaveValue("Bản nháp đã lưu");
  await userEvent.click(screen.getByRole("button", { name: "Gửi câu hỏi" }));
  expect(send).toHaveBeenCalledWith("Bản nháp đã lưu");
  expect(change).toHaveBeenCalledWith("");
});

test("a failed summary does not replace a different question being drafted", () => {
  const change = vi.fn();
  render(
    <MessageComposer
      pending={false}
      onSend={vi.fn()}
      value="Câu hỏi đang soạn"
      onChange={change}
      retryQuestion="Tóm tắt nội dung chính của tài liệu."
    />,
  );
  expect(screen.getByRole("textbox")).toHaveValue("Câu hỏi đang soạn");
  expect(change).not.toHaveBeenCalled();
});

test("a completed send after unmount cannot clear a newer conversation draft", async () => {
  let finish!: () => void;
  const request = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const send = vi.fn(() => request);
  const change = vi.fn();
  const view = render(
    <MessageComposer
      pending={false}
      onSend={send}
      value="Câu hỏi đã gửi"
      onChange={change}
    />,
  );
  await userEvent.click(screen.getByRole("button", { name: "Gửi câu hỏi" }));
  expect(send).toHaveBeenCalledTimes(1);
  view.unmount();
  await act(async () => {
    finish();
    await request;
  });
  expect(change).not.toHaveBeenCalled();
});
