import { lazy, Suspense } from "react";
import { ChevronRight, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import {
  DashboardIcon,
  HistoryIcon,
  MajorsIcon,
  OperationsIcon,
  QualityIcon,
  ResearchIcon,
  SubjectsIcon,
  UsersIcon,
} from "../components/icons/AnimatedIcons";
import {
  BookFlipIcon,
  ChatAskIcon,
  CitationIcon,
  PrivateFolderIcon,
  VerifyIcon,
} from "../components/icons/TopicIcons";
import { BrandLogo } from "../components/icons/BrandLogo";
import { useId, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { roleHome, roleLabel } from "../utils/roles";
import { LogoutPopover } from "../components/auth/LogoutPopover";
import { AnswerLanguageSwitcher } from "../components/AnswerLanguageSwitcher";
import { ThemeToggle } from "../components/ThemeToggle";
import { ShortcutsDialog } from "../components/ShortcutsDialog";
import { QuickOpen } from "../components/QuickOpen";
import { Toaster } from "../components/ui/Toaster";
import { Button } from "../components/ui/Button";
import { AnswerLanguageProvider } from "../contexts/AnswerLanguageContext";
const COMPACT_SIDEBAR_QUERY = "(max-width: 1024px)";

const AssignmentBell = lazy(() =>
  import("../components/AssignmentBell")
    .then((m) => ({ default: m.AssignmentBell }))
    .catch(() => ({ default: () => <Link to="/student/study">Ôn tập</Link> })),
);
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
          { path: "", label: "Tổng quan", icon: DashboardIcon },
          { path: "/users", label: "Người dùng", icon: UsersIcon },
          { path: "/audit", label: "Nhật ký thao tác", icon: HistoryIcon },
          { path: "/research", label: "Nghiên cứu RAG", icon: ResearchIcon },
          { path: "/quality", label: "Chất lượng AI", icon: QualityIcon },
          { path: "/operations", label: "Vận hành", icon: OperationsIcon },
          { path: "/majors", label: "Ngành học", icon: MajorsIcon },
          { path: "/subjects", label: "Môn học", icon: SubjectsIcon },
          { path: "/documents", label: "Tài liệu", icon: BookFlipIcon },
        ]
      : [
          { path: "", label: "Tổng quan", icon: DashboardIcon },
          ...(currentUser.role === "STUDENT"
            ? [{ path: "/majors", label: "Ngành học", icon: MajorsIcon }]
            : [
                { path: "/classes", label: "Lớp của tôi", icon: UsersIcon },
                {
                  path: "/question-bank",
                  label: "Ngân hàng câu hỏi",
                  icon: SubjectsIcon,
                },
                { path: "/study-sets", label: "Bộ ôn tập", icon: CitationIcon },
                {
                  path: "/study-sets/new",
                  label: "Soạn bộ ôn tập",
                  icon: VerifyIcon,
                },
              ]),
          { path: "/subjects", label: "Môn học", icon: SubjectsIcon },
          { path: "/documents", label: "Tài liệu", icon: BookFlipIcon },
          ...(currentUser.role === "STUDENT"
            ? [
                {
                  path: "/personal-documents",
                  label: "Tài liệu cá nhân",
                  icon: PrivateFolderIcon,
                },
              ]
            : []),
          {
            path: "/ask",
            label: "Hỏi đáp tài liệu",
            icon: ChatAskIcon,
          },
          {
            path: "/conversations",
            label: "Lịch sử hội thoại",
            icon: HistoryIcon,
          },
          ...(currentUser.role === "STUDENT"
            ? [{ path: "/study", label: "Ôn tập", icon: VerifyIcon }]
            : []),
          { path: "/notebook", label: "Sổ tay trích dẫn", icon: CitationIcon },
        ];
  const researchPaths = new Set(["/research", "/quality", "/operations"]);
  const questionPaths = new Set(["/ask", "/conversations", "/notebook"]);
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
            label: currentUser.role === "STUDENT" ? "Học tập" : "Giảng dạy",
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
        : pathname === `${base}/study-sets/new`
          ? "Soạn bộ ôn tập"
          : pathname.endsWith("/results") &&
              pathname.startsWith(`${base}/study-sets/`)
            ? "Kết quả bộ ôn tập"
            : pathname.startsWith(`${base}/study-sets/`)
              ? "Sửa bộ ôn tập"
              : (currentItem?.label ?? "Tổng quan");
  const workspaceLabel =
    currentUser.role === "ADMIN"
      ? "Không gian quản lý"
      : currentUser.role === "LECTURER"
        ? "Không gian giảng dạy"
        : "Không gian học tập";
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
              <span className="brand-mark brand-mark-logo" aria-hidden="true">
                <BrandLogo size={34} />
              </span>
              <span className="workspace-brand-copy" hidden={!sidebarExpanded}>
                <span className="workspace-brand-name">Smart Learning RAG</span>
                <span className="brand-subtitle">{workspaceLabel}</span>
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
                    end={item.path === "" || item.path === "/study-sets"}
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
              {currentUser.role === "STUDENT" && (
                <Suspense fallback={null}>
                  <AssignmentBell
                    key={currentUser.id}
                    account={currentUser.id}
                  />
                </Suspense>
              )}
              <QuickOpen
                base={base}
                pages={[
                  ...items.map((item) => ({
                    label: item.label,
                    to: `${base}${item.path}`,
                  })),
                  { label: "Cài đặt tài khoản", to: `${base}/account` },
                ]}
              />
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
