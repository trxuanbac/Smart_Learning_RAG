import { useState } from "react";
import {
  Files,
  FolderLock,
  LockKeyhole,
  LockKeyholeOpen,
  Search,
} from "lucide-react";
import { userApi } from "../api/userApi";
import { useAuth } from "../contexts/AuthContext";
import {
  useCollectionPage,
  useDebouncedValue,
} from "../hooks/useCollectionPage";
import { Link } from "react-router-dom";
import { PaginationControls } from "../components/PaginationControls";
import type { User, UserRole } from "../types/domain";
import { roleLabel } from "../utils/roles";
import { formatDate } from "../utils/format";
import { Button } from "../components/ui/Button";
import { ConfirmDialog } from "../components/ui/ConfirmDialog";
import { CountUp } from "../components/ui/CountUp";
import { NoteArt, PadlockArt } from "../components/ui/DialogArt";
import { Loading, ErrorNotice, EmptyState } from "../components/ui/Feedback";
import "./ledger-3d.css";
import "./subjects.css";
import { PaperSelect } from "../components/ui/PaperSelect";
interface Change {
  user: User;
  role?: UserRole;
  is_active?: boolean;
}
export function UsersPage() {
  const { currentUser, refreshUser } = useAuth();
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<UserRole | "">("");
  const [status, setStatus] = useState<"" | "active" | "locked">("");
  const [change, setChange] = useState<Change | null>(null);
  const q = useDebouncedValue(search.trim(), 350);
  const users = useCollectionPage(
    `admin-users:${currentUser?.id}:${q}:${roleFilter}:${status}`,
    (options) =>
      userApi.listPage({
        ...options,
        q: q || undefined,
        role: roleFilter || undefined,
        is_active: status ? String(status === "active") : undefined,
      }),
  );
  const visible = users.data?.items;
  async function confirm() {
    if (!change) return;
    if (change.role) await userApi.updateRole(change.user.id, change.role);
    else await userApi.updateStatus(change.user.id, change.is_active!);
    users.reload();
    if (change.user.id === currentUser?.id) await refreshUser();
  }
  return (
    <>
      <header className="subject-hero">
        <div className="subject-hero-text">
          <p className="eyebrow">QUẢN TRỊ TRUY CẬP</p>
          <h1>
            <span className="subject-hl">Người dùng</span>
          </h1>
          <p className="subject-hero-lead">
            Quản lý vai trò và trạng thái tài khoản. Tài khoản đăng ký công khai
            luôn là sinh viên.
          </p>
        </div>
        <dl className="subject-tally">
          <div>
            <dt>{q || roleFilter || status ? "Khớp bộ lọc" : "Tài khoản"}</dt>
            <dd>{users.data ? <CountUp value={users.data.total} /> : "–"}</dd>
          </div>
        </dl>
      </header>
      <div className="toolbar users-toolbar">
        <div className="segmented" role="group" aria-label="Lọc theo vai trò">
          {(
            [
              ["", "Tất cả"],
              ["STUDENT", "Sinh viên"],
              ["LECTURER", "Giảng viên"],
              ["ADMIN", "Quản trị viên"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value || "all"}
              type="button"
              aria-pressed={roleFilter === value}
              className={roleFilter === value ? "selected" : ""}
              onClick={() => setRoleFilter(value)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="users-search">
          <Search size={17} className="muted" aria-hidden="true" />
          <label className="sr-only" htmlFor="user-search">
            Tìm người dùng
          </label>
          <input
            id="user-search"
            className="search-input"
            placeholder="Tìm theo họ tên hoặc email…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <label className="sr-only" htmlFor="user-status">
          Trạng thái tài khoản
        </label>
        <PaperSelect
          id="user-status"
          value={status}
          onChange={(event) =>
            setStatus(event.target.value as "" | "active" | "locked")
          }
        >
          <option value="">Mọi trạng thái</option>
          <option value="active">Đang hoạt động</option>
          <option value="locked">Đã khóa</option>
        </PaperSelect>
        <span className="muted text-sm">
          {users.data?.total ?? "—"} tài khoản
        </span>
      </div>
      <section className="panel" aria-busy={users.loading}>
        {users.error && visible !== undefined && (
          <ErrorNotice message={users.error} retry={users.reload} />
        )}
        {users.loading && visible === undefined ? (
          <Loading />
        ) : users.error && visible === undefined ? (
          <ErrorNotice message={users.error} retry={users.reload} />
        ) : visible?.length ? (
          <div className="table-scroll">
            <table className="ledger-3d">
              <thead>
                <tr>
                  <th>Người dùng</th>
                  <th>Vai trò</th>
                  <th>Trạng thái</th>
                  <th>Ngày tạo</th>
                  <th>Tài liệu đã tải lên</th>
                  <th className="text-right">Tài khoản</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((user) => (
                  <tr
                    key={user.id}
                    className="ledger-row"
                    data-role={user.role}
                  >
                    <td>
                      <p className="font-medium break-words">
                        {user.full_name}
                        {user.id === currentUser?.id && (
                          <span className="muted text-xs"> · Bạn</span>
                        )}
                      </p>
                      <p className="muted text-xs mt-1 break-all">
                        {user.email}
                      </p>
                    </td>
                    <td>
                      <label className="sr-only" htmlFor={`role-${user.id}`}>
                        Vai trò của {user.full_name}
                      </label>
                      <PaperSelect
                        id={`role-${user.id}`}
                        value={user.role}
                        onChange={(event) =>
                          setChange({
                            user,
                            role: event.target.value as UserRole,
                          })
                        }
                      >
                        {Object.entries(roleLabel).map(([value, label]) => (
                          <option key={value} value={value}>
                            {label}
                          </option>
                        ))}
                      </PaperSelect>
                    </td>
                    <td>
                      <span
                        className={`badge ${user.is_active ? "status-ready" : "status-failed"}`}
                      >
                        {user.is_active ? "Đang hoạt động" : "Đã khóa"}
                      </span>
                    </td>
                    <td className="whitespace-nowrap">
                      {formatDate(user.created_at)}
                    </td>
                    <td>
                      {/* Opens the document library filtered to this
                          person's uploads: shared ones, or private ones. */}
                      <div className="user-docs">
                        <Link
                          to={`/admin/documents?tab=shared&uploader_id=${encodeURIComponent(user.id)}`}
                          aria-label={`Xem tài liệu dùng chung của ${user.full_name}`}
                        >
                          <Files size={14} aria-hidden="true" /> Dùng chung
                        </Link>
                        <Link
                          to={`/admin/documents?tab=private&uploader_id=${encodeURIComponent(user.id)}`}
                          aria-label={`Xem tài liệu riêng tư của ${user.full_name}`}
                        >
                          <FolderLock size={14} aria-hidden="true" /> Riêng tư
                        </Link>
                      </div>
                    </td>
                    <td>
                      <div className="row-actions justify-end">
                        <Button
                          variant={user.is_active ? "ghost" : "outline"}
                          onClick={() =>
                            setChange({ user, is_active: !user.is_active })
                          }
                        >
                          {user.is_active ? (
                            <LockKeyhole size={15} />
                          ) : (
                            <LockKeyholeOpen size={15} />
                          )}{" "}
                          {user.is_active ? "Khóa" : "Mở khóa"}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            art="search"
            title="Không có tài khoản phù hợp"
            description="Thử đổi từ khóa, vai trò hoặc trạng thái."
          />
        )}
        <PaginationControls
          total={users.data?.total}
          offset={users.offset}
          limit={users.limit}
          onOffsetChange={users.setOffset}
          loading={users.loading}
          noun="tài khoản"
        />
      </section>
      <ConfirmDialog
        art={
          change?.role ? (
            <NoteArt />
          ) : (
            <PadlockArt unlock={!!change?.is_active} />
          )
        }
        open={!!change}
        onOpenChange={(open) => {
          if (!open) setChange(null);
        }}
        title={
          change?.role
            ? "Thay đổi vai trò?"
            : change?.is_active
              ? "Mở khóa tài khoản?"
              : "Khóa tài khoản?"
        }
        description={
          change?.role
            ? `Chuyển “${change.user.full_name}” sang ${roleLabel[change.role]}. Quyền truy cập sẽ thay đổi từ request tiếp theo.`
            : `${change?.user.full_name ?? ""}: ${change?.is_active ? "cho phép đăng nhập trở lại." : "từ chối đăng nhập và mọi access token đang dùng."} Hệ thống bảo vệ quản trị viên cuối cùng.`
        }
        confirmLabel={
          change?.role
            ? "Đổi vai trò"
            : change?.is_active
              ? "Mở khóa"
              : "Khóa tài khoản"
        }
        onConfirm={confirm}
      />
    </>
  );
}
