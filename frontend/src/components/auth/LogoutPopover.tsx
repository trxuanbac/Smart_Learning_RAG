import * as Popover from "@radix-ui/react-popover";
import {
  ArrowLeft,
  ChevronRight,
  ChevronsUpDown,
  LifeBuoy,
  LogOut,
  UserRound,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import type { User } from "../../types/domain";
import { roleHome, roleLabel } from "../../utils/roles";
import { ConfirmDialog } from "../ui/ConfirmDialog";
import { AccountSettingsDialog } from "../account/AccountSettingsDialog";

type AccountView = "menu" | "help";

/** Profile actions with inline help and a separate modal logout confirmation. */
export function LogoutPopover({
  user,
  onLogout,
}: {
  user: Pick<User, "full_name" | "role">;
  onLogout: () => void | Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<AccountView>("menu");
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const profileTrigger = useRef<HTMLButtonElement>(null);
  const openingDialog = useRef(false);
  const accountLink = useRef<HTMLAnchorElement>(null);
  const backButton = useRef<HTMLButtonElement>(null);
  const helpAction = useRef<HTMLButtonElement>(null);
  const lastMenuAction = useRef<"help" | null>(null);
  const location = useLocation();
  const base = roleHome[user.role];
  const initial = user.full_name.slice(0, 1).toUpperCase();

  // Navigation may happen via another link while a nonmodal popover is open.
  useEffect(() => {
    setOpen(false);
    setLogoutOpen(false);
  }, [location]);
  useEffect(() => {
    if (!open) return;
    if (view === "help") backButton.current?.focus();
    else if (lastMenuAction.current === "help") helpAction.current?.focus();
    else accountLink.current?.focus();
  }, [open, view]);

  function changeOpen(value: boolean) {
    setOpen(value);
    setView("menu");
    lastMenuAction.current = null;
  }

  return (
    <>
      <Popover.Root open={open} modal={false} onOpenChange={changeOpen}>
        <Popover.Trigger asChild>
          <button
            ref={profileTrigger}
            type="button"
            className="profile profile-trigger"
            aria-label="Mở menu tài khoản"
          >
            <span className="avatar" aria-hidden="true">
              {initial}
            </span>
            <span className="profile-identity">
              <span className="profile-name" title={user.full_name}>
                {user.full_name}
              </span>
              <span className="profile-role">{roleLabel[user.role]}</span>
            </span>
            <ChevronsUpDown
              className="profile-menu-indicator"
              size={16}
              aria-hidden="true"
            />
          </button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            className="logout-popover account-menu"
            side="top"
            align="start"
            sideOffset={8}
            collisionPadding={12}
            aria-label={view === "menu" ? "Menu tài khoản" : "Trợ giúp"}
            onOpenAutoFocus={(event) => {
              event.preventDefault();
              accountLink.current?.focus();
            }}
            onCloseAutoFocus={(event) => {
              if (openingDialog.current) {
                event.preventDefault();
                openingDialog.current = false;
              }
            }}
          >
            {view === "menu" ? (
              <>
                <div className="logout-popover-profile">
                  <span className="logout-popover-avatar" aria-hidden="true">
                    {initial}
                  </span>
                  <div className="min-w-0">
                    <p
                      className="truncate text-sm font-semibold"
                      title={user.full_name}
                    >
                      {user.full_name}
                    </p>
                    <p className="muted text-xs mt-1">{roleLabel[user.role]}</p>
                  </div>
                </div>
                <div className="account-menu-items">
                  <Link
                    ref={accountLink}
                    to={`${base}/account`}
                    className="account-menu-item"
                    onClick={(event) => {
                      if (
                        event.metaKey ||
                        event.ctrlKey ||
                        event.shiftKey ||
                        event.altKey ||
                        event.button !== 0
                      )
                        return;
                      event.preventDefault();
                      openingDialog.current = true;
                      changeOpen(false);
                      setSettingsOpen(true);
                    }}
                  >
                    <UserRound size={19} aria-hidden="true" />
                    <span>Tài khoản</span>
                    <ChevronRight
                      size={16}
                      className="account-menu-chevron"
                      aria-hidden="true"
                    />
                  </Link>
                  <button
                    ref={helpAction}
                    type="button"
                    className="account-menu-item"
                    onClick={() => {
                      lastMenuAction.current = "help";
                      setView("help");
                    }}
                  >
                    <LifeBuoy size={19} aria-hidden="true" />
                    <span>Trợ giúp</span>
                    <ChevronRight
                      size={16}
                      className="account-menu-chevron"
                      aria-hidden="true"
                    />
                  </button>
                </div>
                <div className="account-menu-divider" />
                <button
                  type="button"
                  className="account-menu-item"
                  onClick={() => {
                    openingDialog.current = true;
                    changeOpen(false);
                    setLogoutOpen(true);
                  }}
                >
                  <LogOut size={19} aria-hidden="true" />
                  <span>Đăng xuất</span>
                </button>
              </>
            ) : (
              <>
                <button
                  ref={backButton}
                  type="button"
                  className="account-menu-back"
                  aria-label="Quay lại menu tài khoản"
                  onClick={() => setView("menu")}
                >
                  <ArrowLeft size={16} aria-hidden="true" /> Trợ giúp
                </button>
                <div className="account-menu-help">
                  <h2>Hướng dẫn sử dụng</h2>
                  <ol>
                    <li>
                      <strong>Chọn học liệu.</strong> Mở môn học hoặc thư viện
                      để xem các PDF bạn có quyền truy cập.
                    </li>
                    {user.role === "ADMIN" ? (
                      <li>
                        <strong>Quản lý tài liệu.</strong> Kiểm tra trạng thái
                        xử lý. Tài liệu sẵn sàng mới được dùng để hỏi đáp.
                      </li>
                    ) : (
                      <li>
                        <strong>Đặt câu hỏi.</strong> Chọn tài liệu hoặc môn học
                        có tài liệu sẵn sàng, rồi hỏi nội dung cụ thể.
                      </li>
                    )}
                    <li>
                      <strong>Kiểm chứng nguồn.</strong> Mở nguồn tham khảo để
                      đối chiếu câu trả lời với trang PDF gốc.
                    </li>
                  </ol>
                  <p className="muted">
                    Quản lý hồ sơ, đăng nhập và hạn mức tại mục Tài khoản.
                  </p>
                </div>
                <Link
                  className="account-menu-item"
                  to={`${base}/documents`}
                  onClick={() => changeOpen(false)}
                >
                  <span>Mở thư viện tài liệu</span>
                  <ChevronRight
                    size={16}
                    className="account-menu-chevron"
                    aria-hidden="true"
                  />
                </Link>
              </>
            )}
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      <ConfirmDialog
        open={logoutOpen}
        onOpenChange={setLogoutOpen}
        title="Đăng xuất tài khoản?"
        description="Bạn sẽ cần đăng nhập lại để tiếp tục."
        confirmLabel="Đăng xuất"
        returnFocusRef={profileTrigger}
        onConfirm={async () => {
          try {
            await onLogout();
          } catch {
            throw new Error("Không đăng xuất được. Vui lòng thử lại.");
          }
        }}
      />
      <AccountSettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        returnFocusRef={profileTrigger}
      />
    </>
  );
}
