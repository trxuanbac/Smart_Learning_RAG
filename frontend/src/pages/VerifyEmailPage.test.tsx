import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, vi } from "vitest";
import { authApi } from "../api/authApi";
import { VerifyEmailPage } from "./VerifyEmailPage";
vi.mock("../api/authApi", () => ({ authApi: { verifyEmail: vi.fn() } }));
beforeEach(() => {
  vi.resetAllMocks();
  window.history.replaceState({}, "", "/verify-email");
});
test("requires an explicit action, removes the secret from URL and sends it only in POST body", async () => {
  const token = "synthetic-verification-token-" + "a".repeat(32);
  window.history.replaceState({}, "", "/verify-email#token=" + token);
  vi.mocked(authApi.verifyEmail).mockResolvedValue(undefined);
  render(
    <MemoryRouter>
      <VerifyEmailPage />
    </MemoryRouter>,
  );
  expect(window.location.hash).toBe("");
  expect(authApi.verifyEmail).not.toHaveBeenCalled();
  expect(document.body.textContent).not.toContain(token);
  await userEvent.click(screen.getByRole("button", { name: "Xác minh email" }));
  expect(authApi.verifyEmail).toHaveBeenCalledWith(token);
  expect(await screen.findByText(/Email đã được xác minh/)).toBeVisible();
});
test("missing tokens never call the server", () => {
  render(
    <MemoryRouter>
      <VerifyEmailPage />
    </MemoryRouter>,
  );
  expect(screen.getByRole("alert")).toHaveTextContent(/chưa hợp lệ/);
  expect(authApi.verifyEmail).not.toHaveBeenCalled();
});
test("failed or expired links show a recoverable error without claiming success", async () => {
  window.history.replaceState({}, "", "/verify-email#token=" + "a".repeat(40));
  vi.mocked(authApi.verifyEmail).mockRejectedValue(
    new Error("Liên kết đã hết hạn."),
  );
  render(
    <MemoryRouter>
      <VerifyEmailPage />
    </MemoryRouter>,
  );
  await userEvent.click(screen.getByRole("button", { name: "Xác minh email" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Liên kết đã hết hạn.",
  );
  expect(screen.getByRole("button", { name: "Xác minh email" })).toBeEnabled();
});
