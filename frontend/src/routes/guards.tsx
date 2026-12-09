import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import type { UserRole } from "../types/domain";
import { roleHome } from "../utils/roles";
export function ProtectedRoute() {
  const auth = useAuth();
  const location = useLocation();
  if (auth.isLoading)
    return (
      <div className="loading" role="status">
        Đang kiểm tra phiên đăng nhập…
      </div>
    );
  return auth.isAuthenticated ? (
    <Outlet />
  ) : (
    <Navigate to="/login" replace state={{ from: location.pathname }} />
  );
}
export function RoleGuard({ roles }: { roles: UserRole[] }) {
  const { currentUser } = useAuth();
  if (!currentUser) return <Navigate to="/login" replace />;
  return roles.includes(currentUser.role) ? (
    <Outlet />
  ) : (
    <Navigate to={roleHome[currentUser.role]} replace />
  );
}
