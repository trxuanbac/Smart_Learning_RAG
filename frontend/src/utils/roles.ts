import type { UserRole } from "../types/domain";
export const roleHome: Record<UserRole, string> = {
  ADMIN: "/admin",
  LECTURER: "/lecturer",
  STUDENT: "/student",
};
export const roleLabel: Record<UserRole, string> = {
  ADMIN: "Quản trị viên",
  LECTURER: "Giảng viên",
  STUDENT: "Sinh viên",
};
