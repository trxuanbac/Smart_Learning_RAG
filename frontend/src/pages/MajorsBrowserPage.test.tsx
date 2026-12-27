import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, test, vi } from "vitest";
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
    {
      id: "m2",
      code: "SE",
      name: "Kỹ thuật phần mềm",
      description: "Phát triển hệ thống lớn",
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
  const links = screen.getAllByRole("link", { name: "Xem môn học" });
  expect(links[0]).toHaveAttribute("href", "/student/subjects?major_id=m1");
  expect(await screen.findByText("2 môn học")).toBeInTheDocument();
  expect(screen.getByText("ML")).toBeInTheDocument();
  expect(screen.getByText("Học máy")).toBeInTheDocument();

  // Hovering alone keeps the book closed; only clicking toggles it open
  const bookTrigger = screen.getByRole("button", {
    name: "Mở sách ngành Công nghệ thông tin",
  });
  fireEvent.mouseEnter(bookTrigger);
  expect(bookTrigger).toHaveAttribute("aria-expanded", "false");
  expect(bookTrigger).not.toHaveAttribute("data-open");

  fireEvent.click(bookTrigger);
  const openedTrigger = screen.getByRole("button", {
    name: "Gấp sách ngành Công nghệ thông tin",
  });
  expect(openedTrigger).toHaveAttribute("aria-expanded", "true");
  expect(openedTrigger).toHaveAttribute("data-open", "true");
  expect(openedTrigger.closest("li")).toHaveAttribute("data-open", "true");

  // Subject rows inside the opened book link directly to that subject without folding the book
  const mlLink = screen.getByRole("link", { name: /ML\s*Học máy/i });
  expect(mlLink).toHaveAttribute(
    "href",
    "/student/subjects?major_id=m1&subject_id=s1",
  );
  fireEvent.click(mlLink);
  expect(openedTrigger).toHaveAttribute("aria-expanded", "true");

  // Opening a second book automatically folds the previously opened book shut
  const secondBookTrigger = screen.getByRole("button", {
    name: "Mở sách ngành Kỹ thuật phần mềm",
  });
  fireEvent.click(secondBookTrigger);
  expect(
    screen.getByRole("button", { name: "Mở sách ngành Công nghệ thông tin" }),
  ).toHaveAttribute("aria-expanded", "false");
  expect(
    screen.getByRole("button", { name: "Gấp sách ngành Kỹ thuật phần mềm" }),
  ).toHaveAttribute("aria-expanded", "true");

  // Filter majors by subject name or major code
  fireEvent.change(screen.getByLabelText("Tìm ngành học"), {
    target: { value: "Trí tuệ nhân tạo" },
  });
  expect(screen.getByText("Công nghệ thông tin")).toBeInTheDocument();
  expect(screen.queryByText("Kỹ thuật phần mềm")).not.toBeInTheDocument();
});
