import {
  BookOpenCheck,
  ChevronsLeft,
  GraduationCap,
  ShieldCheck,
  Zap,
} from "lucide-react";
import { useEffect, useState } from "react";
import { demoAuthApi, type DemoAccountInfo } from "../../api/demoAuthApi";
import { useAuth } from "../../contexts/AuthContext";
import type { User, UserRole } from "../../types/domain";
import "./demo-dock.css";

/**
 * Dev-only quick sign-in, pinned to the top corner of the auth pages so it
 * stays out of the real form. It renders nothing unless the backend reports
 * demo login as enabled (APP_ENV=development with DEV_SEED_PASSWORD set).
 * To drop it entirely, delete this file, demo-dock.css and its one use in
 * LoginPage.
 */
const ROLE_META: Record<
  UserRole,
  { shortLabel: string; icon: typeof GraduationCap }
> = {
  STUDENT: { shortLabel: "Sinh viên", icon: GraduationCap },
  LECTURER: { shortLabel: "Giảng viên", icon: BookOpenCheck },
  ADMIN: { shortLabel: "Quản trị", icon: ShieldCheck },
};

const STORAGE_KEY = "slr-demo-dock-collapsed";

function readCollapsed() {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function DemoRoleBar({
  disabled,
  onAuthenticated,
  onBusyChange,
}: {
  disabled?: boolean;
  onAuthenticated: (user: User) => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const { loginDemo } = useAuth();
  const [accounts, setAccounts] = useState<DemoAccountInfo[]>([]);
  const [activeRole, setActiveRole] = useState<UserRole | null>(null);
  const [error, setError] = useState("");
  const [collapsed, setCollapsed] = useState(readCollapsed);

  useEffect(() => {
    const controller = new AbortController();
    void demoAuthApi.getConfig(controller.signal).then((config) => {
      if (!controller.signal.aborted && config.enabled) {
        setAccounts(config.accounts);
      }
    });
    return () => controller.abort();
  }, []);

  if (!accounts.length || !loginDemo) return null;

  function toggle(next: boolean) {
    setCollapsed(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
    } catch {
      /* Private mode: the choice just lasts for this page. */
    }
  }

  async function quickEnter(role: UserRole) {
    if (!loginDemo || disabled || activeRole) return;
    setActiveRole(role);
    setError("");
    onBusyChange?.(true);
    try {
      const user = await loginDemo(role);
      onAuthenticated(user);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Không thể đăng nhập nhanh tài khoản demo.",
      );
    } finally {
      setActiveRole(null);
      onBusyChange?.(false);
    }
  }

  return (
    <aside
      className="demo-dock"
      data-collapsed={collapsed || undefined}
      aria-label="Đăng nhập nhanh tài khoản Demo"
    >
      {collapsed ? (
        <button
          type="button"
          className="demo-dock-tab"
          aria-expanded={false}
          aria-label="Mở thanh vào nhanh Demo"
          title="Vào nhanh Demo (chỉ bản Dev)"
          onClick={() => toggle(false)}
        >
          <span className="demo-dock-tape" aria-hidden="true" />
          <Zap size={13} aria-hidden="true" />
          DEV
        </button>
      ) : (
        <div className="demo-dock-bar">
          <span className="demo-dock-tape" aria-hidden="true" />
          <span className="demo-dock-tag" title="Chỉ hiện ở bản Dev">
            <Zap size={12} aria-hidden="true" />
            DEV
          </span>
          <span className="demo-dock-label">Vào nhanh</span>
          <div className="demo-dock-roles">
            {accounts.map((account) => {
              const meta = ROLE_META[account.role];
              const Icon = meta.icon;
              const busy = activeRole === account.role;
              return (
                <button
                  key={account.role}
                  type="button"
                  className="demo-dock-role"
                  data-role={account.role}
                  data-busy={busy || undefined}
                  disabled={disabled || activeRole !== null}
                  title={`${account.full_name} (${account.email})`}
                  onClick={() => void quickEnter(account.role)}
                >
                  <Icon size={14} aria-hidden="true" />
                  <span className="demo-dock-role-text">
                    {busy ? "Đang vào…" : meta.shortLabel}
                  </span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            className="demo-dock-collapse"
            aria-expanded={true}
            aria-label="Thu gọn thanh vào nhanh Demo"
            title="Thu gọn"
            onClick={() => toggle(true)}
          >
            <ChevronsLeft size={15} aria-hidden="true" />
          </button>
        </div>
      )}
      {error && (
        <p className="demo-dock-error" role="alert">
          {error}
        </p>
      )}
    </aside>
  );
}
