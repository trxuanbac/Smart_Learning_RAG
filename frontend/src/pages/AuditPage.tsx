import { useMemo, useState, type CSSProperties } from "react";
import {
  BookOpen,
  ClipboardList,
  FileText,
  GraduationCap,
  UserCog,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { AuditEvent } from "../api/learningApi";
import { adminInsightsApi } from "../api/learningApi";
import { useAsync } from "../hooks/useAsync";
import { useDebouncedValue } from "../hooks/useCollectionPage";
import { PaginationControls } from "../components/PaginationControls";
import { CountUp } from "../components/ui/CountUp";
import {
  EmptyState,
  ErrorNotice,
  SkeletonRows,
} from "../components/ui/Feedback";
import { SemanticSearchIcon } from "../components/icons/TopicIcons";
import "../components/learning/learning.css";
import "./subjects.css";
import "./admin-pages.css";
import { PaperSelect } from "../components/ui/PaperSelect";

const PAGE_SIZE = 25;

/** Stored action keys and how the log names them. Keep in step with
 * AUDIT_ACTIONS in backend/app/services/audit_log.py. */
const auditActionLabel: Record<string, string> = {
  "document.upload": "Tải tài liệu lên",
  "document.update": "Cập nhật tài liệu",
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

const GROUP_ICON: Record<string, LucideIcon> = {
  document: FileText,
  user: UserCog,
  major: GraduationCap,
  subject: BookOpen,
  study_set: ClipboardList,
  class_group: Users,
};

const clock = (value: string) =>
  new Date(value).toLocaleTimeString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
  });

const dayKey = (value: string) => {
  const date = new Date(value);
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
};

/** "Hôm nay", "Hôm qua" or the weekday, then the date. */
function dayLabel(value: string) {
  const date = new Date(value);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  const full = date.toLocaleDateString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
  const name =
    dayKey(value) === dayKey(today.toISOString())
      ? "Hôm nay"
      : dayKey(value) === dayKey(yesterday.toISOString())
        ? "Hôm qua"
        : date.toLocaleDateString("vi-VN", { weekday: "long" });
  return { name, full };
}

function byDay(events: AuditEvent[]) {
  const days: { key: string; first: string; events: AuditEvent[] }[] = [];
  for (const event of events) {
    const key = dayKey(event.created_at);
    const last = days[days.length - 1];
    if (last?.key === key) last.events.push(event);
    else days.push({ key, first: event.created_at, events: [event] });
  }
  return days;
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
  const days = useMemo(() => byDay(page.data?.items ?? []), [page.data]);
  return (
    <div className="audit-page">
      <header className="subject-hero">
        <div className="subject-hero-text">
          <p className="eyebrow">QUẢN TRỊ HỆ THỐNG</p>
          <h1>
            <span className="subject-hl">Nhật ký thao tác</span>
          </h1>
          <p className="subject-hero-lead">
            Ai đã đổi quyền, chia sẻ, xử lý lại hay xóa nội dung, và lúc nào.
            Tài liệu riêng tư của người học không được ghi vào nhật ký.
          </p>
        </div>
        <dl className="subject-tally">
          <div>
            <dt>{q || action ? "Khớp bộ lọc" : "Thao tác"}</dt>
            <dd>{page.data ? <CountUp value={page.data.total} /> : "–"}</dd>
          </div>
        </dl>
      </header>
      <section className="panel collection-surface audit-surface">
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
            <PaperSelect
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
            </PaperSelect>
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
            <ol className="audit-days">
              {days.map((day) => {
                const label = dayLabel(day.first);
                return (
                  <li key={day.key} className="audit-day">
                    <h2 className="audit-day-label">
                      <span>{label.name}</span>
                      <time dateTime={day.first}>{label.full}</time>
                      <small>{day.events.length} thao tác</small>
                    </h2>
                    <ol className="audit-list audit-timeline">
                      {day.events.map((event, index) => {
                        const group = event.action.split(".")[0];
                        const Icon = GROUP_ICON[group] ?? FileText;
                        return (
                          <li
                            key={event.id}
                            data-group={group}
                            style={{ "--i": index } as CSSProperties}
                          >
                            <time dateTime={event.created_at}>
                              {clock(event.created_at)}
                            </time>
                            <span className="audit-dot" aria-hidden="true">
                              <Icon size={14} />
                            </span>
                            <div className="audit-card">
                              <span className="audit-action" data-group={group}>
                                {auditActionLabel[event.action] ?? event.action}
                              </span>
                              <span className="audit-summary">
                                {event.summary}
                              </span>
                              <span
                                className="audit-actor"
                                data-role={event.actor_role}
                              >
                                <span
                                  className="audit-avatar"
                                  aria-hidden="true"
                                >
                                  {event.actor_name.slice(0, 1).toUpperCase()}
                                </span>
                                <span>
                                  {event.actor_name}
                                  <small>
                                    {roleLabel[event.actor_role] ??
                                      event.actor_role}
                                  </small>
                                </span>
                              </span>
                            </div>
                          </li>
                        );
                      })}
                    </ol>
                  </li>
                );
              })}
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
