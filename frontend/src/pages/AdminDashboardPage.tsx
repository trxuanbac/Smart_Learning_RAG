import { Link } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock3,
  FileWarning,
  FlaskConical,
  GraduationCap,
  Loader2,
  ScrollText,
  RefreshCw,
  ThumbsDown,
  UserX,
} from "lucide-react";
import { userApi } from "../api/userApi";
import { majorApi } from "../api/majorApi";
import { subjectApi } from "../api/subjectApi";
import { documentApi } from "../api/documentApi";
import {
  adminInsightsApi,
  percent,
  teachingApi,
  type SubjectUsage,
} from "../api/learningApi";
import type { User } from "../types/domain";
import { useAuth } from "../contexts/AuthContext";
import { useAsync } from "../hooks/useAsync";
import { CountUp } from "../components/ui/CountUp";
import { ErrorNotice, SkeletonRows } from "../components/ui/Feedback";
import { DocumentStatus } from "../components/DocumentStatus";
import { buttonClass } from "../components/ui/Button";
import {
  FailedDocumentsAlert,
  SubjectUsagePanel,
} from "../components/learning/AdminLearningPanels";
import { DailyChart } from "../components/learning/DailyChart";
import { mergeInsights } from "../utils/lecturerTasks";
import { formatDate } from "../utils/format";
import "./subjects.css";
import "../components/learning/learning.css";
import "../components/learning/lecturer-home.css";
import "./dashboard.css";
import "../components/learning/dashboard-3d.css";

const STATUSES = ["READY", "PROCESSING", "UPLOADED", "FAILED"] as const;
/** Days of system-wide questions on the activity chart. */
const ACTIVITY_DAYS = 14;
const AUDIT_LIMIT = 6;
/** Below this share of helpful ratings a subject is worth a look. */
const HELPFUL_FLOOR = 50;
/** Ratings needed before the helpful share means anything. */
const RATED_MIN = 5;

interface AdminTask {
  key: string;
  tone: "warn" | "info" | "wait";
  icon: typeof Clock3;
  title: string;
  detail: string;
  action: string;
  to: string;
}

/** What an administrator should look at, after failed documents (shown
 * above with a bulk retry): waiting documents, locked accounts, subjects
 * without documents and subjects whose answers are rated poorly. */
function adminTasks(
  users: User[],
  waiting: number,
  usage: SubjectUsage[],
): AdminTask[] {
  const tasks: AdminTask[] = [];
  const locked = users.filter((user) => !user.is_active).length;
  if (locked)
    tasks.push({
      key: "locked",
      tone: "warn",
      icon: UserX,
      title: `${locked} tài khoản đang bị khóa`,
      detail: "Mở lại khi người dùng cần truy cập trở lại",
      action: "Xem",
      to: "/admin/users",
    });
  for (const row of usage) {
    const rated = row.helpful_count + row.unhelpful_count;
    const helpful = percent(row.helpful_count, rated);
    if (rated >= RATED_MIN && helpful !== null && helpful < HELPFUL_FLOOR)
      tasks.push({
        key: `helpful:${row.subject_id}`,
        tone: "warn",
        icon: ThumbsDown,
        title: `${row.subject_code}: ${helpful}% câu trả lời được đánh giá hữu ích`,
        detail: `${rated} lượt đánh giá · xem câu trả lời chưa tốt`,
        action: "Chất lượng AI",
        to: "/admin/quality",
      });
  }
  for (const row of usage.filter((item) => item.document_count === 0))
    tasks.push({
      key: `empty:${row.subject_id}`,
      tone: "info",
      icon: BookOpen,
      title: `${row.subject_code} chưa có tài liệu`,
      detail: row.subject_name,
      action: "Tải lên",
      to: "/admin/documents",
    });
  if (waiting)
    tasks.push({
      key: "waiting",
      tone: "wait",
      icon: Loader2,
      title: `${waiting} tài liệu đang chờ xử lý`,
      detail: "Máy chủ đang tách trang và tạo chỉ mục",
      action: "Theo dõi",
      to: "/admin/documents",
    });
  return tasks;
}

