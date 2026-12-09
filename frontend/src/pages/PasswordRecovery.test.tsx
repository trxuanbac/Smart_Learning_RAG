import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, vi } from "vitest";
import { authApi } from "../api/authApi";
import { ForgotPasswordPage } from "./ForgotPasswordPage";
import { ResetPasswordPage } from "./ResetPasswordPage";

vi.mock("../api/authApi", () => ({
  authApi: {
    recoveryConfig: vi.fn(),
    forgotPassword: vi.fn(),
    resetPassword: vi.fn(),
  },
}));
beforeEach(() => {
  vi.mocked(authApi.recoveryConfig).mockResolvedValue({ enabled: true });
  window.history.replaceState(null, "", "/forgot-password");
});
test("unconfigured recovery is explicit and cannot submit an email", async () => {
  vi.mocked(authApi.recoveryConfig).mockResolvedValue({ enabled: false });
  render(
    <MemoryRouter>
      <ForgotPasswordPage />
    </MemoryRouter>,
  );
  expect(
    await screen.findByText("Khôi phục qua email chưa được bật."),
  ).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Gửi hướng dẫn" })).toBeDisabled();
  expect(authApi.forgotPassword).not.toHaveBeenCalled();
});
test("recovery gives a uniform delivery message and keeps email out of the URL", async () => {
  vi.mocked(authApi.forgotPassword).mockResolvedValue({ message: "uniform" });
  render(
    <MemoryRouter>
      <ForgotPasswordPage />
    </MemoryRouter>,
  );
  const email = await screen.findByLabelText("Email");
  await userEvent.type(email, "unknown@example.com");
  await userEvent.click(screen.getByRole("button", { name: "Gửi hướng dẫn" }));
  expect(await screen.findByRole("status")).toHaveTextContent(
    "Nếu email có tài khoản hỗ trợ khôi phục",
  );
  expect(authApi.forgotPassword).toHaveBeenCalledWith("unknown@example.com");
  expect(window.location.href).not.toContain("unknown");
});
test("reset reads a fragment once and removes it before submission", async () => {
  window.history.replaceState(
    null,
    "",
    "/reset-password#token=test-reset-secret-token-for-account",
  );
  vi.mocked(authApi.resetPassword).mockResolvedValue(undefined);
  render(
    <MemoryRouter>
      <ResetPasswordPage />
    </MemoryRouter>,
  );
  expect(window.location.hash).toBe("");
  await userEvent.type(
    screen.getByLabelText("Mật khẩu mới"),
    "new-password-123",
  );
  await userEvent.type(
    screen.getByLabelText("Xác nhận mật khẩu mới"),
    "new-password-123",
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Đặt lại mật khẩu" }),
  );
  expect(await screen.findByRole("status")).toHaveTextContent(
    "Đã đặt lại mật khẩu.",
  );
  expect(authApi.resetPassword).toHaveBeenCalledWith(
    "test-reset-secret-token-for-account",
    "new-password-123",
  );
  expect(JSON.stringify(sessionStorage)).not.toContain("reset-secret");
  expect(screen.queryByLabelText("Mật khẩu mới")).not.toBeInTheDocument();
});
test("missing reset token explains how to obtain another link", () => {
  render(
    <MemoryRouter>
      <ResetPasswordPage />
    </MemoryRouter>,
  );
  expect(screen.getByRole("alert")).toHaveTextContent(
    "Liên kết đặt lại mật khẩu chưa hợp lệ.",
  );
  expect(
    screen.getByRole("link", { name: "Yêu cầu liên kết mới" }),
  ).toHaveAttribute("href", "/forgot-password");
  expect(
    screen.queryByRole("button", { name: "Đặt lại mật khẩu" }),
  ).not.toBeInTheDocument();
});

test("successful reset clears an older client session", async () => {
  sessionStorage.setItem("smart-learning-rag.access-token", "old-app-token");
  window.history.replaceState(
    null,
    "",
    "/reset-password#token=test-reset-secret-token-for-account",
  );
  vi.mocked(authApi.resetPassword).mockResolvedValue(undefined);
  render(
    <MemoryRouter>
      <ResetPasswordPage />
    </MemoryRouter>,
  );
  await userEvent.type(
    screen.getByLabelText("Mật khẩu mới"),
    "new-password-123",
  );
  await userEvent.type(
    screen.getByLabelText("Xác nhận mật khẩu mới"),
    "new-password-123",
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Đặt lại mật khẩu" }),
  );
  await screen.findByRole("status");
  expect(sessionStorage.getItem("smart-learning-rag.access-token")).toBeNull();
});

test("expired reset keeps a route to request another link", async () => {
  window.history.replaceState(
    null,
    "",
    "/reset-password#token=test-reset-secret-token-for-account",
  );
  vi.mocked(authApi.resetPassword).mockRejectedValue(
    new Error(
      "Liên kết đặt lại mật khẩu đã hết hạn hoặc đã được sử dụng. Hãy yêu cầu liên kết mới.",
    ),
  );
  render(
    <MemoryRouter>
      <ResetPasswordPage />
    </MemoryRouter>,
  );
  await userEvent.type(
    screen.getByLabelText("Mật khẩu mới"),
    "new-password-123",
  );
  await userEvent.type(
    screen.getByLabelText("Xác nhận mật khẩu mới"),
    "new-password-123",
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Đặt lại mật khẩu" }),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "đã hết hạn hoặc đã được sử dụng",
  );
  expect(
    screen.getByRole("link", { name: "Yêu cầu liên kết mới" }),
  ).toHaveAttribute("href", "/forgot-password");
  expect(
    screen.getByRole("button", { name: "Đặt lại mật khẩu" }),
  ).toBeEnabled();
});
