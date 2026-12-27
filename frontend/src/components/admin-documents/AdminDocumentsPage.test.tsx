import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation, useNavigate } from "react-router-dom";
import { beforeEach, expect, test, vi } from "vitest";
import { DocumentsPage } from "../../pages/DocumentsPage";
import { documentApi } from "../../api/documentApi";
import { userApi } from "../../api/userApi";
import type { Document, User } from "../../types/domain";
import { changeValue } from "../../test/choose";

const adminId = "10000000-0000-4000-8000-000000000001";
const ownerId = "10000000-0000-4000-8000-000000000002";
const owner = {
  uploader_id: ownerId,
  full_name: "Nguyễn An",
  email: "an@example.test",
  role: "STUDENT" as const,
  is_active: false,
  document_count: 12,
  storage_bytes: 1048576,
};
vi.mock("../../contexts/AuthContext", () => ({
  useAuth: () => ({
    currentUser: {
      id: "10000000-0000-4000-8000-000000000001",
      full_name: "Quản trị viên",
      role: "ADMIN",
    },
  }),
}));
vi.mock("../../api/subjectApi", () => ({
  subjectApi: { list: vi.fn().mockResolvedValue([]) },
}));
vi.mock("../../api/userApi", () => ({
  userApi: {
    listPage: vi
      .fn()
      .mockResolvedValue({ items: [], total: 0, offset: 0, limit: 20 }),
    get: vi.fn(),
  },
}));
vi.mock("../../api/documentApi", () => ({
  documentApi: {
    listPage: vi.fn(),
    statusCounts: vi.fn(),
    privateOwnersPage: vi.fn(),
    privateOwner: vi.fn(),
    get: vi.fn(),
    updateMetadata: vi.fn(),
    retry: vi.fn(),
    delete: vi.fn(),
    download: vi.fn(),
  },
}));
function Location() {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <output data-testid="location">{location.search}</output>
      <button onClick={() => navigate(-1)}>Quay lại URL</button>
    </>
  );
}
function renderPage(search = "") {
  return render(
    <MemoryRouter initialEntries={[`/admin/documents${search}`]}>
      <DocumentsPage />
      <Location />
    </MemoryRouter>,
  );
}
beforeEach(() => {
  vi.mocked(documentApi.statusCounts).mockResolvedValue({
    total: 3,
    uploaded: 0,
    processing: 1,
    ready: 1,
    failed: 1,
  });
  vi.mocked(documentApi.listPage).mockResolvedValue({
    items: [],
    total: 0,
    offset: 0,
    limit: 20,
  });
  vi.mocked(documentApi.privateOwnersPage).mockResolvedValue({
    items: [owner],
    total: 1,
    offset: 0,
    limit: 20,
  });
  vi.mocked(documentApi.privateOwner).mockResolvedValue(owner);
  vi.mocked(userApi.get).mockResolvedValue({
    ...owner,
    id: ownerId,
    created_at: "",
    updated_at: "",
  });
});

function fixtureDocument(overrides: Partial<Document> = {}): Document {
  return {
    id: "10000000-0000-4000-8000-000000000003",
    uploader_id: ownerId,
    uploader: {
      id: ownerId,
      full_name: owner.full_name,
      email: owner.email,
      role: owner.role,
      is_active: false,
    },
    subject_id: null,
    file_name: "Bài giảng.docx",
    mime_type:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    file_size: 2048,
    visibility: "PUBLIC",
    processing_status: "FAILED",
    processing_error: "Không trích xuất được văn bản.",
    created_at: "2026-10-27T00:00:00Z",
    updated_at: "2026-10-27T00:00:00Z",
    ...overrides,
  };
}

test("admin defaults to shared scope and preserves its implicit union after clearing filters", async () => {
  renderPage();
  expect(
    await screen.findByRole("tab", { name: "Dùng chung" }),
  ).toHaveAttribute("aria-selected", "true");
  await waitFor(() =>
    expect(documentApi.listPage).toHaveBeenLastCalledWith(
      expect.objectContaining({ shared_only: true }),
    ),
  );
  changeValue(screen.getByLabelText("Lọc trạng thái"), "FAILED");
  await screen.findByRole("button", { name: "Xóa tất cả bộ lọc" });
  await userEvent.click(
    screen.getByRole("button", { name: "Xóa tất cả bộ lọc" }),
  );
  await waitFor(() => {
    expect(documentApi.listPage).toHaveBeenLastCalledWith(
      expect.objectContaining({ shared_only: true }),
    );
    expect(
      vi.mocked(documentApi.listPage).mock.lastCall?.[0]?.processing_status,
    ).toBeUndefined();
  });
});

