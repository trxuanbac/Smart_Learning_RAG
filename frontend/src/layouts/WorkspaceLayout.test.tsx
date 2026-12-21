import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, vi } from "vitest";
import { AuthProvider } from "../contexts/AuthContext";
import { authApi } from "../api/authApi";
import { ProtectedRoute } from "../routes/guards";
import { tokenStore } from "../utils/tokenStore";
import { WorkspaceLayout } from "./WorkspaceLayout";
import { LogoutPopover } from "../components/auth/LogoutPopover";

vi.mock("../api/authApi", () => ({
  authApi: { me: vi.fn(), logout: vi.fn() },
}));
const user = {
  id: "logout-fixture",
  full_name: "Người dùng kiểm thử",
  email: "fixture@example.com",
  role: "STUDENT" as const,
  is_active: true,
  created_at: "",
  updated_at: "",
};
beforeEach(() => {
  tokenStore.set("fixture-session-token");
  vi.mocked(authApi.me).mockResolvedValue(user);
});
afterEach(() => {
  delete window.google;
});

function show(
  role: "STUDENT" | "LECTURER" | "ADMIN" = "STUDENT",
  subPath = "",
) {
  const base = `/${role.toLowerCase()}`;
  render(
    <MemoryRouter initialEntries={[`${base}${subPath}`]}>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<p>Trang đăng nhập</p>} />
          <Route element={<ProtectedRoute />}>
            <Route path={base} element={<WorkspaceLayout />}>
              <Route index element={<p>Nội dung đang học</p>} />
              <Route path="account" element={<p>Hồ sơ của tôi</p>} />
              <Route path="documents" element={<p>Thư viện của tôi</p>} />
            </Route>
          </Route>
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
}

test("the breadcrumb follows the current route and returns to the real workspace home", async () => {
  show("STUDENT", "/documents");
  const breadcrumb = await screen.findByRole("navigation", {
    name: "Vị trí hiện tại",
  });
  expect(within(breadcrumb).getByText("Tài liệu")).toHaveAttribute(
    "aria-current",
    "page",
  );
  const home = within(breadcrumb).getByRole("link", {
    name: "Không gian học tập",
  });
  expect(home).toHaveAttribute("href", "/student");
  await userEvent.click(home);
  expect(await screen.findByText("Nội dung đang học")).toBeVisible();
  expect(within(breadcrumb).getByText("Tổng quan")).toHaveAttribute(
    "aria-current",
    "page",
  );
});

test("the header toggle keeps module navigation and account actions available when compact", async () => {
  show("STUDENT", "/documents");
  const toggle = await screen.findByRole("button", {
    name: "Thu gọn thanh bên",
  });
  const navigation = screen.getByRole("navigation", {
    name: "Điều hướng chính",
  });
  const sidebar = navigation.closest("aside");
  expect(toggle).toHaveAttribute("aria-expanded", "true");
  expect(sidebar).toContainElement(toggle);
  expect(toggle).toHaveAttribute("aria-controls", navigation.id);

  await userEvent.click(toggle);
  expect(sidebar).toBeVisible();
  expect(navigation).toBeVisible();
  const documents = within(navigation).getByRole("link", {
    name: "Tài liệu",
  });
  expect(documents).toBeVisible();
  expect(documents).toHaveAttribute("title", "Tài liệu");
  expect(documents).toHaveAttribute("aria-current", "page");
  expect(
    screen.getByRole("button", { name: "Mở menu tài khoản" }),
  ).toBeVisible();
  expect(screen.getByText("Thư viện của tôi")).toBeVisible();
  expect(toggle).toHaveAccessibleName("Mở rộng thanh bên");
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  expect(toggle).toHaveFocus();

  await userEvent.click(toggle);
  expect(navigation).toBeVisible();
  expect(toggle).toHaveAccessibleName("Thu gọn thanh bên");
  expect(
    screen.getByRole("button", { name: "Mở menu tài khoản" }),
  ).toBeVisible();
  expect(tokenStore.get()).toBe("fixture-session-token");
});

test("compact navigation changes pages and keeps the toggle accessible by keyboard", async () => {
  show("STUDENT", "/documents");
  const toggle = await screen.findByRole("button", {
    name: "Thu gọn thanh bên",
  });
  toggle.focus();
  await userEvent.keyboard("{Enter}");
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  expect(toggle).toHaveFocus();

  const navigation = screen.getByRole("navigation", {
    name: "Điều hướng chính",
  });
  await userEvent.click(
    within(navigation).getByRole("link", { name: "Tổng quan" }),
  );
  expect(await screen.findByText("Nội dung đang học")).toBeVisible();
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  expect(navigation).toBeVisible();
  expect(
    within(navigation).getByRole("link", { name: "Tổng quan" }),
  ).toHaveAttribute("aria-current", "page");
  const compactMenu = await openMenu();
  expect(
    within(compactMenu).getByRole("button", { name: "Trợ giúp" }),
  ).toBeVisible();
  await userEvent.keyboard("{Escape}");

  toggle.focus();
  await userEvent.keyboard(" ");
  expect(toggle).toHaveAttribute("aria-expanded", "true");
  expect(toggle).toHaveFocus();
  const menu = await openMenu();
  expect(within(menu).getByRole("button", { name: "Trợ giúp" })).toBeVisible();
  expect(within(menu).getByRole("button", { name: "Đăng xuất" })).toBeVisible();
});

