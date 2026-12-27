import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, test, vi } from "vitest";
import { NewConversationForm } from "./NewConversationForm";
import { subjectApi } from "../api/subjectApi";
import { documentApi } from "../api/documentApi";
import { conversationApi } from "../api/conversationApi";
import type {
  Conversation,
  Document,
  Subject,
  UserRole,
} from "../types/domain";
import { chooseOption, openOptions } from "../test/choose";

let role: UserRole = "STUDENT";
vi.mock("../contexts/AuthContext", () => ({
  useAuth: () => ({ currentUser: { id: "student", role } }),
}));
vi.mock("../api/subjectApi", () => ({ subjectApi: { list: vi.fn() } }));
vi.mock("../api/documentApi", () => ({ documentApi: { list: vi.fn() } }));
vi.mock("../api/conversationApi", () => ({
  conversationApi: { create: vi.fn() },
}));

const subjects: Subject[] = [
  {
    id: "ai",
    code: "AI101",
    name: "Trí tuệ nhân tạo",
    major_id: "it",
    description: null,
    created_at: "",
    updated_at: "",
  },
  {
    id: "network",
    code: "NET101",
    name: "Mạng máy tính",
    major_id: "it",
    description: null,
    created_at: "",
    updated_at: "",
  },
];
function document(id: string, overrides: Partial<Document> = {}): Document {
  return {
    id,
    uploader_id: "student",
    subject_id: "ai",
    file_name: "Giáo trình.pdf",
    mime_type: "application/pdf",
    file_size: 100,
    visibility: "SUBJECT",
    processing_status: "READY",
    created_at: "",
    updated_at: "",
    ...overrides,
  };
}
const documents = [
  document("doc-ai"),
  document("doc-network", { subject_id: "network", visibility: "PUBLIC" }),
  document("my-private", {
    subject_id: null,
    visibility: "PRIVATE",
    file_name: "Ghi chú riêng.pdf",
  }),
  document("other-private", {
    subject_id: null,
    visibility: "PRIVATE",
    uploader_id: "other",
    file_name: "Ghi chú khác.pdf",
  }),
  document("processing", {
    processing_status: "PROCESSING",
    file_name: "Chưa sẵn sàng.pdf",
  }),
];
const created: Conversation = {
  id: "c-new",
  user_id: "student",
  title: "Ôn tập",
  scope: "SUBJECT",
  subject_id: "ai",
  document_id: null,
  created_at: "",
  updated_at: "",
};
function show() {
  const onCreated = vi.fn();
  const onCancel = vi.fn();
  render(
    <MemoryRouter>
      <NewConversationForm onCreated={onCreated} onCancel={onCancel} />
    </MemoryRouter>,
  );
  return { onCreated, onCancel };
}
beforeEach(() => {
  vi.clearAllMocks();
  role = "STUDENT";
  vi.mocked(subjectApi.list).mockResolvedValue(subjects);
  vi.mocked(documentApi.list).mockResolvedValue(documents);
  vi.mocked(conversationApi.create).mockResolvedValue(created);
});

test("searches Vietnamese subject names without accents and keeps selection and title while filtering", async () => {
  const user = userEvent.setup();
  const { onCreated } = show();
  const search = await screen.findByRole("searchbox", {
    name: "Tìm nguồn hỏi đáp",
  });
  const target = screen.getByRole("combobox", { name: "Môn học" });
  await chooseOption(user, target, "ai");
  await user.type(
    screen.getByLabelText("Tên hội thoại (không bắt buộc)"),
    "Ôn tập chương 1",
  );
  await user.type(search, "tri tue");
  expect(
    within(await openOptions(user, target)).getByRole("option", {
      name: /AI101.*Trí tuệ nhân tạo/,
    }),
  ).toBeInTheDocument();
  expect(
    within(await openOptions(user, target)).queryByRole("option", {
      name: /Mạng máy tính/,
    }),
  ).not.toBeInTheDocument();
  await user.clear(search);
  await user.type(search, "mang");
  expect(target).toHaveValue("ai");
  expect(screen.getByText(/Nguồn đã chọn được giữ nguyên/)).toBeInTheDocument();
  expect(screen.getByLabelText("Tên hội thoại (không bắt buộc)")).toHaveValue(
    "Ôn tập chương 1",
  );
  expect(conversationApi.create).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Tạo hội thoại" }));
  expect(conversationApi.create).toHaveBeenCalledWith({
    scope: "SUBJECT",
    title: "Ôn tập chương 1",
    subject_id: "ai",
  });
  expect(onCreated).toHaveBeenCalledWith(created);
});

