import { Link } from "react-router-dom";
import { CountUp } from "../components/ui/CountUp";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  FileUp,
  Files,
  History,
  MessagesSquare,
} from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { useAsync } from "../hooks/useAsync";
import { subjectApi } from "../api/subjectApi";
import { documentApi } from "../api/documentApi";
import { conversationApi } from "../api/conversationApi";
import { roleHome } from "../utils/roles";
import { PageHeader } from "../components/PageHeader";
import { DashboardSkeleton, ErrorNotice } from "../components/ui/Feedback";
import { buttonClass } from "../components/ui/Button";
import { DocumentStatus } from "../components/DocumentStatus";
import { formatDate } from "../utils/format";
import { documentFormat } from "../utils/documentFormat";
import "./dashboard.css";
export function DashboardPage() {
  const { currentUser } = useAuth();
  const base = roleHome[currentUser!.role];
  const result = useAsync(() =>
    Promise.all([
      subjectApi.list(),
      documentApi.listPage({ limit: 5 }),
      conversationApi.listPage({ limit: 1 }),
    ]),
  );
  return (
    <div className="dashboard-page">
      <PageHeader
        eyebrow="KHÔNG GIAN HỌC TẬP"
        title={`Xin chào, ${currentUser!.full_name}`}
        description="Mở tài liệu, đặt câu hỏi và tiếp tục việc học của bạn."
        action={
          <Link className={buttonClass()} to={`${base}/ask`}>
            Bắt đầu hỏi đáp
            <ArrowRight size={16} />
          </Link>
        }
      />
      {result.error ? (
        <ErrorNotice message={result.error} retry={result.reload} />
      ) : result.loading ? (
        <DashboardSkeleton label="Đang tải không gian học tập…" />
      ) : (
        result.data && (
          <>
            <div
              className="dashboard-stats"
              aria-label="Không gian học tập của bạn"
            >
              {[
                {
                  label: "Môn học",
                  count: result.data[0].length,
                  icon: BookOpen,
                  path: "/subjects",
                },
                {
                  label: "Tài liệu truy cập được",
                  count: result.data[1].total,
                  icon: Files,
                  path: "/documents",
                },
                {
                  label: "Hội thoại của bạn",
                  count: result.data[2].total,
                  icon: MessagesSquare,
                  path: "/conversations",
                },
              ].map((item) => (
                <Link
                  className="dashboard-stat"
                  to={`${base}${item.path}`}
                  key={item.path}
                >
                  <div className="dashboard-stat-top">
                    <div className="dashboard-stat-label">
                      <span className="dashboard-stat-icon" aria-hidden="true">
                        <item.icon size={15} />
                      </span>
                      <span>{item.label}</span>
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
              <section
                className="dashboard-documents"
                aria-labelledby="recent-documents-title"
              >
                <div className="dashboard-section-heading">
                  <div>
                    <h2 id="recent-documents-title">Tài liệu gần đây</h2>
                    <p>Trong phạm vi bạn có thể truy cập</p>
                  </div>
                  <Link className="dashboard-view-all" to={`${base}/documents`}>
                    Xem tất cả <ArrowRight size={14} aria-hidden="true" />
                  </Link>
                </div>
                <div className="dashboard-document-list">
                  {result.data[1].items.map((document) => (
                    <div className="dashboard-document" key={document.id}>
                      <span
                        className="file-symbol"
                        data-format={documentFormat(document.file_name)}
                      >
                        {documentFormat(document.file_name)}
                      </span>
                      <div className="dashboard-document-info">
                        <p className="dashboard-document-name">
                          {document.file_name}
                        </p>
                        <p className="dashboard-document-date">
                          Thêm {formatDate(document.created_at)}
                        </p>
                      </div>
                      <DocumentStatus status={document.processing_status} />
                    </div>
                  ))}
                </div>
                {!result.data[1].total && (
                  <div className="dashboard-empty">
                    <span className="dashboard-empty-icon" aria-hidden="true">
                      <Files size={23} />
                    </span>
                    <h3>Chưa có tài liệu</h3>
                    <p>
                      Tải PDF hoặc Word cá nhân lên hoặc xem tài liệu được chia
                      sẻ theo môn học.
                    </p>
                    <Link
                      className={buttonClass("outline")}
                      to={`${base}/documents`}
                    >
                      Mở thư viện tài liệu
                    </Link>
                  </div>
                )}
              </section>
              <aside className="dashboard-sidebar" aria-label="Lối tắt học tập">
                <section
                  className="dashboard-actions"
                  aria-labelledby="study-actions-title"
                >
                  <h2 id="study-actions-title">Tiếp tục học tập</h2>
                  <Link className="dashboard-action" to={`${base}/documents`}>
                    <FileUp size={19} aria-hidden="true" />
                    <span>
                      <strong>Thêm tài liệu PDF hoặc Word</strong>
                      <small>Tải lên và hỏi từ tài liệu của bạn</small>
                    </span>
                    <ArrowRight size={15} aria-hidden="true" />
                  </Link>
                  <Link
                    className="dashboard-action"
                    to={`${base}/conversations`}
                  >
                    <History size={19} aria-hidden="true" />
                    <span>
                      <strong>Lịch sử hỏi đáp</strong>
                      <small>Đọc lại câu trả lời và nguồn đã lưu</small>
                    </span>
                    <ArrowRight size={15} aria-hidden="true" />
                  </Link>
                  <Link className="dashboard-action" to={`${base}/subjects`}>
                    <BookOpen size={19} aria-hidden="true" />
                    <span>
                      <strong>Khám phá môn học</strong>
                      <small>Xem tài liệu được chia sẻ theo môn</small>
                    </span>
                    <ArrowRight size={15} aria-hidden="true" />
                  </Link>
                </section>
                <section className="dashboard-source-note">
                  <BookOpen size={18} aria-hidden="true" />
                  <h3>Học từ câu trả lời, kiểm chứng từ nguồn</h3>
                  <p>
                    Mở tài liệu và vị trí được trích dẫn để đối chiếu những nội
                    dung quan trọng.
                  </p>
                  <ol className="dashboard-workflow-steps">
                    <li>
                      <span className="dashboard-step-num">1</span>
                      <span>Chọn môn học hoặc tài liệu PDF / Word</span>
                    </li>
                    <li>
                      <span className="dashboard-step-num">2</span>
                      <span>Đặt câu hỏi hoặc yêu cầu tóm tắt có nguồn</span>
                    </li>
                    <li>
                      <span className="dashboard-step-num">3</span>
                      <span>Bấm trích dẫn để mở đúng trang đối chiếu</span>
                    </li>
                  </ol>
                </section>
              </aside>
            </div>
          </>
        )
      )}
    </div>
  );
}
