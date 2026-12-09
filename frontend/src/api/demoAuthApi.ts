import { apiRequest } from "./http";
import type { AccessToken, UserRole } from "../types/domain";

export interface DemoAccountInfo {
  role: UserRole;
  email: string;
  full_name: string;
}

export interface DemoAuthConfig {
  enabled: boolean;
  accounts: DemoAccountInfo[];
}

export const demoAuthApi = {
  async getConfig(signal?: AbortSignal): Promise<DemoAuthConfig> {
    try {
      const data = await apiRequest<DemoAuthConfig>("/auth/demo/config", {
        signal,
      });
      if (
        data &&
        typeof data === "object" &&
        data.enabled === true &&
        Array.isArray(data.accounts)
      ) {
        return data;
      }
    } catch {
      /* Demo switcher stays silently hidden outside local dev or in unit mocks. */
    }
    return { enabled: false, accounts: [] };
  },
  login(role: UserRole): Promise<AccessToken> {
    return apiRequest<AccessToken>("/auth/demo/login", {
      method: "POST",
      body: { role },
    });
  },
};
