import { apiRequest } from "./http";
import type { AccessToken, User } from "../types/domain";
export interface GoogleAuthConfig {
  enabled: boolean;
  client_id: string | null;
  nonce: string | null;
}
export interface AccountCapabilities {
  has_password: boolean;
  google_linked: boolean;
  password_reset_enabled: boolean;
  email_verified?: boolean;
  email_verification_enabled?: boolean;
}
export const authApi = {
  logout: () => apiRequest<void>("/auth/logout", { method: "POST" }),
  logoutAll: () => apiRequest<void>("/auth/logout-all", { method: "POST" }),
  requestVerification: (email: string) =>
    apiRequest<{ message: string }>("/auth/verification/request", {
      method: "POST",
      body: { email },
    }),
  verifyEmail: (token: string) =>
    apiRequest<void>("/auth/verification/confirm", {
      method: "POST",
      body: { token },
    }),
  account: (signal?: AbortSignal) =>
    apiRequest<AccountCapabilities>("/auth/account", {
      signal,
      cache: "no-store",
    }),
  updateProfile: (full_name: string) =>
    apiRequest<User>("/auth/me", { method: "PATCH", body: { full_name } }),
  uploadAvatar: (image: Blob) => {
    const body = new FormData();
    body.append("file", image, "avatar");
    return apiRequest<User>("/auth/me/avatar", { method: "PUT", body });
  },
  removeAvatar: () => apiRequest<User>("/auth/me/avatar", { method: "DELETE" }),
  avatar: (signal?: AbortSignal) =>
    apiRequest<Blob>("/auth/me/avatar", {
      responseType: "blob",
      cache: "no-store",
      signal,
    }),
  changePassword: (current_password: string, new_password: string) =>
    apiRequest<void>("/auth/change-password", {
      method: "POST",
      body: { current_password, new_password },
    }),
  recoveryConfig: (signal?: AbortSignal) =>
    apiRequest<{ enabled: boolean }>("/auth/recovery/config", {
      signal,
      cache: "no-store",
    }),
  forgotPassword: (email: string) =>
    apiRequest<{ message: string }>("/auth/forgot-password", {
      method: "POST",
      body: { email },
    }),
  resetPassword: (token: string, new_password: string) =>
    apiRequest<void>("/auth/reset-password", {
      method: "POST",
      body: { token, new_password },
    }),
  googleConfig: (signal?: AbortSignal) =>
    apiRequest<GoogleAuthConfig>("/auth/google/config", {
      credentials: "include",
      signal,
    }),
  googleLogin: (credential: string, nonce: string, password?: string) =>
    apiRequest<AccessToken>("/auth/google/login", {
      method: "POST",
      credentials: "include",
      body: {
        credential,
        nonce,
        ...(password === undefined ? {} : { password }),
      },
    }),
  login: (email: string, password: string) =>
    apiRequest<AccessToken>("/auth/login", {
      method: "POST",
      body: { email, password },
    }),
  me: () => apiRequest<User>("/auth/me"),
  register: (full_name: string, email: string, password: string) =>
    apiRequest<User>("/auth/register", {
      method: "POST",
      body: { full_name, email, password },
    }),
};