test("disambiguates identical PDF names with subject and visibility and only offers ready documents", async () => {
  const user = userEvent.setup();
  show();
  await chooseOption(
    user,
    await screen.findByLabelText("Phạm vi hỏi đáp"),
    "DOCUMENT",
  );
  const target = screen.getByLabelText("Tài liệu sẵn sàng");
  expect(
    within(await openOptions(user, target)).getByRole("option", {
      name: /Giáo trình.pdf.*AI101.*Theo môn học/,
    }),
  ).toBeInTheDocument();
  expect(
    within(await openOptions(user, target)).getByRole("option", {
      name: /Giáo trình.pdf.*NET101.*Công khai/,
    }),
  ).toBeInTheDocument();
  expect(
    within(await openOptions(user, target)).queryByRole("option", {
      name: /Chưa sẵn sàng/,
    }),
  ).not.toBeInTheDocument();
  await user.type(screen.getByRole("searchbox"), "mang may tinh");
  expect(
    within(await openOptions(user, target)).getByRole("option", {
      name: /doc-network|NET101/,
    }),
  ).toBeInTheDocument();
  expect(
    within(await openOptions(user, target)).queryByRole("option", {
      name: /AI101/,
    }),
  ).not.toBeInTheDocument();
  await chooseOption(user, target, "doc-network");
  await user.click(screen.getByRole("button", { name: "Tạo hội thoại" }));
  expect(conversationApi.create).toHaveBeenCalledWith({
    scope: "DOCUMENT",
    document_id: "doc-network",
    title: "Cuộc trò chuyện mới",
  });
});

test("private scope only includes the owner's private PDFs and resets stale source when scope changes", async () => {
  const user = userEvent.setup();
  show();
  await chooseOption(user, await screen.findByLabelText("Môn học"), "ai");
  await user.type(screen.getByRole("searchbox"), "tri tue");
  await chooseOption(
    user,
    screen.getByLabelText("Phạm vi hỏi đáp"),
    "PRIVATE_DOCUMENT",
  );
  expect(screen.getByRole("searchbox")).toHaveValue("");
  const target = screen.getByLabelText("Tài liệu sẵn sàng");
  expect(target).toHaveValue("");
  expect(
    within(await openOptions(user, target)).getAllByRole("option"),
  ).toHaveLength(2);
  expect(
    within(await openOptions(user, target)).getByRole("option", {
      name: /Ghi chú riêng.pdf.*Riêng tư/,
    }),
  ).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Tạo hội thoại" })).toBeDisabled();
  await chooseOption(user, target, "my-private");
  await user.click(screen.getByRole("button", { name: "Tạo hội thoại" }));
  expect(conversationApi.create).toHaveBeenCalledWith({
    scope: "PRIVATE_DOCUMENT",
    document_id: "my-private",
    title: "Cuộc trò chuyện mới",
  });
});

test("offers clear search instead of an upload claim when no source matches", async () => {
  const user = userEvent.setup();
  show();
  await user.type(await screen.findByRole("searchbox"), "khong ton tai");
  expect(screen.getByText("Không tìm thấy nguồn phù hợp")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Tạo hội thoại" })).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "Xóa tìm kiếm" }));
  expect(screen.getByRole("searchbox")).toHaveValue("");
  expect(screen.getByLabelText("Môn học")).toHaveValue("");
  expect(conversationApi.create).not.toHaveBeenCalled();
});

test.each(["STUDENT", "LECTURER", "ADMIN"] as const)(
  "empty source offers the correct library route for %s",
  async (userRole) => {
    role = userRole;
    vi.mocked(documentApi.list).mockResolvedValue([]);
    const user = userEvent.setup();
    show();
    await chooseOption(
      user,
      await screen.findByLabelText("Phạm vi hỏi đáp"),
      "PRIVATE_DOCUMENT",
    );
    const link = screen.getByRole("link", { name: "Mở thư viện tài liệu" });
    expect(link).toHaveAttribute(
      "href",
      userRole === "STUDENT"
        ? "/student/personal-documents"
        : `/${userRole.toLowerCase()}/documents`,
    );
    expect(
      screen.getByRole("button", { name: "Tạo hội thoại" }),
    ).toBeDisabled();
  },
);

test("shows source loading failure and retries without creating a conversation", async () => {
  vi.mocked(subjectApi.list).mockRejectedValueOnce(
    new Error("Không tải được môn học."),
  );
  const user = userEvent.setup();
  show();
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Không tải được môn học.",
  );
  await user.click(screen.getByRole("button", { name: "Thử lại" }));
  expect(await screen.findByRole("searchbox")).toBeInTheDocument();
  expect(conversationApi.create).not.toHaveBeenCalled();
});

