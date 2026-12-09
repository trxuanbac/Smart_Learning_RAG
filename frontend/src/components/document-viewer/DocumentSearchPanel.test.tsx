import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { DocumentSearchPanel } from "./DocumentSearchPanel";

test("reader search supports keyboard result navigation, honest scan warnings and literal safe highlights", async () => {
  const select = vi.fn(),
    close = vi.fn();
  render(
    <DocumentSearchPanel
      open
      query="C++"
      onQuery={vi.fn()}
      onClose={close}
      pending={false}
      results={[
        {
          id: "segment",
          label: "Đoạn trích 7",
          snippet: "<script>C++ không phải HTML.</script>",
        },
      ]}
      current={0}
      onSelect={select}
      warnings={["Trang ảnh chưa có OCR; chưa tìm trên toàn bộ tài liệu."]}
      error=""
      progress=""
      showSnippets
    />,
  );
  expect(
    screen.getByRole("searchbox", { name: "Từ khóa trong tài liệu" }),
  ).toHaveFocus();
  expect(screen.getByText("1 / 1 · Đoạn trích 7")).toBeVisible();
  expect(screen.getByText(/chưa có OCR/)).toBeVisible();
  expect(document.querySelector("script")).toBeNull();
  expect(document.querySelector("mark")?.textContent).toBe("C++");
  await userEvent.keyboard("{Enter}");
  expect(select).toHaveBeenLastCalledWith(1);
  await userEvent.keyboard("{Shift>}{Enter}{/Shift}");
  expect(select).toHaveBeenLastCalledWith(-1);
  await userEvent.keyboard("{Escape}");
  expect(close).toHaveBeenCalledOnce();
});