async function openMenu() {
  await userEvent.click(
    await screen.findByRole("button", { name: "Mở menu tài khoản" }),
  );
  return screen.findByRole("dialog", { name: "Menu tài khoản" });
}
async function openLogout() {
  const menu = await openMenu();
  await userEvent.click(
    within(menu).getByRole("button", { name: "Đăng xuất" }),
  );
  return screen.findByRole("dialog", { name: "Đăng xuất tài khoản?" });
}

test("profile keeps account actions hidden until clicked and toggles without logout", async () => {
  show();
  const trigger = await screen.findByRole("button", {
    name: "Mở menu tài khoản",
  });
  expect(within(trigger).getByText(user.full_name)).toBeInTheDocument();
  expect(within(trigger).getByText("Sinh viên")).toBeInTheDocument();
  expect(trigger).toHaveAttribute("aria-expanded", "false");
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Đăng xuất" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Trợ giúp" }),
  ).not.toBeInTheDocument();
  const menu = await openMenu();
  expect(
    within(menu).getByRole("button", { name: "Trợ giúp" }),
  ).toBeInTheDocument();
  expect(
    within(menu).getByRole("button", { name: "Đăng xuất" }),
  ).toBeInTheDocument();
  await userEvent.click(trigger);
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(tokenStore.get()).toBe("fixture-session-token");
});

