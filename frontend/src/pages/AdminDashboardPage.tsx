import { Link } from "react-router-dom";
import { CountUp } from "../components/ui/CountUp";
import {
  Users,
  BookOpen,
  Files,
  GraduationCap,
  ArrowRight,
  ArrowUpRight,
  Activity,
  ScrollText,
  FlaskConical,
} from "lucide-react";
import { userApi } from "../api/userApi";
import { majorApi } from "../api/majorApi";
import { subjectApi } from "../api/subjectApi";
import { documentApi } from "../api/documentApi";
import { useAsync } from "../hooks/useAsync";
import { PageHeader } from "../components/PageHeader";
import { DashboardSkeleton, ErrorNotice } from "../components/ui/Feedback";
import { DocumentStatus } from "../components/DocumentStatus";
import { buttonClass } from "../components/ui/Button";
import {
  FailedDocumentsAlert,
  SubjectUsagePanel,
} from "../components/learning/AdminLearningPanels";
import "./dashboard.css";
export function AdminDashboardPage() {
  const data = useAsync(() =>
    Promise.all([
      userApi.list(),
      majorApi.list(),
      subjectApi.list(),
      documentApi.listPage({ limit: 1 }),
      Promise.all(
        (["READY", "PROCESSING", "UPLOADED", "FAILED"] as const).map(
          (processing_status) =>
            documentApi.listPage({ processing_status, limit: 1 }),
        ),
      ),
    ]),
  );
  return (
    <div className="dashboard-page">
      <PageHeader
        eyebrow="QUẢN TRỊ HỆ THỐNG"
        title="Tổng quan"
        description="Quản lý truy cập, danh mục học tập và theo dõi tình trạng tài liệu."
        action={
          <Link className={buttonClass("outline")} to="/admin/documents">
            Quản lý tài liệu <ArrowRight size={16} aria-hidden="true" />
          </Link>
        }
      />
      {data.loading ? (
        <DashboardSkeleton stats={4} label="Đang tải tổng quan hệ thống…" />
      ) : data.error ? (
        <ErrorNotice message={data.error} retry={data.reload} />
      ) : (
        data.data && (
          <>
            <FailedDocumentsAlert onChanged={data.reload} />
            <div
              className="dashboard-stats dashboard-stats-admin"
              aria-label="Số liệu quản trị"
            >
              {[
                {
                  title: "Người dùng",
                  count: data.data[0].length,
                  icon: Users,
                  path: "users",
                },
                {
                  title: "Ngành học",
                  count: data.data[1].length,
                  icon: GraduationCap,
                  path: "majors",
                },
                {
                  title: "Môn học",
                  count: data.data[2].length,
                  icon: BookOpen,
                  path: "subjects",
                },
                {
                  title: "Tài liệu",
                  count: data.data[3].total,
                  icon: Files,
                  path: "documents",
                },
              ].map((item) => (
                <Link
                  key={item.path}
                  className="dashboard-stat"
                  to={`/admin/${item.path}`}
                >
                  <div className="dashboard-stat-top">
                    <div className="dashboard-stat-label">
                      <span className="dashboard-stat-icon" aria-hidden="true">
                        <item.icon size={15} />
                      </span>
                      {item.title}
                    </div>
                    <ArrowUpRight
                      size={15}
                      className="dashboard-stat-arrow"
                      aria-hidden="true"
                    />
                  </div>
                  <strong>
                    <CountUp value={item.count} />
                  </strong>
                </Link>
              ))}
            </div>
            <div className="dashboard-columns">
              <div className="dashboard-admin-content">
                <section
                  className="dashboard-processing"
                  aria-labelledby="processing-overview-title"
                >
                  <div className="dashboard-section-heading">
                    <div>
                      <h2 id="processing-overview-title">
                        Tình trạng xử lý tài liệu
                      </h2>
                      <p>Trạng thái hiện tại của các PDF trong hệ thống</p>
                    </div>
                    <Link to="/admin/documents" className="dashboard-view-all">
                      Quản lý
                      <ArrowRight size={14} aria-hidden="true" />
                    </Link>
                  </div>
                  {data.data[3].total > 0 && (
                    <div
                      className="processing-health-bar-wrap"
                      aria-hidden="true"
                    >
                      <div className="processing-health-meta">
                        <span>Tỷ lệ học liệu sẵn sàng truy xuất</span>
                        <strong className="text-foreground">
                          {Math.round(
                            (data.data[4][0].total / data.data[3].total) * 100,
                          )}
                          %
                        </strong>
                      </div>
                      <div className="processing-health-track">
                        {(
                          [
                            ["ready", data.data[4][0].total],
                            ["processing", data.data[4][1].total],
                            ["uploaded", data.data[4][2].total],
                            ["failed", data.data[4][3].total],
                          ] as const
                        ).map(([kind, count]) =>
                          count > 0 ? (
                            <span
                              key={kind}
                              className={`processing-segment-${kind}`}
                              style={{
                                width: `${(count / data.data![3].total) * 100}%`,
                              }}
                            />
                          ) : null,
                        )}
                      </div>
                    </div>
                  )}
                  <dl className="dashboard-statuses">
                    {(
                      ["READY", "PROCESSING", "UPLOADED", "FAILED"] as const
                    ).map((status, index) => (
                      <div className="dashboard-status" key={status}>
                        <dt>
                          <DocumentStatus status={status} />
                        </dt>
                        <dd>
                          <strong>{data.data![4][index].total}</strong>
                        </dd>
                      </div>
                    ))}
                  </dl>
                </section>
                <section
                  className="dashboard-management"
                  aria-labelledby="management-actions-title"
                >
                  <div className="dashboard-section-heading">
                    <h2 id="management-actions-title">
                      Quản lý không gian học tập
                    </h2>
                  </div>
                  {[
                    {
                      path: "majors",
                      title: "Tổ chức ngành học",
                      description: "Tạo ngành và tổ chức danh mục đào tạo.",
                      icon: GraduationCap,
                    },
                    {
                      path: "subjects",
                      title: "Quản lý môn học",
                      description: "Bổ sung môn học và liên kết với ngành.",
                      icon: BookOpen,
                    },
                    {
                      path: "users",
                      title: "Cấp quyền giảng viên",
                      description:
                        "Quản lý vai trò và quyền truy cập của tài khoản.",
                      icon: Users,
                    },
                    {
                      path: "audit",
                      title: "Nhật ký thao tác",
                      description:
                        "Ai đã đổi quyền, chia sẻ hay xóa tài liệu, và khi nào.",
                      icon: ScrollText,
                    },
                  ].map((item) => (
                    <Link
                      to={`/admin/${item.path}`}
                      key={item.path}
                      className="dashboard-action"
                    >
                      <item.icon size={19} aria-hidden="true" />
                      <span>
                        <strong>{item.title}</strong>
                        <small>{item.description}</small>
                      </span>
                      <ArrowRight size={15} aria-hidden="true" />
                    </Link>
                  ))}
                </section>
              </div>
              <aside
                className="dashboard-sidebar"
                aria-label="Nghiên cứu và vận hành"
              >
                <section
                  className="dashboard-actions"
                  aria-labelledby="research-operations-title"
                >
                  <h2 id="research-operations-title">Nghiên cứu & vận hành</h2>
                  <Link className="dashboard-action" to="/admin/research">
                    <FlaskConical size={19} aria-hidden="true" />
                    <span>
                      <strong>Nghiên cứu RAG</strong>
                      <small>Duyệt bộ câu hỏi và xem kết quả thực nghiệm</small>
                    </span>
                    <ArrowRight size={15} aria-hidden="true" />
                  </Link>
                  <Link className="dashboard-action" to="/admin/operations">
                    <Activity size={19} aria-hidden="true" />
                    <span>
                      <strong>Theo dõi vận hành</strong>
                      <small>Kiểm tra yêu cầu, lỗi và độ trễ API</small>
                    </span>
                    <ArrowRight size={15} aria-hidden="true" />
                  </Link>
                </section>
                <section className="dashboard-source-note">
                  <Files size={18} aria-hidden="true" />
                  <h3>Kiểm tra PDF trước khi hỏi đáp</h3>
                  <p>
                    Tài liệu cần ở trạng thái Sẵn sàng để được truy xuất. Mở thư
                    viện để xem tiến trình hoặc xử lý tài liệu thất bại.
                  </p>
                </section>
              </aside>
            </div>
            <SubjectUsagePanel />
          </>
        )
      )}
    </div>
  );
}
