import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, vi } from "vitest";
import { AuthProvider, useAuth } from "./AuthContext";
import { ProtectedRoute, RoleGuard } from "../routes/guards";
import { authApi } from "../api/authApi";
import type { AccessToken, User } from "../types/domain";
import { tokenStore } from "../utils/tokenStore";
vi.mock("../api/authApi", () => ({
  authApi: {
    login: vi.fn(),
    googleLogin: vi.fn(),
    me: vi.fn(),
    logout: vi.fn(),
    logoutAll: vi.fn(),
  },
}));
beforeEach(() => vi.resetAllMocks());
const student = {
  id: "student",
  full_name: "Nguyễn A",
  email: "a@example.com",
  role: "STUDENT" as const,
  is_active: true,
  created_at: "",
  updated_at: "",
};
function Probe() {
  const auth = useAuth();
  return (
    <>
      <p>{auth.currentUser?.full_name ?? "Khách"}</p>
      <button onClick={() => void auth.login("a@example.com", "password")}>
        Đăng nhập
      </button>
      <button onClick={() => void auth.logout().catch(() => {})}>
        Đăng xuất
      </button>
      <button onClick={() => void auth.refreshUser()}>Làm mới hồ sơ</button>
    </>
  );
}

test("login loads the real API profile and logout clears the session", async () => {
  vi.mocked(authApi.login).mockResolvedValue({
    access_token: "test-token",
    token_type: "bearer",
  });
  vi.mocked(authApi.me).mockResolvedValue(student);
  render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  );
  await userEvent.click(screen.getByText("Đăng nhập"));
  expect(await screen.findByText("Nguyễn A")).toBeInTheDocument();
  expect(sessionStorage.getItem("smart-learning-rag.access-token")).toBe(
    "test-token",
  );
  sessionStorage.setItem(
    "smart-learning-rag.chat-draft.fixture",
    JSON.stringify({ text: "Bản nháp riêng", updatedAt: Date.now() }),
  );
  await userEvent.click(screen.getByText("Đăng xuất"));
  expect(authApi.logout).toHaveBeenCalledOnce();
  expect(screen.getByText("Khách")).toBeInTheDocument();
  expect(sessionStorage.length).toBe(0);
});

test("protected routes redirect an unauthenticated visitor", async () => {
  render(
    <MemoryRouter initialEntries={["/private"]}>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<p>Login page</p>} />
          <Route element={<ProtectedRoute />}>
            <Route path="/private" element={<p>Private content</p>} />
          </Route>
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
  expect(await screen.findByText("Login page")).toBeInTheDocument();
  expect(screen.queryByText("Private content")).not.toBeInTheDocument();
});

test("role guard redirects a student away from admin pages", async () => {
  sessionStorage.setItem("smart-learning-rag.access-token", "test-token");
  vi.mocked(authApi.me).mockResolvedValue(student);
  render(
    <MemoryRouter initialEntries={["/admin"]}>
      <AuthProvider>
        <Routes>
          <Route path="/student" element={<p>Student home</p>} />
          <Route element={<ProtectedRoute />}>
            <Route element={<RoleGuard roles={["ADMIN"]} />}>
              <Route path="/admin" element={<p>Admin secret</p>} />
            </Route>
          </Route>
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
  expect(await screen.findByText("Student home")).toBeInTheDocument();
  expect(screen.queryByText("Admin secret")).not.toBeInTheDocument();
});

test("an expired session clears the current user", async () => {
  sessionStorage.setItem("smart-learning-rag.access-token", "test-token");
  vi.mocked(authApi.me).mockResolvedValue(student);
  render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  );
  await screen.findByText("Nguyễn A");
  sessionStorage.setItem(
    "smart-learning-rag.chat-draft.fixture",
    JSON.stringify({ text: "Bản nháp riêng", updatedAt: Date.now() }),
  );
  act(() => {
    window.dispatchEvent(new Event("auth:expired"));
  });
  await waitFor(() => expect(screen.getByText("Khách")).toBeInTheDocument());
  expect(
    sessionStorage.getItem("smart-learning-rag.chat-draft.fixture"),
  ).toBeNull();
});

