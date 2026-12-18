import { useState } from "react";
import { adminInsightsApi } from "../api/learningApi";
import { useAsync } from "../hooks/useAsync";
import { useDebouncedValue } from "../hooks/useCollectionPage";
import { PageHeader } from "../components/PageHeader";
import { PaginationControls } from "../components/PaginationControls";
import {
  EmptyState,
  ErrorNotice,
  SkeletonRows,
} from "../components/ui/Feedback";
import { SemanticSearchIcon } from "../components/icons/TopicIcons";
import "../components/learning/learning.css";

const PAGE_SIZE = 25;

/** Stored action keys and how the log names them. Keep in step with
 * AUDIT_ACTIONS in backend/app/services/audit_log.py. */
const auditActionLabel: Record<string, string> = {
  "document.upload": "Tải tài liệu lên",
  "document.retry": "Xử lý lại tài liệu",
  "document.delete": "Xóa tài liệu",
  "user.role": "Đổi vai trò",
  "user.status": "Khóa / mở tài khoản",
  "major.create": "Tạo ngành",
  "major.update": "Sửa ngành",
  "major.delete": "Xóa ngành",
  "subject.create": "Tạo môn",
  "subject.update": "Sửa môn",
  "subject.delete": "Xóa môn",
  "subject.policy": "Quyền truy cập môn",
  "subject.pinned": "Câu hỏi ghim",
  "study_set.create": "Tạo bộ ôn tập",
  "study_set.update": "Sửa bộ ôn tập",
  "study_set.delete": "Xóa bộ ôn tập",
  "class_group.create": "Tạo nhóm lớp",
  "class_group.update": "Đổi tên nhóm lớp",
  "class_group.members": "Học viên nhóm lớp",
  "class_group.delete": "Xóa nhóm lớp",
};
const GROUPS: [string, string][] = [
  ["", "Mọi thao tác"],
  ["document", "Tài liệu"],
  ["user", "Tài khoản"],
  ["major", "Ngành học"],
  ["subject", "Môn học"],
  ["study_set", "Bộ ôn tập"],
  ["class_group", "Nhóm lớp"],
];
const roleLabel: Record<string, string> = {
  ADMIN: "Quản trị viên",
  LECTURER: "Giảng viên",
  STUDENT: "Học viên",
};

function when(value: string) {
  return new Date(value).toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Administrator view of who changed what, newest first. */
export function AuditPage() {
  const [action, setAction] = useState("");
  const [search, setSearch] = useState("");
  const q = useDebouncedValue(search.trim());
  const [offset, setOffset] = useState(0);
  const page = useAsync(
    () =>
      adminInsightsApi.audit({
        action: action || undefined,
        q: q || undefined,
        offset,
        limit: PAGE_SIZE,
      }),
    [action, q, offset],
  );
  return (
    <div className="audit-page">
      <PageHeader
        eyebrow="QUẢN TRỊ HỆ THỐNG"
        title="Nhật ký thao tác"
        description="Ai đã đổi quyền, chia sẻ, xử lý lại hay xóa nội dung, và lúc nào. Tài liệu riêng tư của người học không được ghi vào nhật ký."
      />
      <section className="panel collection-surface">
        <div className="collection-toolbar">
          <div className="collection-search ti-host">
            <SemanticSearchIcon size={18} />
            <label className="sr-only" htmlFor="audit-search">
              Tìm trong nhật ký
            </label>
            <input
              id="audit-search"
              type="search"
              className="search-input"
              maxLength={200}
              placeholder="Tìm theo nội dung hoặc người thực hiện…"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setOffset(0);
              }}
            />
          </div>
          <div className="collection-filters">
            <label className="sr-only" htmlFor="audit-action">
              Loại thao tác
            </label>
            <select
              id="audit-action"
              className="compact-select"
              value={action}
              onChange={(event) => {
                setAction(event.target.value);
                setOffset(0);
              }}
            >
              {GROUPS.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        </div>
        {page.error ? (
          <ErrorNotice message={page.error} retry={page.reload} />
        ) : page.loading || !page.data ? (
          <SkeletonRows rows={6} label="Đang tải nhật ký…" />
        ) : page.data.total === 0 ? (
          <EmptyState
            art="search"
            title="Chưa có thao tác nào"
            description={
              q || action
                ? "Không có thao tác khớp bộ lọc."
                : "Các thay đổi về quyền, môn học và tài liệu chia sẻ sẽ được ghi lại tại đây."
            }
          />
        ) : (
          <>
            <ol className="audit-list">
              {page.data.items.map((event) => (
                <li key={event.id}>
                  <time dateTime={event.created_at}>
                    {when(event.created_at)}
                  </time>
                  <span
                    className="audit-action"
                    data-group={event.action.split(".")[0]}
                  >
                    {auditActionLabel[event.action] ?? event.action}
                  </span>
                  <span className="audit-summary">{event.summary}</span>
                  <span className="audit-actor">
                    {event.actor_name}
                    <small>
                      {roleLabel[event.actor_role] ?? event.actor_role}
                    </small>
                  </span>
                </li>
              ))}
            </ol>
            <PaginationControls
              offset={offset}
              limit={PAGE_SIZE}
              total={page.data.total}
              onOffsetChange={setOffset}
              noun="thao tác"
            />
          </>
        )}
      </section>
    </div>
  );
}