/**
 * Administrator home in the same layout as the lecturer and learner homes:
 * what needs a look, the numbers, document health and system activity, then
 * usage per subject, recent audit events and the research tools.
 */
export function AdminDashboardPage() {
  const { currentUser } = useAuth();
  const data = useAsync(() =>
    Promise.all([
      userApi.list(),
      majorApi.list(),
      subjectApi.list(),
      documentApi.listPage({ limit: 1 }),
      Promise.all(
        STATUSES.map((processing_status) =>
          documentApi.listPage({ processing_status, limit: 1 }),
        ),
      ),
    ]),
  );
  const usage = useAsync(() => adminInsightsApi.usage());
  const audit = useAsync(() => adminInsightsApi.audit({ limit: AUDIT_LIMIT }));
  const subjectIds = data.data?.[2].map((subject) => subject.id);
  const activity = useAsync(
    () =>
      subjectIds
        ? Promise.all(
            subjectIds.map((id) => teachingApi.insights(id, ACTIVITY_DAYS)),
          ).then(mergeInsights)
        : Promise.resolve(null),
    [subjectIds?.join(",")],
  );
  const now = Date.now();

  const [users, majors, subjects, documents, statuses] = data.data ?? [];
  const totals = statuses?.map((page) => page.total) ?? [];
  const ready =
    documents && documents.total
      ? Math.round(((totals[0] ?? 0) / documents.total) * 100)
      : null;
  const tasks =
    users && usage.data
      ? adminTasks(users, (totals[1] ?? 0) + (totals[2] ?? 0), usage.data)
      : [];
  const lecturers = users?.filter((user) => user.role === "LECTURER").length;
  const students = users?.filter((user) => user.role === "STUDENT").length;

  return (
    <div className="dashboard-page lecturer-home admin-home">
      <header className="lh-hero">
        <div>
          <p className="lh-date">
            {new Intl.DateTimeFormat("vi-VN", {
              weekday: "long",
              day: "numeric",
              month: "numeric",
              year: "numeric",
            }).format(now)}
          </p>
          <h1>
            <span className="subject-hl">{`Xin chào, ${currentUser?.full_name ?? ""}`}</span>
          </h1>
          <p className="lh-lead">
            {!data.data
              ? "Đang tổng hợp tình trạng hệ thống…"
              : totals[3]
                ? `${totals[3]} tài liệu xử lý lỗi cần thử lại; học viên chưa hỏi được trên các tài liệu này.`
                : "Quản lý truy cập, danh mục học tập và theo dõi tình trạng tài liệu."}
          </p>
        </div>
        <div className="lh-hero-actions">
          <button
            type="button"
            className={buttonClass("outline")}
            disabled={
              data.loading || usage.loading || activity.loading || audit.loading
            }
            onClick={() => {
              data.reload();
              usage.reload();
              activity.reload();
              audit.reload();
            }}
          >
            <RefreshCw size={16} aria-hidden="true" /> Làm mới thống kê
          </button>
          <Link className={buttonClass("outline")} to="/admin/audit">
            <ScrollText size={16} aria-hidden="true" />
            Nhật ký thao tác
          </Link>
          <Link className={buttonClass()} to="/admin/documents">
            Quản lý tài liệu <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </div>
      </header>

      {data.error ? (
        <ErrorNotice message={data.error} retry={data.reload} />
      ) : (
        <>
          <FailedDocumentsAlert onChanged={data.reload} />

          <div className="lh-stats" aria-label="Số liệu quản trị">
            <StatLink
              to="/admin/users"
              label="Người dùng"
              value={users?.length ?? null}
              note={
                users ? `${lecturers} giảng viên · ${students} sinh viên` : ""
              }
            />
            <StatLink
              to="/admin/majors"
              label="Ngành học"
              value={majors?.length ?? null}
              note="danh mục đào tạo"
            />
            <StatLink
              to="/admin/subjects"
              label="Môn học"
              value={subjects?.length ?? null}
              note={majors ? `trong ${majors.length} ngành` : ""}
            />
            <StatLink
              to="/admin/documents"
              label="Tài liệu"
              value={documents?.total ?? null}
              note={ready === null ? "" : `${ready}% sẵn sàng truy xuất`}
            />
          </div>

          <div className="lh-grid">
            <div className="lh-main">
              <section
                className="class-card lh-panel"
                aria-labelledby="admin-todo"
              >
                <div className="lh-panel-head">
                  <h2 id="admin-todo">Cần chú ý</h2>
                </div>
                {!data.data || usage.loading ? (
                  <SkeletonRows rows={2} />
                ) : usage.error ? (
                  <ErrorNotice message={usage.error} retry={usage.reload} />
                ) : tasks.length === 0 ? (
                  <p className="lh-clear">
                    <CheckCircle2 size={18} aria-hidden="true" />
                    Không có tài liệu chờ, tài khoản bị khóa hay môn thiếu tài
                    liệu.
                  </p>
                ) : (
                  <ul className="lh-tasks">
                    {tasks.map((task) => (
                      <li key={task.key} data-tone={task.tone}>
                        <span className="lh-task-icon" aria-hidden="true">
                          <task.icon size={16} />
                        </span>
                        <span className="lh-task-text">
                          <strong>{task.title}</strong>
                          <span>{task.detail}</span>
                        </span>
                        <Link className="lh-task-action" to={task.to}>
                          {task.action}
                          <ArrowRight size={14} aria-hidden="true" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section
                className="class-card lh-panel"
                aria-labelledby="admin-activity"
              >
                <div className="lh-panel-head">
                  <h2 id="admin-activity">Hoạt động hỏi đáp</h2>
                  <span className="muted text-xs">
                    {`${ACTIVITY_DAYS} ngày · mọi môn · chỉ tính sinh viên`}
                  </span>
                </div>
                {activity.error ? (
                  <ErrorNotice
                    message={activity.error}
                    retry={activity.reload}
                  />
                ) : !activity.data ? (
                  <SkeletonRows rows={2} />
                ) : (
                  <>
                    <dl className="lh-quality">
                      <div>
                        <dt>Câu hỏi</dt>
                        <dd>{activity.data.questions}</dd>
                      </div>
                      <div>
                        <dt>Trả lời có nguồn</dt>
                        <dd>
                          {asPercent(
                            percent(
                              activity.data.sourced,
                              activity.data.answers,
                            ),
                          )}
                        </dd>
                      </div>
                      <div>
                        <dt>Được đánh giá hữu ích</dt>
                        <dd>
                          {asPercent(
                            percent(
                              activity.data.helpful,
                              activity.data.helpful + activity.data.unhelpful,
                            ),
                          )}
                        </dd>
                      </div>
                    </dl>
                    <DailyChart
                      points={activity.data.daily}
                      title="Câu hỏi của sinh viên mỗi ngày"
                    />
                  </>
                )}
              </section>

              <SubjectUsagePanel usage={usage} />
            </div>

            <aside className="lh-side">
              <section
                className="class-card lh-panel dashboard-processing-panel"
                aria-labelledby="processing-overview-title"
              >
                <div className="lh-panel-head">
                  <h2 id="processing-overview-title">
                    Tình trạng xử lý tài liệu
                  </h2>
                  <Link to="/admin/documents" className="dashboard-view-all">
                    Quản lý <ArrowRight size={14} aria-hidden="true" />
                  </Link>
                </div>
                {!documents ? (
                  <SkeletonRows rows={2} />
                ) : (
                  <>
                    {documents.total > 0 && (
                      <div
                        className="processing-health-bar-wrap"
                        aria-hidden="true"
                      >
                        <div className="processing-health-meta">
                          <span>Sẵn sàng truy xuất</span>
                          <strong>{`${ready}%`}</strong>
                        </div>
                        <div className="processing-health-track">
                          {(
                            [
                              "ready",
                              "processing",
                              "uploaded",
                              "failed",
                            ] as const
                          ).map((kind, index) =>
                            totals[index] > 0 ? (
                              <span
                                key={kind}
                                className={`processing-segment-${kind}`}
                                style={{
                                  width: `${(totals[index] / documents.total) * 100}%`,
                                }}
                              />
                            ) : null,
                          )}
                        </div>
                      </div>
                    )}
                    <dl className="dashboard-statuses">
                      {STATUSES.map((status, index) => (
                        <div className="dashboard-status" key={status}>
                          <dt>
                            <DocumentStatus status={status} />
                          </dt>
                          <dd>
                            <strong>{totals[index]}</strong>
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </>
                )}
              </section>

              <section
                className="class-card lh-panel"
                aria-labelledby="admin-audit"
              >
                <div className="lh-panel-head">
                  <h2 id="admin-audit">Thao tác gần đây</h2>
                  <Link to="/admin/audit" className="dashboard-view-all">
                    Nhật ký <ArrowRight size={14} aria-hidden="true" />
                  </Link>
                </div>
                {audit.error ? (
                  <ErrorNotice message={audit.error} retry={audit.reload} />
                ) : !audit.data ? (
                  <SkeletonRows rows={3} />
                ) : audit.data.items.length === 0 ? (
                  <p className="muted text-sm">Chưa có thao tác nào.</p>
                ) : (
                  <ul className="admin-audit">
                    {audit.data.items.map((event) => (
                      <li key={event.id}>
                        <ScrollText size={15} aria-hidden="true" />
                        <span className="admin-audit-text">
                          <span>{event.summary}</span>
                          <span className="muted text-xs">
                            {`${event.actor_name} · ${formatDate(event.created_at)}`}
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section
                className="class-card lh-panel"
                aria-labelledby="research-operations-title"
              >
                <div className="lh-panel-head">
                  <h2 id="research-operations-title">Nghiên cứu & vận hành</h2>
                </div>
                <ul className="lh-subjects">
                  {[
                    {
                      to: "/admin/research",
                      icon: FlaskConical,
                      title: "Nghiên cứu RAG",
                      detail: "Duyệt bộ câu hỏi và xem kết quả thực nghiệm",
                    },
                    {
                      to: "/admin/operations",
                      icon: Activity,
                      title: "Theo dõi vận hành",
                      detail: "Kiểm tra yêu cầu, lỗi và độ trễ API",
                    },
                    {
                      to: "/admin/majors",
                      icon: GraduationCap,
                      title: "Ngành và môn học",
                      detail: "Tạo ngành, môn và liên kết với nhau",
                    },
                    {
                      to: "/admin/quality",
                      icon: FileWarning,
                      title: "Chất lượng AI",
                      detail: "Câu trả lời bị đánh giá chưa hữu ích",
                    },
                  ].map((item) => (
                    <li key={item.to}>
                      <Link to={item.to}>
                        <span className="admin-tool-icon" aria-hidden="true">
                          <item.icon size={16} />
                        </span>
                        <span className="lh-subject-text">
                          <strong>{item.title}</strong>
                          <span className="muted text-xs">{item.detail}</span>
                        </span>
                        <ArrowRight size={15} aria-hidden="true" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            </aside>
          </div>
        </>
      )}
    </div>
  );
}

function asPercent(value: number | null) {
  return value === null ? "–" : `${value}%`;
}

/** A number tile that also opens its management page. */
function StatLink({
  to,
  label,
  value,
  note,
}: {
  to: string;
  label: string;
  value: number | null;
  note: string;
}) {
  return (
    <Link className="lh-stat lh-stat-link" to={to}>
      <span className="lh-stat-label">{label}</span>
      <span className="lh-stat-value">
        <strong>{value === null ? "–" : <CountUp value={value} />}</strong>
        {note && <span>{note}</span>}
      </span>
    </Link>
  );
}