test("Enter while searching never creates a conversation even when a source is selected", async () => {
  const user = userEvent.setup();
  show();
  await chooseOption(user, await screen.findByLabelText("Môn học"), "ai");
  await user.type(screen.getByRole("searchbox"), "ai101{Enter}");
  expect(conversationApi.create).not.toHaveBeenCalled();
  expect(screen.getByLabelText("Môn học")).toHaveValue("ai");
});

test("same-name PDFs in the same subject remain distinguishable by their real IDs", async () => {
  vi.mocked(documentApi.list).mockResolvedValue([
    document("doc-one"),
    document("doc-two"),
  ]);
  const user = userEvent.setup();
  show();
  await chooseOption(
    user,
    await screen.findByLabelText("Phạm vi hỏi đáp"),
    "DOCUMENT",
  );
  const target = screen.getByLabelText("Tài liệu sẵn sàng");
  expect(
    within(await openOptions(user, target)).getByRole("option", {
      name: /ID doc-one$/,
    }),
  ).toBeInTheDocument();
  expect(
    within(await openOptions(user, target)).getByRole("option", {
      name: /ID doc-two$/,
    }),
  ).toBeInTheDocument();
  await chooseOption(user, target, "doc-two");
  await user.click(screen.getByRole("button", { name: "Tạo hội thoại" }));
  expect(conversationApi.create).toHaveBeenCalledWith(
    expect.objectContaining({ document_id: "doc-two" }),
  );
});

test("failed creation preserves chosen source, search and title for an explicit retry", async () => {
  vi.mocked(conversationApi.create).mockRejectedValueOnce(
    new Error("Nguồn không còn khả dụng."),
  );
  const user = userEvent.setup();
  const { onCreated, onCancel } = show();
  await chooseOption(user, await screen.findByLabelText("Môn học"), "ai");
  await user.type(screen.getByRole("searchbox"), "tri tue");
  await user.type(
    screen.getByLabelText("Tên hội thoại (không bắt buộc)"),
    "Bản ôn tập",
  );
  await user.click(screen.getByRole("button", { name: "Tạo hội thoại" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Nguồn không còn khả dụng.",
  );
  expect(screen.getByLabelText("Môn học")).toHaveValue("ai");
  expect(screen.getByRole("searchbox")).toHaveValue("tri tue");
  expect(screen.getByLabelText("Tên hội thoại (không bắt buộc)")).toHaveValue(
    "Bản ôn tập",
  );
  expect(onCreated).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Hủy" }));
  expect(onCancel).toHaveBeenCalledOnce();
  expect(conversationApi.create).toHaveBeenCalledOnce();
});

test("allows picking a specific subset of documents inside a subject conversation", async () => {
  vi.mocked(documentApi.list).mockResolvedValue([
    document("chap-1", { file_name: "Chương 1.pdf" }),
    document("chap-2", { file_name: "Chương 2.pdf" }),
    document("chap-3", { file_name: "Chương 3.pdf" }),
  ]);
  const user = userEvent.setup();
  show();
  await chooseOption(user, await screen.findByLabelText("Môn học"), "ai");
  expect(
    screen.getByText("Hỏi chung tất cả tài liệu môn (3 tệp)"),
  ).toBeInTheDocument();
  await user.click(screen.getByRole("checkbox", { name: /Chương 3\.pdf/ }));
  expect(screen.getByText("Đang chọn 2/3 tài liệu")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Tạo hội thoại" }));
  expect(conversationApi.create).toHaveBeenCalledWith({
    scope: "SUBJECT",
    title: "Cuộc trò chuyện mới",
    subject_id: "ai",
    selected_document_ids: ["chap-1", "chap-2"],
  });
});