test("a late profile refresh cannot replace an account that signed in later", async () => {
  tokenStore.set("first-session");
  let finishRefresh!: (value: User) => void;
  const pending = new Promise<User>((resolve) => {
    finishRefresh = resolve;
  });
  const next = { ...student, id: "second-user", full_name: "Tài khoản mới" };
  vi.mocked(authApi.me)
    .mockResolvedValueOnce(student)
    .mockReturnValueOnce(pending)
    .mockResolvedValueOnce(next);
  vi.mocked(authApi.login).mockResolvedValue({
    access_token: "second-session",
    token_type: "bearer",
  });
  render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  );
  await screen.findByText("Nguyễn A");
  await userEvent.click(screen.getByText("Làm mới hồ sơ"));
  await userEvent.click(screen.getByText("Đăng xuất"));
  await userEvent.click(screen.getByText("Đăng nhập"));
  await screen.findByText("Tài khoản mới");
  await act(async () => {
    finishRefresh({ ...student, full_name: "Phản hồi cũ" });
    await pending;
  });
  expect(screen.getByText("Tài khoản mới")).toBeInTheDocument();
  expect(tokenStore.get()).toBe("second-session");
});

test("a late startup profile cannot restore the session that expired", async () => {
  tokenStore.set("first-session");
  let finishStartup!: (value: User) => void;
  const pending = new Promise<User>((resolve) => {
    finishStartup = resolve;
  });
  const next = { ...student, id: "second-user", full_name: "Tài khoản mới" };
  vi.mocked(authApi.me)
    .mockReturnValueOnce(pending)
    .mockResolvedValueOnce(next);
  vi.mocked(authApi.login).mockResolvedValue({
    access_token: "second-session",
    token_type: "bearer",
  });
  render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  );
  act(() => {
    window.dispatchEvent(new Event("auth:expired"));
  });
  await userEvent.click(screen.getByText("Đăng nhập"));
  await screen.findByText("Tài khoản mới");
  await act(async () => {
    finishStartup(student);
    await pending;
  });
  expect(screen.getByText("Tài khoản mới")).toBeInTheDocument();
  expect(tokenStore.get()).toBe("second-session");
});

test("an old startup failure cannot clear a newer authenticated session", async () => {
  tokenStore.set("first-session");
  let failStartup!: (reason: Error) => void;
  const pending = new Promise<User>((_resolve, reject) => {
    failStartup = reject;
  });
  const next = { ...student, id: "second-user", full_name: "Tài khoản mới" };
  vi.mocked(authApi.me)
    .mockReturnValueOnce(pending)
    .mockResolvedValueOnce(next);
  vi.mocked(authApi.login).mockResolvedValue({
    access_token: "second-session",
    token_type: "bearer",
  });
  render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  );
  act(() => {
    window.dispatchEvent(new Event("auth:expired"));
  });
  await userEvent.click(screen.getByText("Đăng nhập"));
  await screen.findByText("Tài khoản mới");
  await act(async () => {
    failStartup(new Error("Old session expired"));
    await pending.catch(() => {});
  });
  expect(tokenStore.get()).toBe("second-session");
  expect(screen.getByText("Tài khoản mới")).toBeInTheDocument();
});

test("logout transport failure keeps the session available for a deliberate retry", async () => {
  tokenStore.set("active-session");
  vi.mocked(authApi.me).mockResolvedValue(student);
  vi.mocked(authApi.logout).mockRejectedValue(new Error("Network unavailable"));
  render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  );
  await screen.findByText(student.full_name);
  await userEvent.click(screen.getByText("Đăng xuất"));
  expect(authApi.logout).toHaveBeenCalledOnce();
  expect(tokenStore.get()).toBe("active-session");
  expect(screen.getByText(student.full_name)).toBeInTheDocument();
});

