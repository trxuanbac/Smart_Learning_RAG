import * as Popover from "@radix-ui/react-popover";
import {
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
import { HelpCenterDialog } from "../help/HelpCenterDialog";

/** Profile actions with modal account settings, 2-column Help Center, and logout confirmation. */
export function LogoutPopover({
  user,
  onLogout,
}: {
  user: Pick<User, "full_name" | "role">;
  onLogout: () => void | Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const profileTrigger = useRef<HTMLButtonElement>(null);
  const openingDialog = useRef(false);
  const accountLink = useRef<HTMLAnchorElement>(null);
  const location = useLocation();
  const base = roleHome[user.role];
  const initial = user.full_name.slice(0, 1).toUpperCase();

  // Navigation may happen via another link while a nonmodal popover is open.
  useEffect(() => {
    setOpen(false);
    setLogoutOpen(false);
    setHelpOpen(false);
  }, [location]);

  useEffect(() => {
    if (!open) return;
    accountLink.current?.focus();
  }, [open]);

  return (
    <>
      <Popover.Root open={open} modal={false} onOpenChange={setOpen}>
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
            aria-label="Menu tài khoản"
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
                  setOpen(false);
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
                type="button"
                className="account-menu-item"
                onClick={() => {
                  openingDialog.current = true;
                  setOpen(false);
                  setHelpOpen(true);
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
                setOpen(false);
                setLogoutOpen(true);
              }}
            >
              <LogOut size={19} aria-hidden="true" />
              <span>Đăng xuất</span>
            </button>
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
      <HelpCenterDialog
        open={helpOpen}
        onOpenChange={setHelpOpen}
        user={user}
        returnFocusRef={profileTrigger}
      />
    </>
  );
}
