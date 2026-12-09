import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, vi } from "vitest";
import { authApi } from "../../api/authApi";
import { AuthProvider, useAuth } from "../../contexts/AuthContext";
import { tokenStore } from "../../utils/tokenStore";
import { AccountSecurityPanel } from "./AccountSecurityPanel";

vi.mock("../../api/authApi", () => ({
  authApi: { me: vi.fn(), account: vi.fn(), changePassword: vi.fn() },
}));

const student = {
  id: "student-security",
  full_name: "Nguyễn An",
  email: "an@example.com",
  role: "STUDENT" as const,
  is_active: true,
  created_at: "",
  updated_at: "",
};

beforeEach(() => {
  sessionStorage.setItem("smart-learning-rag.access-token", "test-session");
  vi.mocked(authApi.me).mockResolvedValue(student);
  vi.mocked(authApi.account).mockResolvedValue({
    has_password: true,
    google_linked: false,
    password_reset_enabled: false,
  });
});

function ReadyPanel({
  identity = "first",
  visible = true,
}: {
  identity?: string;
  visible?: boolean;
}) {
  const auth = useAuth();
  return auth.currentUser && visible ? (
    <AccountSecurityPanel key={identity} />
  ) : null;
}

function show(identity = "first") {
  const content = (value: string, visible = true) => (
    <MemoryRouter initialEntries={["/account"]}>
      <AuthProvider>
        <Routes>
          <Route
            path="/account"
            element={<ReadyPanel identity={value} visible={visible} />}
          />
          <Route path="/login" element={<p>Trang đăng nhập</p>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>
  );
  const result = render(content(identity));
  return {
    ...result,
    switchIdentity: (value: string) => result.rerender(content(value)),
    closePanel: () => result.rerender(content(identity, false)),
  };
}

async function openPasswordForm() {
  await userEvent.click(
    await screen.findByRole("button", { name: "Đổi mật khẩu" }),
  );
}

async function fillPasswords(confirmation = "new-password-123") {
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
    confirmation,
  );
}

test("Google-only accounts expose their real management destination without password warnings", async () => {
  vi.mocked(authApi.account).mockResolvedValue({
    has_password: false,
    google_linked: true,
    password_reset_enabled: false,
  });
  show();
  expect(
    await screen.findByText("Bạn đang đăng nhập bằng Google."),
  ).toBeInTheDocument();
  expect(screen.getByText("Đã liên kết")).toBeInTheDocument();
  const manage = screen.getByRole("link", { name: "Quản lý tài khoản Google" });
  expect(manage).toHaveAttribute(
    "href",
    "https://myaccount.google.com/security",
  );
  expect(manage).toHaveAttribute("target", "_blank");
  expect(manage).toHaveAttribute("rel", "noopener noreferrer");
  expect(screen.queryByText("Khôi phục qua email")).not.toBeInTheDocument();
  expect(screen.queryByText("Chưa thiết lập")).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Đổi mật khẩu" }),
  ).not.toBeInTheDocument();
});

test("local accounts reveal the password form only when requested and allow cancellation", async () => {
  show();
  expect(await screen.findByText("Đã thiết lập")).toBeInTheDocument();
  expect(screen.getByText("Chưa liên kết")).toBeInTheDocument();
  expect(screen.getByText("Chưa khả dụng")).toBeInTheDocument();
  expect(screen.queryByLabelText("Mật khẩu hiện tại")).not.toBeInTheDocument();
  await openPasswordForm();
  expect(screen.getByLabelText("Mật khẩu hiện tại")).toBeInTheDocument();
  await userEvent.click(
    screen.getByRole("button", { name: "Hủy đổi mật khẩu" }),
  );
  expect(screen.queryByLabelText("Mật khẩu hiện tại")).not.toBeInTheDocument();
});

