import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { CopyAnswerButton } from "./CopyAnswerButton";

it("copies the answer and readable source metadata, showing success only after completion", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  });
  render(
    <CopyAnswerButton
      content="Nội dung có dẫn nguồn."
      sources={[{ document_name: "Bài giảng.pdf", page_number: 3 }]}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Sao chép câu trả lời" }));
  await screen.findByText("Đã sao chép");
  expect(writeText).toHaveBeenCalledWith(
    "Nội dung có dẫn nguồn.\n\nNguồn tham khảo:\n- Bài giảng.pdf — Trang 3",
  );
});

it("reports clipboard denial without changing the answer", async () => {
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: vi.fn().mockRejectedValue(new Error("denied")) },
  });
  render(<CopyAnswerButton content="Nội dung cần giữ nguyên." sources={[]} />);
  fireEvent.click(screen.getByRole("button", { name: "Sao chép câu trả lời" }));
  await waitFor(() =>
    expect(screen.getByRole("alert")).toHaveTextContent("Không thể sao chép"),
  );
  expect(
    screen.getByRole("button", { name: "Sao chép câu trả lời" }),
  ).toBeEnabled();
});

it("copies Word logical segments without relabelling them as PDF pages", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  });
  render(
    <CopyAnswerButton
      content="Văn bản Word."
      sources={[
        { document_name: "Bài học.docx", page_number: 7 },
        { document_name: "Tài liệu.doc", page_number: 2 },
      ]}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Sao chép câu trả lời" }));
  await screen.findByText("Đã sao chép");
  expect(writeText).toHaveBeenCalledWith(
    "Văn bản Word.\n\nNguồn tham khảo:\n- Bài học.docx — Đoạn 7\n- Tài liệu.doc — Đoạn 2",
  );
});
