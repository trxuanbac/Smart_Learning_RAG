/** Native multipart form behavior is covered in e2e/student.spec.ts. */
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { DocumentsPage } from "./DocumentsPage";
import { documentApi } from "../api/documentApi";
import { subjectApi } from "../api/subjectApi";
vi.mock("../contexts/AuthContext", () => {
  const auth = {
    currentUser: { id: "s1", role: "STUDENT", full_name: "Sinh viên" },
  };
  return {
    useAuth: () => auth,
    useOptionalAuth: () => auth,
  };
});
vi.mock("../api/documentApi", () => {
  const list = vi.fn();
  return {
    documentApi: {
      statusCounts: async () => ({
        total: 0,
        uploaded: 0,
        processing: 0,
        ready: 0,
        failed: 0,
      }),
      list,
      listPage: vi.fn(async (filters = {}) => {
        const items = await list(filters);
        return { items, total: items.length, offset: 0, limit: 20 };
      }),
      upload: vi.fn(),
      delete: vi.fn(),
      download: vi.fn(),
    },
  };
});
vi.mock("../api/subjectApi", () => ({ subjectApi: { list: vi.fn() } }));
test("student upload offers PRIVATE only and failed documents cannot be queried", async () => {
  vi.mocked(documentApi.list).mockResolvedValue([
    {
      id: "d1",
      uploader_id: "s1",
      subject_id: null,
      file_name: "Bài học.pdf",
      file_size: 30,
      mime_type: "application/pdf",
      visibility: "PRIVATE",
      processing_status: "FAILED",
      created_at: "",
      updated_at: "",
    },
  ]);
  vi.mocked(subjectApi.list).mockResolvedValue([]);
  render(
    <MemoryRouter>
      <DocumentsPage />
    </MemoryRouter>,
  );
  expect(await screen.findByText("Bài học.pdf")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Hỏi đáp" })).toBeDisabled();
  expect(
    screen.getByText("Xử lý thất bại", { selector: "span.badge" }),
  ).toBeInTheDocument();
  await userEvent.click(
    screen.getByRole("button", { name: /Tải tài liệu lên/ }),
  );
  const select = screen.getByLabelText("Phạm vi chia sẻ");
  expect(select).toHaveValue("PRIVATE");
  await userEvent.click(select);
  expect(
    within(screen.getByRole("listbox")).getAllByRole("option"),
  ).toHaveLength(1);
});

test("a long Unicode filename creates a valid conversation title without changing the document ID", async () => {
  const { conversationApi } = await import("../api/conversationApi");
  const filename = "📚".repeat(220) + ".pdf";
  vi.mocked(subjectApi.list).mockResolvedValue([]);
  vi.mocked(documentApi.list).mockResolvedValue([
    {
      id: "long-doc",
      uploader_id: "s1",
      subject_id: null,
      file_name: filename,
      file_size: 10,
      mime_type: "application/pdf",
      visibility: "PRIVATE",
      processing_status: "READY",
      created_at: "",
      updated_at: "",
    },
  ]);
  const create = vi.spyOn(conversationApi, "create").mockResolvedValue({
    id: "conversation1",
    user_id: "s1",
    title: "title",
    scope: "PRIVATE_DOCUMENT",
    document_id: "long-doc",
    subject_id: null,
    created_at: "",
    updated_at: "",
  });
  render(
    <MemoryRouter>
      <DocumentsPage />
    </MemoryRouter>,
  );
  await screen.findByText(filename);
  await userEvent.click(screen.getByRole("button", { name: "Hỏi đáp" }));
  const payload = create.mock.calls[0][0];
  expect(Array.from(payload.title!)).toHaveLength(200);
  expect(payload.title).toBe("📚".repeat(200));
  expect(payload.document_id).toBe("long-doc");
  create.mockRestore();
});

test("personal documents request only the current owner PRIVATE documents", async () => {
  vi.mocked(subjectApi.list).mockResolvedValue([]);
  vi.mocked(documentApi.list).mockResolvedValue([]);
  render(
    <MemoryRouter>
      <DocumentsPage personalOnly />
    </MemoryRouter>,
  );
  await screen.findByText("Chưa có tài liệu trong danh sách");
  expect(documentApi.list).toHaveBeenLastCalledWith(
    expect.objectContaining({ uploader_id: "s1", visibility: "PRIVATE" }),
  );
  expect(screen.queryByLabelText("Lọc môn học")).not.toBeInTheDocument();
});

test("subject-filtered documents show subject context banner and full-subject Q&A", async () => {
  const { conversationApi } = await import("../api/conversationApi");
  vi.mocked(subjectApi.list).mockResolvedValue([
    {
      id: "sub-ml",
      major_id: "m1",
      code: "ML",
      name: "Học máy",
      description: null,
      created_at: "",
      updated_at: "",
    },
  ]);
  vi.mocked(documentApi.list).mockResolvedValue([]);
  const create = vi.spyOn(conversationApi, "create").mockResolvedValue({
    id: "conv-subject",
    user_id: "s1",
    title: "Học máy",
    scope: "SUBJECT",
    document_id: null,
    subject_id: "sub-ml",
    created_at: "",
    updated_at: "",
  });
  render(
    <MemoryRouter initialEntries={["/student/documents?subject_id=sub-ml"]}>
      <DocumentsPage />
    </MemoryRouter>,
  );
  const banner = await screen.findByRole("region", {
    name: "Ngữ cảnh môn học",
  });
  expect(within(banner).getByText("Học máy")).toBeInTheDocument();
  await userEvent.click(
    within(banner).getByRole("button", { name: "Hỏi đáp toàn môn" }),
  );
  expect(create).toHaveBeenCalledWith({
    title: "Học máy",
    scope: "SUBJECT",
    subject_id: "sub-ml",
  });
  create.mockRestore();
});

test("clicking a document title opens the document preview reader", async () => {
  vi.mocked(subjectApi.list).mockResolvedValue([]);
  vi.mocked(documentApi.list).mockResolvedValue([
    {
      id: "doc-open-1",
      uploader_id: "s1",
      subject_id: null,
      file_name: "Chuong 2.pdf",
      file_size: 1024,
      mime_type: "application/pdf",
      visibility: "SUBJECT",
      processing_status: "READY",
      created_at: "",
      updated_at: "",
    },
  ]);
  vi.mocked(documentApi.download).mockResolvedValue(
    new Blob(["%PDF-1.4"], { type: "application/pdf" }),
  );
  render(
    <MemoryRouter>
      <DocumentsPage />
    </MemoryRouter>,
  );
  const titleButton = await screen.findByRole("button", {
    name: "Chuong 2.pdf",
  });
  await userEvent.click(titleButton);
  expect(documentApi.download).toHaveBeenCalledWith("doc-open-1");
  expect(
    await screen.findByRole("dialog", { name: "Chuong 2.pdf" }),
  ).toBeInTheDocument();
});