test("password mismatch prevents credential submission", async () => {
  show();
  await openPasswordForm();
  await fillPasswords("different-password");
  await userEvent.click(screen.getByRole("button", { name: "Đổi mật khẩu" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Xác nhận mật khẩu chưa khớp.",
  );
  expect(authApi.changePassword).not.toHaveBeenCalled();
});

test.each(["short", "x".repeat(129)])(
  "password length constraints reject invalid values even on direct form submission (%s)",
  async (password) => {
    show();
    await openPasswordForm();
    fireEvent.change(screen.getByLabelText("Mật khẩu hiện tại"), {
      target: { value: "old-password" },
    });
    fireEvent.change(screen.getByLabelText("Mật khẩu mới"), {
      target: { value: password },
    });
    fireEvent.change(screen.getByLabelText("Xác nhận mật khẩu mới"), {
      target: { value: password },
    });
    fireEvent.submit(screen.getByRole("form", { name: "Đổi mật khẩu" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Mật khẩu mới phải có từ 10 đến 128 ký tự.",
    );
    expect(authApi.changePassword).not.toHaveBeenCalled();
  },
);

test("an in-flight password change disables cancellation and prevents duplicate submission", async () => {
  let finish!: () => void;
  vi.mocked(authApi.changePassword).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = () => resolve(undefined);
      }),
  );
  show();
  await openPasswordForm();
  await fillPasswords();
  await userEvent.click(screen.getByRole("button", { name: "Đổi mật khẩu" }));
  expect(
    screen.getByRole("button", { name: "Đang đổi mật khẩu…" }),
  ).toBeDisabled();
  expect(
    screen.getByRole("button", { name: "Hủy đổi mật khẩu" }),
  ).toBeDisabled();
  expect(screen.getByLabelText("Mật khẩu hiện tại")).toBeDisabled();
  fireEvent.submit(screen.getByRole("form", { name: "Đổi mật khẩu" }));
  expect(authApi.changePassword).toHaveBeenCalledTimes(1);
  await act(async () => finish());
  expect(await screen.findByText("Trang đăng nhập")).toBeInTheDocument();
});

test("successful password changes clear the real client session and return to login", async () => {
  vi.mocked(authApi.changePassword).mockResolvedValue(undefined);
  show();
  await openPasswordForm();
  await fillPasswords();
  await userEvent.click(screen.getByRole("button", { name: "Đổi mật khẩu" }));
  expect(await screen.findByText("Trang đăng nhập")).toBeInTheDocument();
  expect(sessionStorage.getItem("smart-learning-rag.access-token")).toBeNull();
  expect(authApi.changePassword).toHaveBeenCalledWith(
    "old-password",
    "new-password-123",
  );
});

test("a completed password change from a closed dialog cannot clear or navigate away from a newer session", async () => {
  let finish!: () => void;
  vi.mocked(authApi.changePassword).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = () => resolve(undefined);
      }),
  );
  const page = show();
  await openPasswordForm();
  await fillPasswords();
  await userEvent.click(screen.getByRole("button", { name: "Đổi mật khẩu" }));
  page.closePanel();
  tokenStore.clear();
  tokenStore.set("different-account-session");
  await act(async () => finish());
  expect(tokenStore.get()).toBe("different-account-session");
  expect(screen.queryByText("Trang đăng nhập")).not.toBeInTheDocument();
});

test("a successful password change still revokes its original session after the dialog closes", async () => {
  let finish!: () => void;
  vi.mocked(authApi.changePassword).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = () => resolve(undefined);
      }),
  );
  const page = show();
  await openPasswordForm();
  await fillPasswords();
  await userEvent.click(screen.getByRole("button", { name: "Đổi mật khẩu" }));
  page.closePanel();
  await act(async () => finish());
  expect(tokenStore.get()).toBeNull();
  expect(await screen.findByText("Trang đăng nhập")).toBeInTheDocument();
});

test("failed password changes preserve inputs and can be retried", async () => {
  vi.mocked(authApi.changePassword).mockRejectedValueOnce(
    new Error("Mật khẩu hiện tại không đúng."),
  );
  show();
  await openPasswordForm();
  await fillPasswords();
  await userEvent.click(screen.getByRole("button", { name: "Đổi mật khẩu" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Mật khẩu hiện tại không đúng.",
  );
  expect(screen.getByLabelText("Mật khẩu mới")).toHaveValue("new-password-123");
  vi.mocked(authApi.changePassword).mockResolvedValue(undefined);
  await userEvent.click(screen.getByRole("button", { name: "Đổi mật khẩu" }));
  expect(await screen.findByText("Trang đăng nhập")).toBeInTheDocument();
});

test("capability failures show a retry action without inventing sign-in methods", async () => {
  vi.mocked(authApi.account).mockRejectedValueOnce(
    new Error("Không tải được thông tin bảo mật."),
  );
  show();
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Không tải được thông tin bảo mật.",
  );
  expect(screen.queryByText("Đã thiết lập")).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Thử lại" }));
  expect(await screen.findByText("Đã thiết lập")).toBeInTheDocument();
});

test("an account without a known sign-in method is not labelled as a Google account", async () => {
  vi.mocked(authApi.account).mockResolvedValue({
    has_password: false,
    google_linked: false,
    password_reset_enabled: true,
  });
  show();
  expect(
    await screen.findByText(
      "Chưa có phương thức đăng nhập khả dụng. Liên hệ quản trị viên để được hỗ trợ.",
    ),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("link", { name: "Quản lý tài khoản Google" }),
  ).not.toBeInTheDocument();
});

test("enabled recovery links to the existing recovery flow", async () => {
  vi.mocked(authApi.account).mockResolvedValue({
    has_password: true,
    google_linked: false,
    password_reset_enabled: true,
  });
  show();
  expect(
    await screen.findByRole("link", { name: "Khôi phục mật khẩu" }),
  ).toHaveAttribute("href", "/forgot-password");
});

test("unmounting aborts capability loading so a stale result cannot replace the next account", async () => {
  let resolveFirst!: (value: {
    has_password: boolean;
    google_linked: boolean;
    password_reset_enabled: boolean;
  }) => void;
  let firstSignal: AbortSignal | undefined;
  vi.mocked(authApi.account).mockImplementationOnce((signal) => {
    firstSignal = signal;
    return new Promise((resolve) => {
      resolveFirst = resolve;
    });
  });
  const page = show();
  await screen.findByText("Đang tải thông tin bảo mật…");
  page.switchIdentity("second");
  expect(await screen.findByText("Đã thiết lập")).toBeInTheDocument();
  expect(firstSignal?.aborted).toBe(true);
  await act(async () =>
    resolveFirst({
      has_password: false,
      google_linked: true,
      password_reset_enabled: false,
    }),
  );
  await waitFor(() =>
    expect(screen.getByText("Đã thiết lập")).toBeInTheDocument(),
  );
  expect(screen.queryByText("Đã liên kết")).not.toBeInTheDocument();
});
