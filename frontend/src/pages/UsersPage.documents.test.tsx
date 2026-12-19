import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, expect, test, vi } from "vitest";
import { UsersPage } from "./UsersPage";
const admin = {
  id: "11111111-1111-4111-8111-111111111111",
  full_name: "Quản trị",
  email: "admin@example.test",
  role: "ADMIN",
  is_active: true,
};
const owner = {
  id: "22222222-2222-4222-8222-222222222222",
  full_name: "Người dùng bị khóa",
  email: "owner@example.test",
  role: "STUDENT",
  is_active: false,
  created_at: "2026-10-01T00:00:00Z",
  updated_at: "2026-10-01T00:00:00Z",
};
vi.mock("../contexts/AuthContext", () => ({
  useAuth: () => ({ currentUser: admin, refreshUser: vi.fn() }),
}));
afterEach(() => vi.unstubAllGlobals());
function Location() {
  return <output aria-label="Địa chỉ hiện tại">{useLocation().search}</output>;
}
function setup() {
  const fetcher = vi.fn().mockImplementation(() =>
    Promise.resolve(
      new Response(JSON.stringify([owner]), {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "X-Total-Count": "41",
        },
      }),
    ),
  );
  vi.stubGlobal("fetch", fetcher);
  render(
    <MemoryRouter>
      <UsersPage />
      <Location />
    </MemoryRouter>,
  );
  return fetcher;
}
test("inactive user's document actions carry explicit tab and immutable uploader ID", async () => {
  setup();
  const link = await screen.findByRole("link", {
    name: `Xem tài liệu riêng tư của ${owner.full_name}`,
  });
  fireEvent.click(link);
  await waitFor(() =>
    expect(screen.getByLabelText("Địa chỉ hiện tại")).toHaveTextContent(
      `tab=private&uploader_id=${owner.id}`,
    ),
  );
});
test("user directory searches on backend and shows actual paged total", async () => {
  const fetcher = setup();
  await screen.findByText(owner.email);
  expect(screen.getByText("41 tài khoản")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Tìm người dùng"), {
    target: { value: "another@example.test" },
  });
  await waitFor(() =>
    expect(
      fetcher.mock.calls.some(
        (call) =>
          new URL(String(call[0]), "http://localhost").searchParams.get("q") ===
          "another@example.test",
      ),
    ).toBe(true),
  );
  expect(
    new URL(
      String(fetcher.mock.calls[0][0]),
      "http://localhost",
    ).searchParams.get("limit"),
  ).toBe("20");
});

test("role and status filters are sent to the server", async () => {
  const fetcher = setup();
  await screen.findByText(owner.email);
  fireEvent.click(screen.getByRole("button", { name: "Giảng viên" }));
  fireEvent.change(screen.getByLabelText("Trạng thái tài khoản"), {
    target: { value: "locked" },
  });
  await waitFor(() =>
    expect(
      fetcher.mock.calls.some((call) => {
        const params = new URL(String(call[0]), "http://localhost")
          .searchParams;
        return (
          params.get("role") === "LECTURER" &&
          params.get("is_active") === "false"
        );
      }),
    ).toBe(true),
  );
});
