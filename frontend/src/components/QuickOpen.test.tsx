import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, expect, test, vi } from "vitest";
import { QuickOpen } from "./QuickOpen";

const listSubjects = vi.fn();
const listDocuments = vi.fn();
vi.mock("../api/subjectApi", () => ({
  subjectApi: { list: () => listSubjects() },
}));
vi.mock("../api/documentApi", () => ({
  documentApi: {
    listPage: (options: { q?: string }) => listDocuments(options),
  },
}));

function Where() {
  const location = useLocation();
  return <p data-testid="where">{location.pathname + location.search}</p>;
}

function setup() {
  return render(
    <MemoryRouter initialEntries={["/student"]}>
      <QuickOpen
        base="/student"
        pages={[
          { label: "Tổng quan", to: "/student" },
          { label: "Sổ tay trích dẫn", to: "/student/notebook" },
        ]}
      />
      <Routes>
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  listSubjects.mockReset().mockResolvedValue([
    {
      id: "s1",
      major_id: "m1",
      code: "GT1",
      name: "Giải tích 1",
      description: null,
      created_at: "",
      updated_at: "",
    },
  ]);
  listDocuments.mockReset().mockResolvedValue({
    items: [
      {
        id: "d1",
        uploader_id: "u",
        subject_id: "s1",
        file_name: "giai-tich-chuong-2.pdf",
        mime_type: "application/pdf",
        file_size: 1,
        visibility: "SHARED",
        processing_status: "READY",
        created_at: "",
        updated_at: "",
      },
    ],
    total: 1,
    offset: 0,
    limit: 200,
  });
});

test("Ctrl+K opens it and accent-free typing finds a page", async () => {
  const user = userEvent.setup();
  setup();
  await user.keyboard("{Control>}k{/Control}");
  const field = await screen.findByRole("combobox", {
    name: "Tìm trang, môn học hoặc tài liệu",
  });
  await user.type(field, "so tay");
  expect(
    screen.getByRole("option", { name: /Sổ tay trích dẫn/ }),
  ).toHaveAttribute("aria-selected", "true");
  await user.keyboard("{Enter}");
  expect(screen.getByTestId("where")).toHaveTextContent("/student/notebook");
  expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
});

test("a subject and a matching document open the documents page", async () => {
  const user = userEvent.setup();
  setup();
  await user.click(screen.getByRole("button", { name: "Tìm nhanh" }));
  await user.type(screen.getByRole("combobox"), "giai tich");
  expect(
    await screen.findByRole("option", { name: /Giải tích 1/ }),
  ).toBeInTheDocument();
  const doc = await screen.findByRole("option", {
    name: /giai-tich-chuong-2\.pdf/,
  });
  expect(listDocuments).toHaveBeenCalledWith(
    expect.objectContaining({ limit: 200 }),
  );
  // The whole library fit in one page, so no server search was needed.
  expect(listDocuments).not.toHaveBeenCalledWith(
    expect.objectContaining({ q: expect.anything() }),
  );
  await user.click(doc);
  await waitFor(() =>
    expect(screen.getByTestId("where")).toHaveTextContent(
      "/student/documents?q=giai-tich-chuong-2.pdf&subject_id=s1",
    ),
  );
});
