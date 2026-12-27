import { render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { DashboardPage } from "./DashboardPage";
import { AdminDashboardPage } from "./AdminDashboardPage";
const auth = vi.hoisted(() => ({ role: "STUDENT" }));
vi.mock("../contexts/AuthContext", () => ({
  useAuth: () => ({
    currentUser: { id: "u1", full_name: "Người dùng", role: auth.role },
  }),
}));
afterEach(() => {
  vi.unstubAllGlobals();
  auth.role = "STUDENT";
});

it("gives lecturers a teaching home, not a study desk", async () => {
  auth.role = "LECTURER";
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json([], { headers: { "X-Total-Count": "0" } })),
  );
  render(
    <MemoryRouter initialEntries={["/lecturer"]}>
      <DashboardPage />
    </MemoryRouter>,
  );
  for (const name of [
    "Cần chú ý",
    "Bộ ôn tập",
    "Môn phụ trách",
    "Hỏi đáp gần đây",
  ])
    expect(await screen.findByRole("heading", { name })).toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "Học tiếp" })).toBeNull();
  expect(
    await screen.findByText(/Không có tài liệu lỗi, bản nháp/),
  ).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Soạn bộ ôn tập" })).toHaveAttribute(
    "href",
    "/lecturer/study-sets/new",
  );
});

it("gives students a study home whose main action asks the textbook", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json([])),
  );
  render(
    <MemoryRouter initialEntries={["/student"]}>
      <Routes>
        <Route path="/student" element={<DashboardPage />} />
        <Route path="/student/ask" element={<h1>Chọn nguồn hỏi đáp</h1>} />
      </Routes>
    </MemoryRouter>,
  );
  for (const name of ["Hôm nay", "Bộ ôn tập được giao", "Học tiếp"])
    expect(await screen.findByRole("heading", { name })).toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "Cần chú ý" })).toBeNull();
  await userEvent.click(screen.getByRole("link", { name: "Hỏi giáo trình" }));
  expect(
    screen.getByRole("heading", { name: "Chọn nguồn hỏi đáp" }),
  ).toBeInTheDocument();
});

it("keeps admin document and processing counts from server totals rather than preview rows", async () => {
  const statusTotals: Record<string, number> = {
    READY: 71,
    PROCESSING: 13,
    UPLOADED: 5,
    FAILED: 2,
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const path = new URL(url, "http://localhost");
      if (path.pathname.endsWith("/documents")) {
        const status = path.searchParams.get("processing_status");
        return Response.json([], {
          headers: {
            "X-Total-Count": String(status ? statusTotals[status] : 91),
          },
        });
      }
      // Usage rows are sorted by subject code, so they need the real shape.
      if (path.pathname.endsWith("/admin/subject-usage"))
        return Response.json([]);
      const count = path.pathname.endsWith("/users")
        ? 2
        : path.pathname.endsWith("/majors")
          ? 1
          : 3;
      return Response.json(
        Array.from({ length: count }, (_, index) => ({ id: String(index) })),
      );
    }),
  );
  render(
    <MemoryRouter>
      <AdminDashboardPage />
    </MemoryRouter>,
  );
  const documents = await screen.findByRole("link", { name: /^Tài liệu/ });
  expect(within(documents).getByText("91")).toBeInTheDocument();
  expect(
    within(screen.getByRole("link", { name: /^Người dùng/ })).getByText("2"),
  ).toBeInTheDocument();
  const statusPanel = screen.getByRole("region", {
    name: "Tình trạng xử lý tài liệu",
  });
  expect(
    within(statusPanel)
      .getAllByRole("definition")
      .map((element) => element.textContent),
  ).toEqual(["71", "13", "5", "2"]);
  expect(
    screen.getByRole("link", { name: /Theo dõi vận hành/ }),
  ).toHaveAttribute("href", "/admin/operations");
  expect(screen.getByRole("link", { name: /Nghiên cứu RAG/ })).toHaveAttribute(
    "href",
    "/admin/research",
  );
});

it("shows failed subject statistics and refreshes them without claiming all is clear", async () => {
  let failed = true;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url.includes("/admin/subject-usage") && failed)
        return Response.json(
          { detail: "Chưa tải được thống kê môn học." },
          { status: 503 },
        );
      return Response.json([], { headers: { "X-Total-Count": "0" } });
    }),
  );
  render(
    <MemoryRouter>
      <AdminDashboardPage />
    </MemoryRouter>,
  );
  const panel = screen.getByRole("region", { name: "Cần chú ý" });
  expect(await within(panel).findByRole("alert")).toBeVisible();
  expect(within(panel).queryByText(/Không có tài liệu chờ/)).toBeNull();
  failed = false;
  await userEvent.click(
    screen.getByRole("button", { name: "Làm mới thống kê" }),
  );
  expect(await within(panel).findByText(/Không có tài liệu chờ/)).toBeVisible();
});
