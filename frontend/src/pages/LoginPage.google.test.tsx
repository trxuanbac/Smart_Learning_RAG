import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, vi } from "vitest";
import { AuthProvider } from "../contexts/AuthContext";
import { authApi } from "../api/authApi";
import { ApiError } from "../api/http";
import { LoginPage } from "./LoginPage";

vi.mock("../api/authApi", () => ({
  authApi: {
    login: vi.fn(),
    register: vi.fn(),
    me: vi.fn(),
    googleConfig: vi.fn(),
    googleLogin: vi.fn(),
  },
}));

const student = {
  id: "google-user",
  email: "student@example.com",
  full_name: "Nguyễn Google",
  role: "STUDENT" as const,
  is_active: true,
  created_at: "",
  updated_at: "",
};
let receive: (value: { credential: string }) => void;

beforeEach(() => {
  vi.mocked(authApi.googleConfig).mockResolvedValue({
    enabled: true,
    client_id: "test.apps.googleusercontent.com",
    nonce: "browser-test-nonce",
  });
  vi.mocked(authApi.googleLogin).mockResolvedValue({
    access_token: "internal-app-jwt",
    token_type: "bearer",
  });
  vi.mocked(authApi.me).mockResolvedValue(student);
  window.google = {
    accounts: {
      id: {
        initialize: (options) => {
          receive = options.callback;
        },
        renderButton: (element) => {
          const button = document.createElement("button");
          button.textContent = "Tiếp tục với Google";
          button.type = "button";
          button.onclick = () => receive({ credential: "google-id-token" });
          element.appendChild(button);
        },
        disableAutoSelect: vi.fn(),
      },
    },
  };
});

function show(register = false) {
  render(
    <MemoryRouter initialEntries={[register ? "/register" : "/login"]}>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<LoginPage register />} />
          <Route path="/student" element={<p>Không gian sinh viên</p>} />
          <Route path="/lecturer" element={<p>Không gian giảng viên</p>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
}

test.each([false, true])(
  "Google callback authenticates through backend and navigates (register=%s)",
  async (register) => {
    show(register);
    await userEvent.click(
      await screen.findByRole("button", { name: "Tiếp tục với Google" }),
    );
    expect(await screen.findByText("Không gian sinh viên")).toBeInTheDocument();
    expect(authApi.googleLogin).toHaveBeenCalledWith(
      "google-id-token",
      "browser-test-nonce",
      undefined,
    );
    expect(sessionStorage.getItem("smart-learning-rag.access-token")).toBe(
      "internal-app-jwt",
    );
    expect(JSON.stringify(sessionStorage)).not.toContain("google-id-token");
  },
);

test("unconfigured Google keeps email login available", async () => {
  vi.mocked(authApi.googleConfig).mockResolvedValue({
    enabled: false,
    client_id: null,
    nonce: null,
  });
  show();
  expect(
    await screen.findByRole("button", { name: "Tiếp tục với Google" }),
  ).toBeDisabled();
  expect(
    screen.getByText("Đăng nhập Google chưa được bật."),
  ).toBeInTheDocument();
  expect(screen.getByLabelText("Email")).toBeEnabled();
  expect(screen.getByRole("button", { name: "Đăng nhập" })).toBeEnabled();
});

test("an existing email requires password confirmation before linking", async () => {
  vi.mocked(authApi.googleLogin).mockRejectedValueOnce(
    new ApiError(
      409,
      "Email này đã có tài khoản. Xác nhận mật khẩu để liên kết Google.",
      "GOOGLE_LINK_REQUIRED",
    ),
  );
  show();
  await userEvent.click(
    await screen.findByRole("button", { name: "Tiếp tục với Google" }),
  );
  expect(
    await screen.findByRole("dialog", { name: "Liên kết tài khoản Google" }),
  ).toBeInTheDocument();
  expect(sessionStorage.length).toBe(0);
  await userEvent.type(
    screen.getByLabelText("Mật khẩu tài khoản hiện có"),
    "existing-password",
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Xác nhận liên kết" }),
  );
  expect(await screen.findByText("Không gian sinh viên")).toBeInTheDocument();
  expect(authApi.googleLogin).toHaveBeenLastCalledWith(
    "google-id-token",
    "browser-test-nonce",
    "existing-password",
  );
});

test("cancel linking clears dialog and does not create an application session", async () => {
  vi.mocked(authApi.googleLogin).mockRejectedValueOnce(
    new ApiError(
      409,
      "Email này đã có tài khoản. Xác nhận mật khẩu để liên kết Google.",
      "GOOGLE_LINK_REQUIRED",
    ),
  );
  show();
  await userEvent.click(
    await screen.findByRole("button", { name: "Tiếp tục với Google" }),
  );
  await screen.findByRole("dialog");
  await userEvent.click(screen.getByRole("button", { name: "Hủy" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(sessionStorage.length).toBe(0);
});

test("Google/config failure can retry without disabling the password form", async () => {
  vi.mocked(authApi.googleConfig).mockRejectedValueOnce(
    new Error("Không tải được đăng nhập Google."),
  );
  show();
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Không tải được đăng nhập Google.",
  );
  expect(screen.getByLabelText("Email")).toBeEnabled();
  await userEvent.click(screen.getByRole("button", { name: "Thử lại" }));
  expect(
    await screen.findByRole("button", { name: "Tiếp tục với Google" }),
  ).toBeEnabled();
});

test("invalid Google token does not persist a credential or session", async () => {
  vi.mocked(authApi.googleLogin).mockRejectedValue(
    new ApiError(
      401,
      "Không xác minh được tài khoản Google. Vui lòng thử lại.",
    ),
  );
  show();
  await userEvent.click(
    await screen.findByRole("button", { name: "Tiếp tục với Google" }),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Không xác minh được tài khoản Google.",
  );
  expect(sessionStorage.length).toBe(0);
});

test("failure loading the application profile clears the internal JWT", async () => {
  vi.mocked(authApi.me).mockRejectedValueOnce(
    new Error("Không tải được hồ sơ."),
  );
  show();
  await userEvent.click(
    await screen.findByRole("button", { name: "Tiếp tục với Google" }),
  );
  await waitFor(() => expect(sessionStorage.length).toBe(0));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Không tải được hồ sơ.",
  );
});

test("Google never navigates using a client-selected role", async () => {
  vi.mocked(authApi.me).mockResolvedValueOnce({ ...student, role: "LECTURER" });
  show();
  const button = await screen.findByRole("button", {
    name: "Tiếp tục với Google",
  });
  await act(async () => {
    button.click();
  });
  expect(await screen.findByText("Không gian giảng viên")).toBeInTheDocument();
});