test("late logout response cannot erase a newer authenticated identity", async () => {
  tokenStore.set("old-session");
  let finishLogout!: () => void;
  const pending = new Promise<void>((resolve) => {
    finishLogout = resolve;
  });
  vi.mocked(authApi.logout).mockReturnValue(pending);
  vi.mocked(authApi.me)
    .mockResolvedValueOnce(student)
    .mockResolvedValueOnce({
      ...student,
      id: "new-user",
      full_name: "Phiên mới",
    });
  vi.mocked(authApi.login).mockResolvedValue({
    access_token: "new-session",
    token_type: "bearer",
  });
  render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  );
  await screen.findByText(student.full_name);
  await userEvent.click(screen.getByText("Đăng xuất"));
  act(() => window.dispatchEvent(new Event("auth:expired")));
  await userEvent.click(screen.getByText("Đăng nhập"));
  await screen.findByText("Phiên mới");
  await act(async () => {
    finishLogout();
    await pending;
  });
  expect(tokenStore.get()).toBe("new-session");
  expect(screen.getByText("Phiên mới")).toBeInTheDocument();
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

function renderAuth() {
  let auth!: ReturnType<typeof useAuth>;
  function Capture() {
    auth = useAuth();
    return <p>{auth.currentUser?.full_name ?? "Khách"}</p>;
  }
  const view = render(
    <AuthProvider>
      <Capture />
    </AuthProvider>,
  );
  return {
    get auth() {
      return auth;
    },
    unmount: view.unmount,
  };
}

function observeLogin(promise: Promise<User>) {
  const onAuthenticated = vi.fn();
  const result = promise.then(
    (user) => {
      onAuthenticated(user);
      return { user };
    },
    (error: unknown) => ({ error }),
  );
  return { result, onAuthenticated };
}

const providers = ["password", "google"] as const;
function signIn(
  auth: ReturnType<typeof useAuth>,
  provider: (typeof providers)[number],
) {
  return provider === "password"
    ? auth.login("a@example.com", "password")
    : auth.loginGoogle("google-credential", "google-nonce", "password");
}
const issuedToken = {
  access_token: "first-session",
  token_type: "bearer",
} as const;
const secondUser = {
  ...student,
  id: "second-user",
  full_name: "Tài khoản mới",
};

test.each(providers)(
  "%s login profile cannot restore a session after logout",
  async (provider) => {
    const profile = deferred<User>();
    vi.mocked(authApi.login).mockResolvedValue(issuedToken);
    vi.mocked(authApi.googleLogin).mockResolvedValue(issuedToken);
    vi.mocked(authApi.me).mockReturnValue(profile.promise);
    const view = renderAuth();
    let attempt!: ReturnType<typeof observeLogin>;
    await act(async () => {
      attempt = observeLogin(signIn(view.auth, provider));
    });
    expect(tokenStore.get()).toBe("first-session");
    await act(async () => {
      await view.auth.logout();
    });
    await act(async () => {
      profile.resolve(student);
      await attempt.result;
    });
    expect(tokenStore.get()).toBeNull();
    expect(screen.getByText("Khách")).toBeInTheDocument();
    expect(attempt.onAuthenticated).not.toHaveBeenCalled();
    expect(await attempt.result).toEqual({
      error: expect.objectContaining({ name: "AbortError" }),
    });
  },
);

test.each(providers)(
  "%s login API result is canceled when logout happens before token issuance",
  async (provider) => {
    const response = deferred<AccessToken>();
    vi.mocked(authApi.login).mockReturnValue(response.promise);
    vi.mocked(authApi.googleLogin).mockReturnValue(response.promise);
    vi.mocked(authApi.me).mockResolvedValue(student);
    const view = renderAuth();
    let attempt!: ReturnType<typeof observeLogin>;
    act(() => {
      attempt = observeLogin(signIn(view.auth, provider));
    });
    await act(async () => {
      await view.auth.logout();
    });
    await act(async () => {
      response.resolve(issuedToken);
      await attempt.result;
    });
    expect(tokenStore.get()).toBeNull();
    expect(screen.getByText("Khách")).toBeInTheDocument();
    expect(attempt.onAuthenticated).not.toHaveBeenCalled();
    expect(await attempt.result).toEqual({
      error: expect.objectContaining({ name: "AbortError" }),
    });
  },
);

test.each(["api", "profile"] as const)(
  "password-change logout cancels a pending login %s response",
  async (phase) => {
    const response = deferred<AccessToken>();
    const profile = deferred<User>();
    vi.mocked(authApi.login).mockReturnValue(response.promise);
    vi.mocked(authApi.me).mockReturnValue(profile.promise);
    const view = renderAuth();
    let attempt!: ReturnType<typeof observeLogin>;
    act(() => {
      attempt = observeLogin(view.auth.login("a@example.com", "password"));
    });
    if (phase === "profile")
      await act(async () => {
        response.resolve(issuedToken);
      });
    act(() => {
      view.auth.logoutAfterPasswordChange();
    });
    await act(async () => {
      response.resolve(issuedToken);
      profile.resolve(student);
      await attempt.result;
    });
    expect(view.auth.sessionNotice).toBe("password-changed");
    expect(tokenStore.get()).toBeNull();
    expect(screen.getByText("Khách")).toBeInTheDocument();
    expect(attempt.onAuthenticated).not.toHaveBeenCalled();
    expect(await attempt.result).toEqual({
      error: expect.objectContaining({ name: "AbortError" }),
    });
  },
);

test.each(["api", "profile"] as const)(
  "unmount cancels a pending login %s response and caller navigation",
  async (phase) => {
    const response = deferred<AccessToken>();
    const profile = deferred<User>();
    vi.mocked(authApi.login).mockReturnValue(response.promise);
    vi.mocked(authApi.me).mockReturnValue(profile.promise);
    const view = renderAuth();
    let attempt!: ReturnType<typeof observeLogin>;
    act(() => {
      attempt = observeLogin(view.auth.login("a@example.com", "password"));
    });
    if (phase === "profile")
      await act(async () => {
        response.resolve(issuedToken);
      });
    view.unmount();
    const tokenAtUnmount = tokenStore.get();
    response.resolve(issuedToken);
    profile.resolve(student);
    await attempt.result;
    expect(tokenStore.get()).toBe(tokenAtUnmount);
    expect(attempt.onAuthenticated).not.toHaveBeenCalled();
    expect(await attempt.result).toEqual({
      error: expect.objectContaining({ name: "AbortError" }),
    });
  },
);

test.each(providers)(
  "a late %s login API result cannot replace a newer sign-in",
  async (oldProvider) => {
    const oldResponse = deferred<AccessToken>();
    const oldApi =
      oldProvider === "password" ? authApi.login : authApi.googleLogin;
    const newApi =
      oldProvider === "password" ? authApi.googleLogin : authApi.login;
    vi.mocked(oldApi).mockReturnValue(oldResponse.promise);
    vi.mocked(newApi).mockResolvedValue({
      access_token: "second-session",
      token_type: "bearer",
    });
    vi.mocked(authApi.me).mockResolvedValue(secondUser);
    const view = renderAuth();
    let oldAttempt!: ReturnType<typeof observeLogin>;
    act(() => {
      oldAttempt = observeLogin(signIn(view.auth, oldProvider));
    });
    await act(async () => {
      await signIn(
        view.auth,
        oldProvider === "password" ? "google" : "password",
      );
    });
    await act(async () => {
      oldResponse.resolve(issuedToken);
      await oldAttempt.result;
    });
    expect(tokenStore.get()).toBe("second-session");
    expect(screen.getByText("Tài khoản mới")).toBeInTheDocument();
    expect(oldAttempt.onAuthenticated).not.toHaveBeenCalled();
    expect(await oldAttempt.result).toEqual({
      error: expect.objectContaining({ name: "AbortError" }),
    });
  },
);

test.each(["success", "failure"] as const)(
  "an old login profile %s cannot alter a newer sign-in",
  async (outcome) => {
    const profile = deferred<User>();
    vi.mocked(authApi.login)
      .mockResolvedValueOnce(issuedToken)
      .mockResolvedValueOnce({
        access_token: "second-session",
        token_type: "bearer",
      });
    vi.mocked(authApi.me)
      .mockReturnValueOnce(profile.promise)
      .mockResolvedValueOnce(secondUser);
    const view = renderAuth();
    let oldAttempt!: ReturnType<typeof observeLogin>;
    await act(async () => {
      oldAttempt = observeLogin(view.auth.login("old@example.com", "password"));
    });
    await act(async () => {
      await view.auth.login("new@example.com", "password");
    });
    await act(async () => {
      if (outcome === "success") profile.resolve(student);
      else profile.reject(new Error("Old profile unavailable"));
      await oldAttempt.result;
    });
    expect(tokenStore.get()).toBe("second-session");
    expect(screen.getByText("Tài khoản mới")).toBeInTheDocument();
    expect(oldAttempt.onAuthenticated).not.toHaveBeenCalled();
    expect(await oldAttempt.result).toEqual({
      error: expect.objectContaining({ name: "AbortError" }),
    });
  },
);

test("a late logout cannot cancel a newer login that has not issued a token", async () => {
  tokenStore.set("old-session");
  const logout = deferred<void>();
  const response = deferred<AccessToken>();
  vi.mocked(authApi.logout).mockReturnValue(logout.promise);
  vi.mocked(authApi.login).mockReturnValue(response.promise);
  vi.mocked(authApi.me)
    .mockResolvedValueOnce(student)
    .mockResolvedValueOnce(secondUser);
  const view = renderAuth();
  await screen.findByText(student.full_name);
  let pendingLogout!: Promise<void>;
  act(() => {
    pendingLogout = view.auth.logout();
  });
  // The HTTP boundary clears an expired JWT before it emits this event.
  act(() => {
    tokenStore.clear();
    window.dispatchEvent(new Event("auth:expired"));
  });
  let attempt!: ReturnType<typeof observeLogin>;
  act(() => {
    attempt = observeLogin(view.auth.login("new@example.com", "password"));
  });
  await act(async () => {
    logout.resolve();
    await pendingLogout;
  });
  await act(async () => {
    response.resolve({ access_token: "second-session", token_type: "bearer" });
    await attempt.result;
  });
  expect(tokenStore.get()).toBe("second-session");
  expect(screen.getByText("Tài khoản mới")).toBeInTheDocument();
  expect(attempt.onAuthenticated).toHaveBeenCalledWith(secondUser);
});

test("expiry of an old session preserves an explicit login awaiting credentials", async () => {
  tokenStore.set("old-session");
  const response = deferred<AccessToken>();
  vi.mocked(authApi.login).mockReturnValue(response.promise);
  vi.mocked(authApi.me)
    .mockResolvedValueOnce(student)
    .mockResolvedValueOnce(secondUser);
  const view = renderAuth();
  await screen.findByText(student.full_name);
  let attempt!: ReturnType<typeof observeLogin>;
  act(() => {
    attempt = observeLogin(view.auth.login("new@example.com", "password"));
  });
  act(() => {
    tokenStore.clear();
    window.dispatchEvent(new Event("auth:expired"));
  });
  expect(screen.getByText("Khách")).toBeInTheDocument();
  await act(async () => {
    response.resolve({ access_token: "second-session", token_type: "bearer" });
    await attempt.result;
  });
  expect(tokenStore.get()).toBe("second-session");
  expect(screen.getByText("Tài khoản mới")).toBeInTheDocument();
  expect(attempt.onAuthenticated).toHaveBeenCalledWith(secondUser);
});

test("expiry of the token being checked cancels that login and caller navigation", async () => {
  const profile = deferred<User>();
  vi.mocked(authApi.login).mockResolvedValue(issuedToken);
  vi.mocked(authApi.me).mockReturnValue(profile.promise);
  const view = renderAuth();
  let attempt!: ReturnType<typeof observeLogin>;
  await act(async () => {
    attempt = observeLogin(view.auth.login("a@example.com", "password"));
  });
  act(() => {
    tokenStore.clear();
    window.dispatchEvent(new Event("auth:expired"));
  });
  await act(async () => {
    profile.resolve(student);
    await attempt.result;
  });
  expect(tokenStore.get()).toBeNull();
  expect(screen.getByText("Khách")).toBeInTheDocument();
  expect(attempt.onAuthenticated).not.toHaveBeenCalled();
  expect(await attempt.result).toEqual({
    error: expect.objectContaining({ name: "AbortError" }),
  });
});

test.each(["startup", "refresh"] as const)(
  "a late %s profile cannot update the old identity while a new login awaits credentials",
  async (source) => {
    tokenStore.set("old-session");
    const profile = deferred<User>();
    const response = deferred<AccessToken>();
    if (source === "startup")
      vi.mocked(authApi.me).mockReturnValueOnce(profile.promise);
    else
      vi.mocked(authApi.me)
        .mockResolvedValueOnce(student)
        .mockReturnValueOnce(profile.promise);
    vi.mocked(authApi.me).mockResolvedValueOnce(secondUser);
    vi.mocked(authApi.login).mockReturnValue(response.promise);
    const view = renderAuth();
    if (source === "refresh") await screen.findByText(student.full_name);
    let refresh!: Promise<User>;
    if (source === "refresh")
      act(() => {
        refresh = view.auth.refreshUser();
      });
    let attempt!: ReturnType<typeof observeLogin>;
    act(() => {
      attempt = observeLogin(view.auth.login("new@example.com", "password"));
    });
    await act(async () => {
      profile.resolve({ ...student, full_name: "Stale profile" });
      if (refresh) await refresh;
    });
    expect(screen.queryByText("Stale profile")).not.toBeInTheDocument();
    await act(async () => {
      response.resolve({
        access_token: "second-session",
        token_type: "bearer",
      });
      await attempt.result;
    });
    expect(screen.getByText("Tài khoản mới")).toBeInTheDocument();
  },
);
