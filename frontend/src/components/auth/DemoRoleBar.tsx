import { BookOpenCheck, GraduationCap, ShieldCheck, Zap } from "lucide-react";
import { useEffect, useState } from "react";
import { demoAuthApi, type DemoAccountInfo } from "../../api/demoAuthApi";
import { useAuth } from "../../contexts/AuthContext";
import type { User, UserRole } from "../../types/domain";
import { ErrorNotice } from "../ui/Feedback";

const ROLE_META: Record<
  UserRole,
  { shortLabel: string; icon: typeof GraduationCap }
> = {
  STUDENT: { shortLabel: "Sinh viên", icon: GraduationCap },
  LECTURER: { shortLabel: "Giảng viên", icon: BookOpenCheck },
  ADMIN: { shortLabel: "Quản trị", icon: ShieldCheck },
};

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
    <section
      className="demo-role-bar"
      aria-label="Đăng nhập nhanh tài khoản Demo"
    >
      <div className="demo-role-bar-header">
        <span className="demo-role-bar-title">
          <Zap size={12.5} aria-hidden="true" />
          Vào nhanh Demo bảo vệ (Dev)
        </span>
        <span className="demo-role-bar-badge">1-Click</span>
      </div>
      <div className="demo-role-buttons">
        {accounts.map((account) => {
          const meta = ROLE_META[account.role];
          const Icon = meta.icon;
          const busy = activeRole === account.role;
          return (
            <button
              key={account.role}
              type="button"
              className="demo-role-pill"
              data-role={account.role}
              disabled={disabled || activeRole !== null}
              title={`${account.full_name} (${account.email})`}
              onClick={() => void quickEnter(account.role)}
            >
              <Icon size={14} aria-hidden="true" />
              <span>{busy ? "Đang vào…" : meta.shortLabel}</span>
            </button>
          );
        })}
      </div>
      {error && <ErrorNotice message={error} />}
    </section>
  );
}
