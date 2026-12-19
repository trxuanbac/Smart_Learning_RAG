import { apiRequest, collection } from "./http";
import { collectionPage, type PageOptions } from "./page";
import type { User, UserRole } from "../types/domain";
export const userApi = {
  list: () => collection<User>("/users"),
  listPage: (
    options: PageOptions & { role?: UserRole; is_active?: string } = {},
  ) => collectionPage<User>("/users", { ...options }),
  get: (id: string) => apiRequest<User>(`/users/${id}`),
  updateRole: (id: string, role: UserRole) =>
    apiRequest<User>(`/users/${id}/role`, { method: "PATCH", body: { role } }),
  updateStatus: (id: string, is_active: boolean) =>
    apiRequest<User>(`/users/${id}/status`, {
      method: "PATCH",
      body: { is_active },
    }),
};