test("private without an owner requests only the owner directory then shows exact private summary", async () => {
  renderPage("?tab=private");
  expect(
    await screen.findByRole("button", { name: /Nguyễn An.*an@example.test/ }),
  ).toBeVisible();
  expect(documentApi.listPage).not.toHaveBeenCalled();
  await userEvent.click(
    screen.getByRole("button", { name: /Nguyễn An.*an@example.test/ }),
  );
  expect(await screen.findByText(/12 tài liệu riêng tư/)).toBeVisible();
  expect(screen.getByText(/1.0 MB/)).toBeVisible();
  await waitFor(() =>
    expect(documentApi.listPage).toHaveBeenLastCalledWith(
      expect.objectContaining({ uploader_id: ownerId, visibility: "PRIVATE" }),
    ),
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Bỏ chọn người sở hữu" }),
  );
  expect(
    await screen.findByRole("heading", { name: "Người có tài liệu riêng tư" }),
  ).toBeVisible();
  expect(screen.getByTestId("location").textContent).not.toContain(
    "uploader_id",
  );
});

test("mine fixes the current administrator owner and browser back restores the previous tab", async () => {
  renderPage();
  await userEvent.click(await screen.findByRole("tab", { name: "Của tôi" }));
  await waitFor(() =>
    expect(documentApi.listPage).toHaveBeenLastCalledWith(
      expect.objectContaining({ uploader_id: adminId }),
    ),
  );
  expect(
    screen.queryByRole("button", { name: /Chọn người sở hữu/ }),
  ).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Quay lại URL" }));
  await waitFor(() =>
    expect(screen.getByRole("tab", { name: "Dùng chung" })).toHaveAttribute(
      "aria-selected",
      "true",
    ),
  );
});

test("advanced file and Vietnam date filters remain in the URL and page size changes pagination", async () => {
  renderPage("?tab=shared&page=3");
  await userEvent.click(
    await screen.findByRole("button", { name: /Bộ lọc nâng cao/ }),
  );
  changeValue(screen.getByLabelText("Loại tệp"), "DOCX");
  changeValue(
    screen.getByLabelText("Tải lên từ ngày (giờ Việt Nam)"),
    "2026-10-01",
  );
  changeValue(
    screen.getByLabelText("Tải lên đến ngày (giờ Việt Nam)"),
    "2026-10-27",
  );
  changeValue(screen.getByLabelText("Số tài liệu mỗi trang"), "50");
  await waitFor(() =>
    expect(documentApi.listPage).toHaveBeenLastCalledWith(
      expect.objectContaining({
        shared_only: true,
        file_type: "DOCX",
        date_from: "2026-10-01",
        date_to: "2026-10-27",
        limit: 50,
        offset: 0,
      }),
    ),
  );
  const url = screen.getByTestId("location").textContent;
  expect(url).toContain("file_type=DOCX");
  expect(url).toContain("date_from=2026-10-01");
});

test("retry leaves FAILED results and a late detail response cannot revert the followed job", async () => {
  const failed = fixtureDocument();
  const queued = fixtureDocument({
    processing_status: "UPLOADED",
    processing_error: null,
    updated_at: "2026-10-27T00:01:00Z",
  });
  let retried = false;
  let finishDetail!: (document: Document) => void;
  vi.mocked(documentApi.listPage).mockImplementation(async () => ({
    items: retried ? [] : [failed],
    total: retried ? 0 : 1,
    offset: 0,
    limit: 20,
  }));
  vi.mocked(documentApi.get).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finishDetail = resolve;
      }),
  );
  vi.mocked(documentApi.retry).mockImplementation(async () => {
    retried = true;
    return queued;
  });
  renderPage("?processing_status=FAILED");
  await userEvent.click(
    await screen.findByRole("button", { name: failed.file_name }),
  );
  const drawer = screen.getByRole("dialog", { name: failed.file_name });
  await userEvent.click(
    within(drawer).getByRole("button", { name: "Thử xử lý lại" }),
  );
  expect(await within(drawer).findByText("Đã tải lên")).toBeVisible();
  await act(async () => finishDetail(failed));
  expect(within(drawer).getByText("Đã tải lên")).toBeVisible();
  expect(
    within(drawer).queryByRole("button", { name: "Thử xử lý lại" }),
  ).toBeNull();
  await waitFor(() =>
    expect(screen.getByTestId("library-result-count")).toHaveTextContent(
      "0 tài liệu phù hợp",
    ),
  );
  await userEvent.click(
    within(drawer).getByRole("button", { name: "Đóng chi tiết tài liệu" }),
  );
  expect(screen.queryByRole("button", { name: failed.file_name })).toBeNull();
});

