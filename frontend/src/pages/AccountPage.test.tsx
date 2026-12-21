import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, vi } from "vitest";
import { AuthProvider } from "../contexts/AuthContext";
import { authApi } from "../api/authApi";
import { WorkspaceLayout } from "../layouts/WorkspaceLayout";
import { AccountPage } from "./AccountPage";
vi.mock("../api/authApi", () => ({
  authApi: {
    me: vi.fn(),
    account: vi.fn(),
    updateProfile: vi.fn(),
    changePassword: vi.fn(),
    logoutAll: vi.fn(),
  },
}));
const user = {
  id: "student",
  full_name: "Nguyễn An",
  email: "an@example.com",
  role: "STUDENT" as const,
  is_active: true,
  created_at: "",
  updated_at: "",
};
beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.setItem("smart-learning-rag.access-token", "app-token");
  vi.mocked(authApi.me).mockResolvedValue(user);
  vi.mocked(authApi.account).mockResolvedValue({
    has_password: true,
    google_linked: false,
    password_reset_enabled: false,
  });
});
function show() {
  render(
    <MemoryRouter initialEntries={["/student/account"]}>
      <AuthProvider>
        <Routes>
          <Route path="/student" element={<WorkspaceLayout />}>
            <Route path="account" element={<AccountPage />} />
          </Route>
          <Route path="/login" element={<p>Trang đăng nhập</p>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
}
async function selectTab(name: string) {
  await userEvent.click(await screen.findByRole("tab", { name }));
}
async function editName() {
  await userEvent.click(
    await screen.findByRole("button", { name: "Chỉnh sửa tên" }),
  );
  return screen.findByLabelText("Họ và tên");
}

test("settings initially show profile and defer the security read", async () => {
  show();
  expect(
    await screen.findByRole("heading", { name: "Cài đặt", level: 1 }),
  ).toBeVisible();
  expect(screen.getByRole("tab", { name: "Hồ sơ" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  expect(screen.getByText(user.email)).toBeVisible();
  expect(screen.queryByLabelText("Họ và tên")).not.toBeInTheDocument();
  expect(screen.queryByText("Hạn mức sử dụng")).not.toBeInTheDocument();
  expect(authApi.account).not.toHaveBeenCalled();
  expect(screen.queryByRole("tab", { name: "Mức sử dụng" })).toBeNull();
});

test("appearance switches colour mode and language from previews", async () => {
  show();
  await selectTab("Giao diện");
  const dark = await screen.findByRole("radio", { name: /Tối/ });
  await userEvent.click(dark);
  expect(dark).toBeChecked();
  expect(document.documentElement.dataset.theme).toBe("dark");
  await userEvent.click(screen.getByRole("radio", { name: /Sáng/ }));
  expect(document.documentElement.dataset.theme).toBe("light");
  const english = screen.getByRole("radio", { name: /English/ });
  await userEvent.click(english);
  expect(english).toBeChecked();
  const vietnamese = screen.getByRole("radio", { name: /Tiếng Việt/ });
  await userEvent.click(vietnamese);
  expect(vietnamese).toBeChecked();
});

test("editing a display name updates the real profile and closes the editor", async () => {
  show();
  const name = await editName();
  await userEvent.clear(name);
  await userEvent.type(name, "Nguyễn Bình");
  vi.mocked(authApi.updateProfile).mockResolvedValue({
    ...user,
    full_name: "Nguyễn Bình",
  });
  vi.mocked(authApi.me).mockResolvedValue({
    ...user,
    full_name: "Nguyễn Bình",
  });
  await userEvent.click(screen.getByRole("button", { name: "Lưu thay đổi" }));
  expect(await screen.findByRole("status")).toHaveTextContent(
    "Đã cập nhật hồ sơ.",
  );
  expect(authApi.updateProfile).toHaveBeenCalledWith("Nguyễn Bình");
  expect(screen.queryByLabelText("Họ và tên")).not.toBeInTheDocument();
  expect(
    within(screen.getByRole("button", { name: "Mở menu tài khoản" })).getByText(
      "Nguyễn Bình",
    ),
  ).toBeVisible();
});

test("canceling name editing restores the saved value without changing the account", async () => {
  show();
  const name = await editName();
  await userEvent.clear(name);
  await userEvent.type(name, "Tên chưa lưu");
  await userEvent.click(screen.getByRole("button", { name: "Hủy" }));
  expect(authApi.updateProfile).not.toHaveBeenCalled();
  expect(await editName()).toHaveValue("Nguyễn An");
});

test("a failed profile save keeps the draft available for correction and retry", async () => {
  vi.mocked(authApi.updateProfile).mockRejectedValueOnce(
    new Error("Không lưu được hồ sơ."),
  );
  show();
  const name = await editName();
  await userEvent.clear(name);
  await userEvent.type(name, "Bản nháp");
  await userEvent.click(screen.getByRole("button", { name: "Lưu thay đổi" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Không lưu được hồ sơ.",
  );
  expect(name).toHaveValue("Bản nháp");
  expect(screen.getByRole("button", { name: "Lưu thay đổi" })).toBeEnabled();
});

test("switching settings tabs preserves unfinished profile edits", async () => {
  show();
  const name = await editName();
  await userEvent.clear(name);
  await userEvent.type(name, "Bản nháp");
  await selectTab("Bảo mật");
  expect(await screen.findByText("Đã thiết lập")).toBeVisible();
  expect(name).not.toBeVisible();
  await selectTab("Hồ sơ");
  expect(name).toBeVisible();
  expect(name).toHaveValue("Bản nháp");
});

test("arrow and boundary keys select and focus the correct settings tab", async () => {
  show();
  const profile = await screen.findByRole("tab", { name: "Hồ sơ" });
  profile.focus();
  await userEvent.keyboard("{ArrowRight}");
  expect(screen.getByRole("tab", { name: "Bảo mật" })).toHaveFocus();
  expect(screen.getByRole("tab", { name: "Bảo mật" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await userEvent.keyboard("{End}");
  expect(screen.getByRole("tab", { name: "Giao diện" })).toHaveFocus();
  await userEvent.keyboard("{Home}");
  expect(profile).toHaveFocus();
  expect(profile).toHaveAttribute("aria-selected", "true");
});

test("Google-only security presents its real method without an unrelated password form", async () => {
  vi.mocked(authApi.account).mockResolvedValue({
    has_password: false,
    google_linked: true,
    password_reset_enabled: false,
  });
  show();
  await selectTab("Bảo mật");
  expect(
    await screen.findByText("Bạn đang đăng nhập bằng Google."),
  ).toBeVisible();
  expect(screen.getByText("Đã liên kết")).toBeVisible();
  expect(
    screen.getByRole("link", { name: "Quản lý tài khoản Google" }),
  ).toHaveAttribute("href", "https://myaccount.google.com/security");
  expect(screen.queryByLabelText("Mật khẩu hiện tại")).not.toBeInTheDocument();
  expect(screen.queryByText("Chưa thiết lập")).not.toBeInTheDocument();
});

test("password change from the security section clears the application session", async () => {
  show();
  await selectTab("Bảo mật");
  await userEvent.click(
    await screen.findByRole("button", { name: "Đổi mật khẩu" }),
  );
  await userEvent.type(
    screen.getByLabelText("Mật khẩu hiện tại"),
    "old-password",
  );
  await userEvent.type(
    screen.getByLabelText("Mật khẩu mới"),
    "new-password-123",
  );
  await userEvent.type(
    screen.getByLabelText("Xác nhận mật khẩu mới"),
    "new-password-123",
  );
  vi.mocked(authApi.changePassword).mockResolvedValue(undefined);
  await userEvent.click(screen.getByRole("button", { name: "Đổi mật khẩu" }));
  expect(await screen.findByText("Trang đăng nhập")).toBeVisible();
  expect(sessionStorage.getItem("smart-learning-rag.access-token")).toBeNull();
});

test("the password form reveals characters, rates strength and checks the match", async () => {
  show();
  await selectTab("Bảo mật");
  await userEvent.click(
    await screen.findByRole("button", { name: "Đổi mật khẩu" }),
  );
  const fresh = screen.getByLabelText("Mật khẩu mới");
  expect(fresh).toHaveAttribute("type", "password");
  await userEvent.type(fresh, "abc");
  expect(screen.getByText("Yếu")).toBeVisible();
  const [, toggle] = screen.getAllByRole("button", { name: "Hiện ký tự" });
  await userEvent.click(toggle);
  expect(fresh).toHaveAttribute("type", "text");
  await userEvent.type(screen.getByLabelText("Xác nhận mật khẩu mới"), "abd");
  expect(screen.getByText("Chưa khớp với mật khẩu mới.")).toBeVisible();
});

test("signing out everywhere revokes all sessions and returns to sign-in", async () => {
  show();
  await selectTab("Bảo mật");
  expect(await screen.findByText("Khá an toàn")).toBeVisible();
  vi.mocked(authApi.logoutAll).mockResolvedValue(undefined);
  await userEvent.click(
    screen.getByRole("button", { name: "Đăng xuất mọi thiết bị" }),
  );
  const dialog = await screen.findByRole("dialog", {
    name: "Đăng xuất khỏi mọi thiết bị?",
  });
  await userEvent.click(
    within(dialog).getByRole("button", { name: "Đăng xuất mọi nơi" }),
  );
  expect(await screen.findByText("Trang đăng nhập")).toBeVisible();
  expect(authApi.logoutAll).toHaveBeenCalledTimes(1);
  expect(sessionStorage.getItem("smart-learning-rag.access-token")).toBeNull();
});
