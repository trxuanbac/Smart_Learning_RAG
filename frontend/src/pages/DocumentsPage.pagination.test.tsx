import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, test, vi } from "vitest";
import { DocumentsPage } from "./DocumentsPage";
import { documentApi } from "../api/documentApi";
import type { Document } from "../types/domain";
import { chooseOption } from "../test/choose";

vi.mock("../contexts/AuthContext", () => ({
  useAuth: () => ({ currentUser: { id: "u1", role: "STUDENT" } }),
}));
vi.mock("../api/subjectApi", () => ({
  subjectApi: { list: vi.fn().mockResolvedValue([]) },
}));
vi.mock("../api/documentApi", () => ({
  documentApi: { list: vi.fn(), listPage: vi.fn(), get: vi.fn() },
}));
const document: Document = {
  id: "d1",
  uploader_id: "u1",
  subject_id: null,
  file_name: "First.pdf",
  mime_type: "application/pdf",
  file_size: 10,
  visibility: "PRIVATE",
  processing_status: "READY",
  created_at: "",
  updated_at: "",
};
beforeEach(() => {
  vi.mocked(documentApi.list).mockResolvedValue([document]);
});

test("library searches all authorized server pages and resets the selected page", async () => {
  vi.mocked(documentApi.listPage).mockImplementation(async (options) => ({
    items: [
      {
        ...document,
        file_name: options?.q
          ? "100%_\\ Found.pdf"
          : options?.offset
            ? "Later.pdf"
            : "First.pdf",
      },
    ],
    total: options?.q ? 1 : 42,
    offset: options?.offset ?? 0,
    limit: 20,
  }));
  render(
    <MemoryRouter>
      <DocumentsPage />
    </MemoryRouter>,
  );
  expect(await screen.findByText("First.pdf")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Sau" }));
  expect(await screen.findByText("Later.pdf")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Tìm tài liệu"), {
    target: { value: "100%_\\" },
  });
  expect(await screen.findByText("100%_\\ Found.pdf")).toBeInTheDocument();
  await waitFor(() =>
    expect(documentApi.listPage).toHaveBeenLastCalledWith(
      expect.objectContaining({ q: "100%_\\", offset: 0, limit: 20 }),
    ),
  );
  expect(screen.getByText("1–1 / 1 tài liệu")).toBeInTheDocument();
  expect(documentApi.list).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("Tìm tài liệu"), {
    target: { value: "" },
  });
  expect(await screen.findByText("First.pdf")).toBeInTheDocument();
  expect(documentApi.listPage).toHaveBeenLastCalledWith(
    expect.objectContaining({ offset: 0 }),
  );
});

test("student file type filter resets pagination and can be cleared with matching results", async () => {
  vi.mocked(documentApi.listPage).mockImplementation(async (options) => ({
    items: [
      {
        ...document,
        id: options?.file_type === "DOCX" ? "d2" : "d1",
        file_name: options?.file_type === "DOCX" ? "Notes.docx" : "First.pdf",
      },
    ],
    total: options?.file_type ? 1 : 21,
    offset: options?.offset ?? 0,
    limit: 20,
  }));
  render(
    <MemoryRouter>
      <DocumentsPage />
    </MemoryRouter>,
  );
  await screen.findByText("First.pdf");
  await userEvent.click(screen.getByRole("button", { name: "Sau" }));
  await screen.findByText("21–21 / 21 tài liệu");
  await chooseOption(userEvent, screen.getByLabelText("Loại tệp"), "DOCX");
  await screen.findByText("Notes.docx");
  expect(documentApi.listPage).toHaveBeenLastCalledWith(
    expect.objectContaining({ file_type: "DOCX", offset: 0 }),
  );
  await userEvent.click(screen.getByRole("button", { name: "Xóa bộ lọc" }));
  await screen.findByText("First.pdf");
  expect(screen.getByLabelText("Loại tệp")).toHaveValue("");
  const request = vi.mocked(documentApi.listPage).mock.lastCall?.[0];
  expect(request?.offset).toBe(0);
  expect(request?.file_type).toBeUndefined();
});