test("delete keeps the document and owner-aware confirmation on failure, then removes only after success", async () => {
  const document = fixtureDocument({ processing_status: "READY" });
  let deleted = false;
  vi.mocked(documentApi.listPage).mockImplementation(async () => ({
    items: deleted ? [] : [document],
    total: deleted ? 0 : 1,
    offset: 0,
    limit: 20,
  }));
  vi.mocked(documentApi.delete)
    .mockRejectedValueOnce(new Error("Tạm thời chưa xóa được."))
    .mockImplementationOnce(async () => {
      deleted = true;
    });
  renderPage();
  await userEvent.click(
    await screen.findByRole("button", {
      name: `Thao tác tài liệu ${document.file_name}`,
    }),
  );
  await userEvent.click(screen.getByRole("button", { name: "Xóa tài liệu" }));
  const confirmation = screen.getByRole("dialog", { name: "Xóa tài liệu?" });
  expect(confirmation).toHaveTextContent(owner.full_name);
  expect(confirmation).toHaveTextContent(owner.email);
  await userEvent.click(
    within(confirmation).getByRole("button", { name: "Xóa tài liệu" }),
  );
  expect(await within(confirmation).findByRole("alert")).toHaveTextContent(
    "Tạm thời chưa xóa được.",
  );
  expect(
    screen.getByRole("button", { name: document.file_name, hidden: true }),
  ).toBeInTheDocument();
  await userEvent.click(
    within(confirmation).getByRole("button", { name: "Xóa tài liệu" }),
  );
  await waitFor(() =>
    expect(screen.queryByRole("dialog", { name: "Xóa tài liệu?" })).toBeNull(),
  );
  expect(screen.queryByRole("button", { name: document.file_name })).toBeNull();
  expect(screen.getByTestId("library-result-count")).toHaveTextContent(
    "0 tài liệu",
  );
});

test("owner picker searches server pages by email and includes inactive identities", async () => {
  const inactive: User = {
    ...owner,
    id: ownerId,
    created_at: "",
    updated_at: "",
  };
  vi.mocked(userApi.listPage).mockImplementation(async (options) => ({
    items: options?.q ? [inactive] : [],
    total: options?.q ? 1 : 0,
    offset: options?.offset ?? 0,
    limit: 20,
  }));
  renderPage();
  await userEvent.click(
    await screen.findByRole("button", { name: "Chọn người sở hữu" }),
  );
  changeValue(
    screen.getByLabelText("Tìm người sở hữu theo tên hoặc email"),
    "an@example.test",
  );
  const pick = await screen.findByRole("button", {
    name: /Nguyễn An.*an@example.test.*Đã khóa/,
  });
  await userEvent.click(pick);
  await waitFor(() =>
    expect(screen.getByTestId("location").textContent).toContain(
      `uploader_id=${ownerId}`,
    ),
  );
  expect(
    screen.getByRole("button", { name: /Đổi người sở hữu: Nguyễn An/ }),
  ).toBeVisible();
  expect(documentApi.listPage).toHaveBeenLastCalledWith(
    expect.objectContaining({ shared_only: true, uploader_id: ownerId }),
  );
});

test("a private owner with no documents has an explicit empty state and no editable subject filter", async () => {
  vi.mocked(documentApi.privateOwner).mockResolvedValue({
    ...owner,
    document_count: 0,
    storage_bytes: 0,
  });
  renderPage(`?tab=private&uploader_id=${ownerId}`);
  expect(
    await screen.findByRole("heading", {
      name: "Người dùng này chưa có tài liệu riêng tư",
    }),
  ).toBeVisible();
  expect(screen.getByText(/0 tài liệu riêng tư · 0 KB/)).toBeVisible();
  await userEvent.click(
    screen.getByRole("button", { name: /Bộ lọc nâng cao/ }),
  );
  expect(screen.getByLabelText("Môn học")).toBeDisabled();
  expect(screen.getByText("Tài liệu riêng tư không gắn môn học")).toBeVisible();
});