test.each(["STUDENT", "LECTURER", "ADMIN"] as const)(
  "%s opens settings from the profile menu without replacing ongoing work",
  async (role) => {
    vi.mocked(authApi.me).mockResolvedValue({ ...user, role });
    show(role);
    await screen.findByRole("button", { name: "Mở menu tài khoản" });
    expect(
      within(
        screen.getByRole("navigation", { name: "Điều hướng chính" }),
      ).queryByRole("link", { name: "Tài khoản" }),
    ).not.toBeInTheDocument();
    const menu = await openMenu();
    const account = within(menu).getByRole("link", {
      name: "Tài khoản",
    });
    expect(account).toHaveAttribute("href", `/${role.toLowerCase()}/account`);
    await userEvent.click(account);
    const settings = await screen.findByRole("dialog", { name: "Cài đặt" });
    expect(
      within(settings).getByRole("tab", { name: "Hồ sơ" }),
    ).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Nội dung đang học")).toBeInTheDocument();
    expect(
      screen.queryByRole("dialog", { name: "Menu tài khoản" }),
    ).not.toBeInTheDocument();
    await userEvent.click(
      within(settings).getByRole("button", { name: "Đóng cài đặt" }),
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(
      screen.getByRole("button", { name: "Mở menu tài khoản" }),
    ).toHaveFocus();
    expect(tokenStore.get()).toBe("fixture-session-token");
  },
);

test("help opens the 2-column Help Center modal with search, tabs, shortcuts, and working library link", async () => {
  show();
  const menu = await openMenu();
  await userEvent.click(within(menu).getByRole("button", { name: "Trợ giúp" }));
  const help = await screen.findByRole("dialog", {
    name: "Trợ giúp",
  });
  expect(screen.getAllByRole("dialog")).toHaveLength(1);
  expect(
    within(help).getByRole("heading", { name: "Hướng dẫn sử dụng" }),
  ).toBeInTheDocument();
  expect(
    within(help).getByRole("link", { name: "Mở thư viện tài liệu" }),
  ).toHaveAttribute("href", "/student/documents");

  // Switch to Keyboard Shortcuts tab inside the Help Center modal
  await userEvent.click(within(help).getByRole("tab", { name: "Phím tắt" }));
  expect(
    within(help).getByRole("heading", { name: "Phím tắt bàn phím" }),
  ).toBeInTheDocument();

  // Arrow keys move between index tabs.
  await userEvent.keyboard("{ArrowDown}");
  expect(
    within(help).getByRole("tab", { name: "Quyền riêng tư" }),
  ).toHaveFocus();
  expect(
    within(help).getByRole("heading", { name: "Ai thấy được gì" }),
  ).toBeInTheDocument();

  // Search reads every line, accents optional, and only shows this role's content.
  await userEvent.type(
    within(help).getByRole("searchbox", { name: "Tìm kiếm mục trợ giúp" }),
    "the nho",
  );
  expect(
    within(help).getByRole("heading", { name: "Thẻ nhớ" }),
  ).toBeInTheDocument();
  expect(within(help).queryByText("Soạn bộ ôn tập")).not.toBeInTheDocument();
  await userEvent.clear(
    within(help).getByRole("searchbox", { name: "Tìm kiếm mục trợ giúp" }),
  );

  // Close restores focus to profile menu trigger
  await userEvent.click(
    within(help).getByRole("button", { name: "Đóng trợ giúp" }),
  );
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
  expect(
    screen.getByRole("button", { name: "Mở menu tài khoản" }),
  ).toHaveFocus();

  // Reopen Help Center and navigate via Open document library
  const reopened = await openMenu();
  await userEvent.click(
    within(reopened).getByRole("button", { name: "Trợ giúp" }),
  );
  const helpAgain = await screen.findByRole("dialog", { name: "Trợ giúp" });
  await userEvent.click(
    within(helpAgain).getByRole("link", { name: "Mở thư viện tài liệu" }),
  );
  expect(await screen.findByText("Thư viện của tôi")).toBeInTheDocument();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

test("outside click dismisses the nonmodal menu without ending the session", async () => {
  show();
  const menu = await openMenu();
  expect(menu).not.toHaveAttribute("aria-modal", "true");
  expect(document.querySelector(".dialog-overlay")).toBeNull();
  await userEvent.click(screen.getByText("Nội dung đang học"));
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
  expect(tokenStore.get()).toBe("fixture-session-token");
});

test("logout opens a modal and cancel preserves the session and returns profile focus", async () => {
  show();
  const confirmation = await openLogout();
  expect(confirmation).toHaveAttribute("aria-modal", "true");
  expect(document.querySelector(".dialog-overlay")).toBeVisible();
  expect(
    screen.queryByRole("dialog", { name: "Menu tài khoản" }),
  ).not.toBeInTheDocument();
  await waitFor(() =>
    expect(
      within(confirmation).getByRole("button", { name: "Hủy" }),
    ).toHaveFocus(),
  );
  expect(tokenStore.get()).toBe("fixture-session-token");
  await userEvent.click(
    within(confirmation).getByRole("button", { name: "Hủy" }),
  );
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
  expect(tokenStore.get()).toBe("fixture-session-token");
  expect(
    screen.getByRole("button", { name: "Mở menu tài khoản" }),
  ).toHaveFocus();
});

test("Escape dismisses the logout modal without ending the session", async () => {
  show();
  await openLogout();
  await userEvent.keyboard("{Escape}");
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
  expect(
    screen.getByRole("button", { name: "Mở menu tài khoản" }),
  ).toHaveFocus();
  expect(tokenStore.get()).toBe("fixture-session-token");
});

test("a failed logout stays in the modal with a safe error and can be cancelled", async () => {
  const onLogout = vi.fn(() => {
    throw new Error("Private session debug detail");
  });
  render(
    <MemoryRouter>
      <LogoutPopover user={user} onLogout={onLogout} />
    </MemoryRouter>,
  );
  const confirmation = await openLogout();
  expect(onLogout).not.toHaveBeenCalled();
  await userEvent.click(
    within(confirmation).getByRole("button", { name: "Đăng xuất" }),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Không đăng xuất được. Vui lòng thử lại.",
  );
  expect(
    screen.queryByText("Private session debug detail"),
  ).not.toBeInTheDocument();
  expect(confirmation).toHaveAttribute("aria-modal", "true");
  expect(onLogout).toHaveBeenCalledTimes(1);
  await userEvent.click(
    within(confirmation).getByRole("button", { name: "Hủy" }),
  );
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
  expect(tokenStore.get()).toBe("fixture-session-token");
  await openLogout();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

test("only explicit confirmation clears the session and disables Google automatic selection", async () => {
  const disableAutoSelect = vi.fn();
  window.google = {
    accounts: {
      id: { initialize: vi.fn(), renderButton: vi.fn(), disableAutoSelect },
    },
  };
  show();
  let confirmation = await openLogout();
  expect(disableAutoSelect).not.toHaveBeenCalled();
  await userEvent.click(
    within(confirmation).getByRole("button", { name: "Hủy" }),
  );
  expect(disableAutoSelect).not.toHaveBeenCalled();
  confirmation = await openLogout();
  await userEvent.click(
    within(confirmation).getByRole("button", { name: "Đăng xuất" }),
  );
  expect(await screen.findByText("Trang đăng nhập")).toBeInTheDocument();
  expect(tokenStore.get()).toBeNull();
  expect(screen.queryByText("Nội dung đang học")).not.toBeInTheDocument();
  expect(disableAutoSelect).toHaveBeenCalledTimes(1);
});

test("keyboard opens the menu and Escape restores trigger focus", async () => {
  show();
  const trigger = await screen.findByRole("button", {
    name: "Mở menu tài khoản",
  });
  trigger.focus();
  await userEvent.keyboard("{Enter}");
  const menu = await screen.findByRole("dialog", {
    name: "Menu tài khoản",
  });
  expect(within(menu).getByRole("link", { name: "Tài khoản" })).toHaveFocus();
  await userEvent.keyboard("{Escape}");
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
  expect(trigger).toHaveFocus();
  expect(tokenStore.get()).toBe("fixture-session-token");
});
