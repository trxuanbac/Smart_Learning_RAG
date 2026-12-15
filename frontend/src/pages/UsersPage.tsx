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
import { useNavigate } from "react-router-dom";
import { PaginationControls } from "../components/PaginationControls";
import type { User, UserRole } from "../types/domain";
import { roleLabel } from "../utils/roles";
import { formatDate } from "../utils/format";
import { PageHeader } from "../components/PageHeader";
import { Button } from "../components/ui/Button";
import { ConfirmDialog } from "../components/ui/ConfirmDialog";
import { Loading, ErrorNotice, EmptyState } from "../components/ui/Feedback";
interface Change {
  user: User;
  role?: UserRole;
  is_active?: boolean;
}
export function UsersPage() {
  const { currentUser, refreshUser } = useAuth();
  const [search, setSearch] = useState("");
  const [change, setChange] = useState<Change | null>(null);
  const q = useDebouncedValue(search.trim(), 350);
  const navigate = useNavigate();
  const users = useCollectionPage(
    `admin-users:${currentUser?.id}:${q}`,
    (options) => userApi.listPage({ ...options, q: q || undefined }),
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
      <PageHeader
        eyebrow="QUẢN TRỊ TRUY CẬP"
        title="Người dùng"
        description="Quản lý vai trò và trạng thái tài khoản. Tài khoản đăng ký công khai luôn là sinh viên."
      />
      <div className="toolbar">
        <Search size={17} className="muted" />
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
            <table>
              <thead>
                <tr>
                  <th>Người dùng</th>
                  <th>Vai trò</th>
                  <th>Trạng thái</th>
                  <th>Ngày tạo</th>
                  <th className="text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((user) => (
                  <tr key={user.id}>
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
                      <select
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
                      </select>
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
                      <div className="row-actions justify-end">
                        <Button
                          variant="ghost"
                          aria-label={`Xem tài liệu dùng chung của ${user.full_name}`}
                          onClick={() =>
                            navigate(
                              `/admin/documents?tab=shared&uploader_id=${encodeURIComponent(user.id)}`,
                            )
                          }
                        >
                          <Files size={15} /> Dùng chung
                        </Button>
                        <Button
                          variant="ghost"
                          aria-label={`Xem tài liệu riêng tư của ${user.full_name}`}
                          onClick={() =>
                            navigate(
                              `/admin/documents?tab=private&uploader_id=${encodeURIComponent(user.id)}`,
                            )
                          }
                        >
                          <FolderLock size={15} /> Riêng tư
                        </Button>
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
            description="Thử thay đổi từ khóa tìm kiếm."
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
        onConfirm={confirm}
      />
    </>
  );
}
