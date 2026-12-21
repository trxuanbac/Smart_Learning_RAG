import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { vi } from "vitest";
import { MajorsBrowserPage } from "./MajorsBrowserPage";
import { majorApi } from "../api/majorApi";
vi.mock("../api/majorApi", () => ({ majorApi: { list: vi.fn() } }));
vi.mock("../api/subjectApi", () => ({
  subjectApi: {
    list: vi.fn().mockResolvedValue([
      { id: "s1", major_id: "m1", code: "ML", name: "Học máy" },
      { id: "s2", major_id: "m1", code: "AI", name: "Trí tuệ nhân tạo" },
    ]),
  },
}));
vi.mock("../contexts/AuthContext", () => ({
  useAuth: () => ({ currentUser: { role: "STUDENT" } }),
}));
test("loads actual majors and links to the existing subject page with an ID filter", async () => {
  vi.mocked(majorApi.list).mockResolvedValue([
    {
      id: "m1",
      code: "IT",
      name: "Công nghệ thông tin",
      description: null,
      created_at: "",
      updated_at: "",
    },
  ]);
  render(
    <MemoryRouter>
      <MajorsBrowserPage />
    </MemoryRouter>,
  );
  expect(await screen.findByText("Công nghệ thông tin")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Xem môn học" })).toHaveAttribute(
    "href",
    "/student/subjects?major_id=m1",
  );
  // Each major stands as a book listing the subjects inside it.
  expect(await screen.findByText("2 môn học")).toBeInTheDocument();
  expect(screen.getByText("ML")).toBeInTheDocument();
});
