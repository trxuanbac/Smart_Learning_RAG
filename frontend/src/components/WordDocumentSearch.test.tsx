import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { WordSourceViewer } from "./WordSourceViewer";

test("Word search covers all trusted segments, highlights actual text and never labels segments as physical pages", async () => {
  render(
    <WordSourceViewer
      documentId="fixture-doc"
      documentName="Fixture.doc"
      initialSegment={1}
      content={{
        document_id: "fixture-doc",
        document_name: "Fixture.doc",
        location_type: "SEGMENT",
        segments: [
          { segment_number: 1, text: "Đoạn mở đầu không có từ khóa." },
          { segment_number: 7, text: "A database stores structured data." },
          {
            segment_number: 12,
            text: "DATABASE còn được gọi là cơ sở dữ liệu.",
          },
        ],
      }}
    />,
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Tìm trong tài liệu" }),
  );
  await userEvent.type(screen.getByRole("searchbox"), "database");
  await screen.findByText("1 / 2 · Đoạn trích 7");
  expect(
    within(
      screen.getByRole("region", {
        name: "Nội dung trích xuất đoạn 7",
      }),
    ).getByText("database", { exact: true }),
  ).toHaveClass("is-current");
  await userEvent.click(
    screen.getByRole("button", { name: "Kết quả tìm kiếm tiếp theo" }),
  );
  await waitFor(() =>
    expect(screen.getByRole("spinbutton", { name: "Mã đoạn" })).toHaveValue(12),
  );
  expect(
    within(
      screen.getByRole("region", {
        name: "Nội dung trích xuất đoạn 12",
      }),
    ).getByText("DATABASE", { exact: true }),
  ).toHaveClass("is-current");
  expect(screen.getByText("Số trang Word chưa được xác minh.")).toBeVisible();
  expect(screen.queryByText("Trang 12")).toBeNull();
});
