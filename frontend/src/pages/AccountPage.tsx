import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import {
  ChartNoAxesColumnIncreasing,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { AccountProfilePanel } from "../components/account/AccountProfilePanel";
import { AccountSecurityPanel } from "../components/account/AccountSecurityPanel";
import { AccountUsagePanel } from "../components/AccountUsagePanel";
import type { User } from "../types/domain";
import { roleLabel } from "../utils/roles";
import "../styles/account.css";

const sections = [
  { id: "profile", label: "Hồ sơ", icon: UserRound },
  { id: "security", label: "Bảo mật", icon: ShieldCheck },
  { id: "usage", label: "Mức sử dụng", icon: ChartNoAxesColumnIncreasing },
] as const;
type Section = (typeof sections)[number]["id"];

/** The same focused settings surface serves the profile dialog and direct routes. */
export function AccountPage({ embedded = false }: { embedded?: boolean }) {
  const { currentUser } = useAuth();
  if (!currentUser) return null;
  return (
    <div className={`account-page${embedded ? " account-page-embedded" : ""}`}>
      {!embedded && (
        <header className="settings-page-heading">
          <h1>Cài đặt</h1>
          <p>Quản lý tài khoản và cách bạn sử dụng không gian học tập.</p>
        </header>
      )}
      <AccountSettingsContent key={currentUser.id} user={currentUser} />
    </div>
  );
}

function AccountSettingsContent({ user }: { user: User }) {
  const [active, setActive] = useState<Section>("profile");
  const [visited, setVisited] = useState<Set<Section>>(
    () => new Set(["profile"]),
  );
  const [compact, setCompact] = useState(
    () => window.matchMedia?.("(max-width: 640px)").matches ?? false,
  );
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  const id = useId();
  useEffect(() => {
    const media = window.matchMedia?.("(max-width: 640px)");
    if (!media) return;
    const update = () => setCompact(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  function select(section: Section) {
    setActive(section);
    setVisited((previous) =>
      previous.has(section) ? previous : new Set([...previous, section]),
    );
  }
  function navigateTabs(
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) {
    let next: number;
    if (["ArrowRight", "ArrowDown"].includes(event.key))
      next = (index + 1) % sections.length;
    else if (["ArrowLeft", "ArrowUp"].includes(event.key))
      next = (index + sections.length - 1) % sections.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = sections.length - 1;
    else return;
    event.preventDefault();
    select(sections[next].id);
    buttons.current[next]?.focus();
  }

  const initial = user.full_name.slice(0, 1).toUpperCase();

  return (
    <div className="settings-layout">
      <aside className="settings-sidebar">
        <p className="settings-nav-caption">Cài đặt</p>
        <div
          className="settings-navigation"
          role="tablist"
          aria-label="Nhóm cài đặt"
          aria-orientation={compact ? "horizontal" : "vertical"}
        >
          {sections.map((section, index) => (
            <button
              key={section.id}
              ref={(element) => {
                buttons.current[index] = element;
              }}
              type="button"
              role="tab"
              id={`${id}-${section.id}-tab`}
              aria-controls={`${id}-${section.id}-panel`}
              aria-selected={active === section.id}
              tabIndex={active === section.id ? 0 : -1}
              className="settings-tab"
              onClick={() => select(section.id)}
              onKeyDown={(event) => navigateTabs(event, index)}
            >
              <section.icon size={15} aria-hidden="true" />
              <span>{section.label}</span>
            </button>
          ))}
        </div>
        <div className="settings-sidebar-footer">
          <div className="settings-user-chip">
            <span className="settings-user-avatar" aria-hidden="true">
              {initial}
            </span>
            <div className="settings-user-meta">
              <p className="settings-user-name" title={user.full_name}>
                {user.full_name}
              </p>
              <p className="settings-user-role">{roleLabel[user.role]}</p>
            </div>
          </div>
        </div>
      </aside>
      <div className="settings-content">
        <div className="settings-content-inner">
          <section
            className="settings-panel"
            role="tabpanel"
            id={`${id}-profile-panel`}
            aria-labelledby={`${id}-profile-tab`}
            hidden={active !== "profile"}
          >
            <AccountProfilePanel user={user} />
          </section>
          <section
            className="settings-panel"
            role="tabpanel"
            id={`${id}-security-panel`}
            aria-labelledby={`${id}-security-tab`}
            hidden={active !== "security"}
          >
            {visited.has("security") && <AccountSecurityPanel />}
          </section>
          <section
            className="settings-panel"
            role="tabpanel"
            id={`${id}-usage-panel`}
            aria-labelledby={`${id}-usage-tab`}
            hidden={active !== "usage"}
          >
            {visited.has("usage") && <AccountUsagePanel accountId={user.id} />}
          </section>
        </div>
      </div>
    </div>
  );
}
