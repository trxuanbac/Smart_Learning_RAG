import { createRef, useState } from "react";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import type { Document, Subject } from "../../types/domain";
import { AdminDocumentList } from "./AdminDocumentList";
import { DocumentDetailDrawer } from "./DocumentDetailDrawer";
import type { AdminDocumentActions } from "./DocumentActionsMenu";

function document(overrides: Partial<Document> = {}): Document {
  return {
    id: "document-1",
    uploader_id: "owner-1",
    uploader: {
      id: "owner-1",
      full_name: "Nguyễn Minh Anh",
      email: "minh.anh@example.edu.vn",
      role: "LECTURER",
      is_active: true,
    },
    subject_id: "subject-1",
    file_name: "Bài giảng học máy.docx",
    mime_type:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    file_size: 2048,
    visibility: "SUBJECT",
    processing_status: "FAILED",
    processing_error: "Không trích xuất được văn bản.",
    processing_attempts: 2,
    created_at: "2026-10-20T03:00:00Z",
    updated_at: "2026-10-21T03:00:00Z",
    ...overrides,
  };
}

const subject: Subject = {
  id: "subject-1",
  major_id: "major-1",
  code: "ML101",
  name: "Học máy",
  description: null,
  created_at: "",
  updated_at: "",
};

function actions(
  overrides: Partial<AdminDocumentActions> = {},
): AdminDocumentActions {
  return {
    onDetails: vi.fn(),
    onDownload: vi.fn(),
    onRetry: vi.fn(),
    onDelete: vi.fn(),
    ...overrides,
  };
}

test("the list exposes uploader identity without opening details and opens the matching owner context", () => {
  const onOwner = vi.fn();
  render(
    <AdminDocumentList
      documents={[document()]}
      subjects={[subject]}
      actions={actions()}
      onOwner={onOwner}
    />,
  );

  const row = screen.getByRole("row", { name: /Bài giảng học máy.docx/ });
  expect(within(row).getByText("Nguyễn Minh Anh")).toBeVisible();
  expect(within(row).getByText("minh.anh@example.edu.vn")).toBeVisible();
  expect(within(row).getByText("2 KB")).toBeVisible();
  expect(within(row).getByText("Học máy")).toBeVisible();
  fireEvent.click(within(row).getByRole("button", { name: /Nguyễn Minh Anh/ }));
  expect(onOwner).toHaveBeenCalledWith("owner-1");
});

test("opening a filename passes its stable trigger for drawer focus restoration", () => {
  const value = document();
  const callbacks = actions();
  render(
    <AdminDocumentList
      documents={[value]}
      subjects={[]}
      actions={callbacks}
      onOwner={vi.fn()}
    />,
  );

  const trigger = screen.getByRole("button", {
    name: "Bài giảng học máy.docx",
  });
  fireEvent.click(trigger);
  expect(callbacks.onDetails).toHaveBeenCalledWith(value, trigger);
});

test("missing uploader metadata remains identifiable without inventing a name or email", () => {
  const onOwner = vi.fn();
  render(
    <AdminDocumentList
      documents={[document({ uploader: null })]}
      subjects={[]}
      actions={actions()}
      onOwner={onOwner}
    />,
  );

  expect(screen.getByText("Chưa có thông tin người tải")).toBeVisible();
  expect(screen.getByText("owner-1")).toBeVisible();
  expect(screen.queryByText("minh.anh@example.edu.vn")).not.toBeInTheDocument();
  fireEvent.click(
    screen.getByRole("button", { name: /Chưa có thông tin người tải/ }),
  );
  expect(onOwner).toHaveBeenCalledWith("owner-1");
});

test("a failed Word document can download its original independently of extraction", async () => {
  const user = userEvent.setup();
  const value = document();
  const callbacks = actions();
  render(
    <AdminDocumentList
      documents={[value]}
      subjects={[]}
      actions={callbacks}
      onOwner={vi.fn()}
    />,
  );

  await user.click(
    screen.getByRole("button", {
      name: "Thao tác tài liệu Bài giảng học máy.docx",
    }),
  );
  expect(screen.getByRole("button", { name: "Thử xử lý lại" })).toBeEnabled();
  await user.click(screen.getByRole("button", { name: "Tải tệp gốc" }));
  expect(callbacks.onDownload).toHaveBeenCalledWith(value);
  expect(callbacks.onRetry).not.toHaveBeenCalled();
});

