import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { SummaryRangeControls } from "./SummaryRangeControls";

it("sends an explicit physical-page range through the existing question interface", async () => {
  const send = vi.fn().mockResolvedValue(undefined);
  render(<SummaryRangeControls pending={false} onSend={send} />);
  fireEvent.click(
    screen.getByRole("button", { name: "Chọn phạm vi để tóm tắt" }),
  );
  fireEvent.change(screen.getByLabelText("Từ vị trí"), {
    target: { value: "2" },
  });
  fireEvent.change(screen.getByLabelText("Đến vị trí"), {
    target: { value: "5" },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Tóm tắt các vị trí đã chọn" }),
  );
  expect(send).toHaveBeenCalledWith(
    "Tóm tắt tài liệu từ vị trí 2 đến vị trí 5.",
  );
});
it("rejects reversed ranges and cannot start another request while pending", () => {
  const send = vi.fn();
  const { rerender } = render(
    <SummaryRangeControls pending={false} onSend={send} />,
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Chọn phạm vi để tóm tắt" }),
  );
  fireEvent.change(screen.getByLabelText("Từ vị trí"), {
    target: { value: "5" },
  });
  fireEvent.change(screen.getByLabelText("Đến vị trí"), {
    target: { value: "2" },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Tóm tắt các vị trí đã chọn" }),
  );
  expect(screen.getByRole("alert")).toHaveTextContent("Vị trí kết thúc");
  expect(send).not.toHaveBeenCalled();
  rerender(<SummaryRangeControls pending onSend={send} />);
  expect(
    screen.getByRole("button", { name: "Tóm tắt các vị trí đã chọn" }),
  ).toBeDisabled();
});
