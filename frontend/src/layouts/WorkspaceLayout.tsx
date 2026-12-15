import {
  BookOpen,
  LayoutDashboard,
  Library,
  Files,
  MessagesSquare,
  Users,
  GraduationCap,
  History,
  FolderLock,
  FlaskConical,
  Activity,
  BarChart3,
  ChevronRight,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { useId, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { roleHome, roleLabel } from "../utils/roles";
import { LogoutPopover } from "../components/auth/LogoutPopover";
import { AnswerLanguageSwitcher } from "../components/AnswerLanguageSwitcher";
import { ThemeToggle } from "../components/ThemeToggle";
import { ShortcutsDialog } from "../components/ShortcutsDialog";
import { Toaster } from "../components/ui/Toaster";
import { Button } from "../components/ui/Button";
import { AnswerLanguageProvider } from "../contexts/AnswerLanguageContext";
const COMPACT_SIDEBAR_QUERY = "(max-width: 1024px)";

export function WorkspaceLayout() {
  const { currentUser, logout } = useAuth();
  const { pathname } = useLocation();
  // Phones and tablets start with the icon rail so content begins at the top;
  // the toggle still expands the labelled sidebar on demand.
  const [sidebarExpanded, setSidebarExpanded] = useState(
    () =>
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function" ||
      !window.matchMedia(COMPACT_SIDEBAR_QUERY).matches,
  );
  const navigationId = useId();
  if (!currentUser) return null;
  const base = roleHome[currentUser.role];
  const items =
    currentUser.role === "ADMIN"
      ? [
          { path: "", label: "Tổng quan", icon: LayoutDashboard },
          { path: "/users", label: "Người dùng", icon: Users },
          { path: "/research", label: "Nghiên cứu RAG", icon: FlaskConical },
          { path: "/quality", label: "Chất lượng AI", icon: BarChart3 },
          { path: "/operations", label: "Vận hành", icon: Activity },
          { path: "/majors", label: "Ngành học", icon: GraduationCap },
          { path: "/subjects", label: "Môn học", icon: Library },
          { path: "/documents", label: "Tài liệu", icon: Files },
        ]
      : [
          { path: "", label: "Tổng quan", icon: LayoutDashboard },
          ...(currentUser.role === "STUDENT"
            ? [{ path: "/majors", label: "Ngành học", icon: GraduationCap }]
            : []),
          { path: "/subjects", label: "Môn học", icon: Library },
          { path: "/documents", label: "Tài liệu", icon: Files },
          ...(currentUser.role === "STUDENT"
            ? [
                {
                  path: "/personal-documents",
                  label: "Tài liệu cá nhân",
                  icon: FolderLock,
                },
              ]
            : []),
          {
            path: "/ask",
            label: "Hỏi đáp tài liệu",
            icon: MessagesSquare,
          },
          { path: "/conversations", label: "Lịch sử hội thoại", icon: History },
        ];
  const researchPaths = new Set(["/research", "/quality", "/operations"]);
  const questionPaths = new Set(["/ask", "/conversations"]);
  const groups =
    currentUser.role === "ADMIN"
      ? [
          {
            label: "Quản lý",
            items: items.filter((item) => !researchPaths.has(item.path)),
          },
          {
            label: "Nghiên cứu",
            items: items.filter((item) => researchPaths.has(item.path)),
          },
        ]
      : [
          {
            label: "Học tập",
            items: items.filter((item) => !questionPaths.has(item.path)),
          },
          {
            label: "Tra cứu",
            items: items.filter((item) => questionPaths.has(item.path)),
          },
        ];
  const currentItem = items.find(
    (item) =>
      item.path &&
      (pathname === `${base}${item.path}` ||
        pathname.startsWith(`${base}${item.path}/`)),
  );
  const currentTitle =
    pathname === `${base}/account`
      ? "Cài đặt"
      : pathname.startsWith(`${base}/conversations/`)
        ? "Hỏi đáp tài liệu"
        : (currentItem?.label ?? "Tổng quan");
  const workspaceLabel =
    currentUser.role === "ADMIN" ? "Không gian quản lý" : "Không gian học tập";
  return (
    <AnswerLanguageProvider>
      <div
        className={`workspace${sidebarExpanded ? "" : " workspace-sidebar-collapsed"}`}
      >
        <a href="#main-content" className="skip-link">
          Đến nội dung chính
        </a>
        <aside className="workspace-sidebar">
          <div className="workspace-sidebar-header">
            <Link
              to={base}
              className="brand"
              aria-label="Smart Learning RAG — Tổng quan"
            >
              <span className="brand-mark" aria-hidden="true">
                <BookOpen size={21} />
              </span>
              <span className="workspace-brand-copy" hidden={!sidebarExpanded}>
                <span className="workspace-brand-name">Smart Learning RAG</span>
                <span className="brand-subtitle">Không gian học tập</span>
              </span>
            </Link>
            <Button
              variant="ghost"
              className="workspace-sidebar-toggle"
              aria-label={
                sidebarExpanded ? "Thu gọn thanh bên" : "Mở rộng thanh bên"
              }
              title={
                sidebarExpanded ? "Thu gọn thanh bên" : "Mở rộng thanh bên"
              }
              aria-expanded={sidebarExpanded}
              aria-controls={navigationId}
              onClick={() => setSidebarExpanded((expanded) => !expanded)}
            >
              {sidebarExpanded ? (
                <PanelLeftClose size={20} aria-hidden="true" />
              ) : (
                <PanelLeftOpen size={20} aria-hidden="true" />
              )}
            </Button>
          </div>
          <nav
            id={navigationId}
            className="workspace-navigation"
            aria-label="Điều hướng chính"
          >
            {groups.map((group) => (
              <div className="workspace-nav-group" key={group.label}>
                <p className="nav-caption" hidden={!sidebarExpanded}>
                  {group.label}
                </p>
                {group.items.map((item) => (
                  <NavLink
                    key={item.path}
                    to={`${base}${item.path}`}
                    end={item.path === ""}
                    aria-label={item.label}
                    title={sidebarExpanded ? undefined : item.label}
                    className={({ isActive }) =>
                      `nav-item ${isActive ? "active" : ""}`
                    }
                  >
                    <item.icon size={18} aria-hidden="true" />
                    <span hidden={!sidebarExpanded}>{item.label}</span>
                  </NavLink>
                ))}
              </div>
            ))}
          </nav>
          <div
            className="sidebar-bottom"
            title={
              sidebarExpanded
                ? undefined
                : `${currentUser.full_name} · ${roleLabel[currentUser.role]}`
            }
          >
            <LogoutPopover user={currentUser} onLogout={logout} />
          </div>
        </aside>
        <div className="workspace-body">
          <div className="workspace-topbar">
            <nav className="workspace-breadcrumb" aria-label="Vị trí hiện tại">
              <Link to={base}>{workspaceLabel}</Link>
              <ChevronRight size={14} aria-hidden="true" />
              <span aria-current="page" title={currentTitle}>
                {currentTitle}
              </span>
            </nav>
            <div className="workspace-topbar-actions">
              <ShortcutsDialog />
              <AnswerLanguageSwitcher />
              <ThemeToggle />
              <span
                className="workspace-role-label"
                data-role={currentUser.role}
              >
                {roleLabel[currentUser.role]}
              </span>
            </div>
          </div>
          <main id="main-content" className="page-content">
            <Outlet />
          </main>
          <Toaster />
        </div>
      </div>
    </AnswerLanguageProvider>
  );
}