test("a shared owner deep link keeps name, email and current role visible even with no results", async () => {
  renderPage(`?tab=shared&uploader_id=${ownerId}`);
  const context = await screen.findByRole("region", {
    name: "Người sở hữu đã chọn",
  });
  expect(within(context).getByText(owner.full_name)).toBeVisible();
  expect(within(context).getByText(owner.email)).toBeVisible();
  expect(within(context).getByText(/Sinh viên · Đã khóa/)).toBeVisible();
  await userEvent.click(
    within(context).getByRole("button", { name: "Bỏ chọn người sở hữu" }),
  );
  await waitFor(() =>
    expect(screen.getByTestId("location").textContent).not.toContain(
      "uploader_id",
    ),
  );
  expect(screen.getByRole("tab", { name: "Dùng chung" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
});

test.each(["success", "failure"])(
  "old delete %s cannot close or contaminate a confirmation opened after browser Back",
  async (outcome) => {
    const first = fixtureDocument({
      file_name: "First.docx",
      processing_status: "READY",
    });
    const second = fixtureDocument({
      id: "10000000-0000-4000-8000-000000000004",
      file_name: "Older Second.docx",
      processing_status: "READY",
    });
    vi.mocked(documentApi.listPage).mockImplementation(async (options) => ({
      items: [options?.q === "older" ? second : first],
      total: 1,
      offset: 0,
      limit: 20,
    }));
    let settle!: () => void;
    vi.mocked(documentApi.delete)
      .mockReset()
      .mockReturnValueOnce(
        new Promise<void>((resolve, reject) => {
          settle = () =>
            outcome === "success"
              ? resolve()
              : reject(new Error("Old deletion failed"));
        }),
      );
    render(
      <MemoryRouter
        initialEntries={[
          "/admin/documents?tab=shared&q=older",
          "/admin/documents?tab=shared",
        ]}
      >
        <DocumentsPage />
        <Location />
      </MemoryRouter>,
    );
    await userEvent.click(
      await screen.findByRole("button", {
        name: `Thao tác tài liệu ${first.file_name}`,
      }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Xóa tài liệu" }));
    await userEvent.click(
      within(screen.getByRole("dialog", { name: "Xóa tài liệu?" })).getByRole(
        "button",
        { name: "Xóa tài liệu" },
      ),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Quay lại URL", hidden: true }),
    );
    await userEvent.click(
      await screen.findByRole("button", {
        name: `Thao tác tài liệu ${second.file_name}`,
      }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Xóa tài liệu" }));
    await act(async () => settle());
    const dialog = screen.getByRole("dialog", { name: "Xóa tài liệu?" });
    expect(dialog).toHaveTextContent("Older Second.docx");
    expect(
      within(dialog).getByRole("button", { name: "Xóa tài liệu" }),
    ).toBeEnabled();
    expect(within(dialog).queryByRole("alert")).toBeNull();
  },
);

test("a pending filename draft is cancelled when browser Back restores a different owner", async () => {
  render(
    <MemoryRouter
      initialEntries={[
        `/admin/documents?tab=shared&uploader_id=${ownerId}`,
        "/admin/documents?tab=shared",
      ]}
    >
      <DocumentsPage />
      <Location />
    </MemoryRouter>,
  );
  const search = await screen.findByLabelText("Tìm tài liệu");
  changeValue(search, "stale-draft");
  fireEvent.click(screen.getByRole("button", { name: "Quay lại URL" }));
  await waitFor(() =>
    expect(screen.getByTestId("location")).toHaveTextContent(
      `uploader_id=${ownerId}`,
    ),
  );
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 400));
  });
  expect(screen.getByTestId("location").textContent).not.toContain(
    "stale-draft",
  );
  expect(screen.getByLabelText("Tìm tài liệu")).toHaveValue("");
});

test("the hero counts shared documents by stage, and never on the private tab", async () => {
  renderPage();
  const tally = await screen.findByLabelText(
    "Tài liệu dùng chung theo trạng thái",
  );
  expect(tally).toHaveTextContent("Dùng chung3Sẵn sàng1Đang xử lý1Xử lý lỗi1");
  expect(documentApi.statusCounts).toHaveBeenCalledTimes(1);
});

test("the private owner directory does not ask for status counts", async () => {
  renderPage("?tab=private");
  expect(
    await screen.findByRole("button", { name: /Nguyễn An.*an@example.test/ }),
  ).toBeVisible();
  expect(documentApi.statusCounts).not.toHaveBeenCalled();
});

test("updates document subject and sharing visibility in the detail drawer without re-uploading", async () => {
  const { subjectApi } = await import("../../api/subjectApi");
  const subjectId = "20000000-0000-4000-8000-000000000010";
  vi.mocked(subjectApi.list).mockResolvedValue([
    {
      id: subjectId,
      major_id: "m1",
      code: "NET101",
      name: "Mạng máy tính",
      description: null,
      created_at: "",
      updated_at: "",
    },
  ]);
  const initial = fixtureDocument({
    processing_status: "READY",
    processing_error: null,
    visibility: "PUBLIC",
    subject_id: null,
  });
  const updated = {
    ...initial,
    visibility: "SUBJECT" as const,
    subject_id: subjectId,
  };
  vi.mocked(documentApi.listPage).mockResolvedValue({
    items: [initial],
    total: 1,
    offset: 0,
    limit: 20,
  });
  vi.mocked(documentApi.get).mockResolvedValue(initial);
  vi.mocked(documentApi.updateMetadata).mockResolvedValue(updated);

  renderPage();
  fireEvent.click(
    await screen.findByRole("button", { name: "Bài giảng.docx" }),
  );
  const dialog = await screen.findByRole("dialog", { name: "Bài giảng.docx" });
  expect(
    within(dialog).getByTestId("document-pipeline-stepper"),
  ).toBeInTheDocument();
  changeValue(within(dialog).getByLabelText("Đổi phạm vi chia sẻ"), "SUBJECT");
  const saveButton = within(dialog).getByRole("button", {
    name: "Lưu thay đổi",
  });
  expect(saveButton).toBeDisabled();
  changeValue(within(dialog).getByLabelText("Đổi môn học"), subjectId);
  expect(saveButton).toBeEnabled();
  fireEvent.click(saveButton);
  await waitFor(() =>
    expect(documentApi.updateMetadata).toHaveBeenCalledWith(initial.id, {
      visibility: "SUBJECT",
      subject_id: subjectId,
    }),
  );
  expect(
    await within(dialog).findByText(
      "Đã cập nhật phạm vi chia sẻ và môn học tài liệu.",
    ),
  ).toBeVisible();
});

test("displays 6-step pipeline stepper and supports bulk retry and bulk delete", async () => {
  const user = userEvent.setup();
  const failedDoc = fixtureDocument({
    id: "10000000-0000-4000-8000-000000000011",
    file_name: "Lỗi OCR.pdf",
    processing_status: "FAILED",
    processing_stage: "OCR",
  });
  const activeDoc = fixtureDocument({
    id: "10000000-0000-4000-8000-000000000012",
    file_name: "Đang nhúng.pdf",
    processing_status: "PROCESSING",
    processing_stage: "EMBEDDING",
    processing_error: null,
  });
  vi.mocked(documentApi.listPage).mockResolvedValue({
    items: [failedDoc, activeDoc],
    total: 2,
    offset: 0,
    limit: 20,
  });
  vi.mocked(documentApi.get).mockResolvedValue(activeDoc);
  vi.mocked(documentApi.retry).mockResolvedValue({
    ...failedDoc,
    processing_status: "UPLOADED",
    processing_stage: "QUEUED",
    processing_error: null,
  });
  vi.mocked(documentApi.delete).mockResolvedValue(undefined);

  renderPage();
  await screen.findByRole("button", { name: "Lỗi OCR.pdf" });
  expect(screen.getAllByTestId("document-pipeline-stepper")).toHaveLength(2);

  await user.click(
    screen.getByRole("checkbox", { name: "Chọn tất cả tài liệu trên trang" }),
  );
  const bulkRegion = screen.getByRole("region", {
    name: "Thao tác hàng loạt trên tài liệu đã chọn",
  });
  expect(bulkRegion).toHaveTextContent("Đã chọn 2 tài liệu");
  await user.click(
    within(bulkRegion).getByRole("button", { name: "Xử lý lại mục lỗi (1)" }),
  );
  await waitFor(() =>
    expect(documentApi.retry).toHaveBeenCalledWith(failedDoc.id),
  );

  // Re-select and bulk delete
  await user.click(
    screen.getByRole("checkbox", { name: "Chọn tài liệu Đang nhúng.pdf" }),
  );
  await user.click(screen.getByRole("button", { name: "Xóa đã chọn (1)" }));
  const confirm = await screen.findByRole("dialog", {
    name: "Xóa 1 tài liệu đã chọn?",
  });
  await user.click(
    within(confirm).getByRole("button", { name: "Xóa 1 tài liệu" }),
  );
  await waitFor(() =>
    expect(documentApi.delete).toHaveBeenCalledWith(activeDoc.id),
  );
});