test("retry is offered only for failed documents and menu details returns focus to the menu trigger", async () => {
  const user = userEvent.setup();
  const value = document({
    processing_status: "READY",
    processing_error: null,
  });
  const callbacks = actions();
  render(
    <AdminDocumentList
      documents={[value]}
      subjects={[]}
      actions={callbacks}
      onOwner={vi.fn()}
    />,
  );
  const trigger = screen.getByRole("button", {
    name: "Thao tác tài liệu Bài giảng học máy.docx",
  });

  await user.click(trigger);
  expect(
    screen.queryByRole("button", { name: "Thử xử lý lại" }),
  ).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Xem chi tiết" }));
  expect(callbacks.onDetails).toHaveBeenCalledWith(value, trigger);
});

test("an action pending on another document blocks mutations while metadata can still be inspected", async () => {
  const user = userEvent.setup();
  const callbacks = actions({ pendingId: "another-document" });
  render(
    <AdminDocumentList
      documents={[document()]}
      subjects={[]}
      actions={callbacks}
      onOwner={vi.fn()}
    />,
  );

  await user.click(
    screen.getByRole("button", {
      name: "Thao tác tài liệu Bài giảng học máy.docx",
    }),
  );
  expect(screen.getByRole("button", { name: "Xem chi tiết" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Tải tệp gốc" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Thử xử lý lại" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Xóa tài liệu" })).toBeDisabled();
});

test("drawer recovery messages remain visible and pending actions on other documents cannot overlap", () => {
  render(
    <DocumentDetailDrawer
      document={document()}
      open
      onOpenChange={vi.fn()}
      onDownload={vi.fn()}
      onRetry={vi.fn()}
      onDelete={vi.fn()}
      pendingId="another-document"
      error="Tệp gốc đã thay đổi. Hãy tải tài liệu lên lại."
      notice="Đã xếp hàng xử lý lại."
    />,
  );

  const drawer = screen.getByRole("dialog", { name: "Bài giảng học máy.docx" });
  expect(within(drawer).getByRole("alert")).toHaveTextContent(
    "Tệp gốc đã thay đổi",
  );
  expect(within(drawer).getByRole("status")).toHaveTextContent(
    "Đã xếp hàng xử lý lại",
  );
  expect(
    within(drawer).getByRole("button", { name: "Tải tệp gốc" }),
  ).toBeDisabled();
  expect(
    within(drawer).getByRole("button", { name: "Thử xử lý lại" }),
  ).toBeDisabled();
  expect(
    within(drawer).getByRole("button", { name: "Xóa tài liệu" }),
  ).toBeDisabled();
  expect(
    within(drawer).getByRole("button", { name: "Đóng chi tiết tài liệu" }),
  ).toBeEnabled();
});

test("the detail drawer shows metadata and a real processing failure without treating Word segments as physical pages", async () => {
  const user = userEvent.setup();
  const value = document();
  const onDownload = vi.fn();
  render(
    <DocumentDetailDrawer
      document={value}
      subject={subject}
      open
      onOpenChange={vi.fn()}
      onDownload={onDownload}
      onRetry={vi.fn()}
      onDelete={vi.fn()}
    />,
  );

  const drawer = screen.getByRole("dialog", { name: "Bài giảng học máy.docx" });
  expect(within(drawer).getByText("Nguyễn Minh Anh")).toBeVisible();
  expect(within(drawer).getByText("minh.anh@example.edu.vn")).toBeVisible();
  expect(within(drawer).getByText("Giảng viên")).toBeVisible();
  expect(within(drawer).getByText("document-1")).toBeVisible();
  expect(
    within(drawer).getByText("Không trích xuất được văn bản."),
  ).toBeVisible();
  expect(
    within(drawer).getByText(/trang vật lý.*chưa được xác minh/i),
  ).toBeVisible();
  expect(within(drawer).queryByRole("iframe")).not.toBeInTheDocument();
  await user.click(within(drawer).getByRole("button", { name: "Tải tệp gốc" }));
  expect(onDownload).toHaveBeenCalledWith(value);
});

test("Escape closes the drawer and restores focus to the filename that opened it", async () => {
  const user = userEvent.setup();
  const returnFocusRef = createRef<HTMLButtonElement>();
  function Harness() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button ref={returnFocusRef} onClick={() => setOpen(true)}>
          Mở chi tiết
        </button>
        <DocumentDetailDrawer
          document={document()}
          open={open}
          onOpenChange={setOpen}
          onDownload={vi.fn()}
          onRetry={vi.fn()}
          onDelete={vi.fn()}
          returnFocusRef={returnFocusRef}
        />
      </>
    );
  }
  render(<Harness />);
  await user.click(screen.getByRole("button", { name: "Mở chi tiết" }));
  expect(
    screen.getByRole("dialog", { name: "Bài giảng học máy.docx" }),
  ).toBeVisible();
  await user.keyboard("{Escape}");
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
  expect(screen.getByRole("button", { name: "Mở chi tiết" })).toHaveFocus();
});
