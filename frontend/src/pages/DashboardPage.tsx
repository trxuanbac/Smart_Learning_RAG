import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import {
  BookFlipIcon,
  ChatAskIcon,
  PdfIcon,
  UploadIcon,
} from "../components/icons/TopicIcons";
import { useAuth } from "../contexts/AuthContext";
import { useAsync } from "../hooks/useAsync";
import { subjectApi } from "../api/subjectApi";
import { documentApi } from "../api/documentApi";
import { conversationApi } from "../api/conversationApi";
import { roleHome } from "../utils/roles";
import { DashboardSkeleton, ErrorNotice } from "../components/ui/Feedback";
import { buttonClass } from "../components/ui/Button";
import { DocumentStatus, scopeLabel } from "../components/DocumentStatus";
import { formatDate } from "../utils/format";
import { LecturerHome } from "../components/learning/LecturerHome";
import { StudySetShelf } from "../components/learning/StudySetShelf";
import { documentFormat } from "../utils/documentFormat";
import "./dashboard.css";

/** How many subjects the home shows before pointing to the full list. */
const SUBJECT_LIMIT = 8;

/**
 * Learning home, laid out like a desk: pick up the last conversations first,
 * then the newest documents and the subjects to ask about. Totals are one
 * quiet line under the greeting rather than big number cards.
 */
export function DashboardPage() {
  const { currentUser } = useAuth();
  const base = roleHome[currentUser!.role];
  if (currentUser!.role === "LECTURER")
    return <LecturerHome base={base} name={currentUser!.full_name} />;
  return <LearnerDesk base={base} name={currentUser!.full_name} />;
}

/** Learner home: pick up the last conversations, then documents and subjects. */
function LearnerDesk({ base, name }: { base: string; name: string }) {
  const result = useAsync(() =>
    Promise.all([
      subjectApi.list(),
      documentApi.listPage({ limit: 5 }),
      conversationApi.listPage({ limit: 3 }),
    ]),
  );
  const [subjects, documents, conversations] = result.data ?? [];

  return (
    <div className="dashboard-page desk">
      <header className="desk-hero">
        <div className="desk-hero-copy">
          <h1>Xin chào, {name}</h1>
          {result.data ? (
            <p className="desk-summary" aria-label="Không gian học tập của bạn">
              <Link to={`${base}/subjects`}>
                <strong>{subjects!.length}</strong> môn học
              </Link>
              <span aria-hidden="true">·</span>
              <Link to={`${base}/documents`}>
                <strong>{documents!.total}</strong> tài liệu
              </Link>
              <span aria-hidden="true">·</span>
              <Link to={`${base}/conversations`}>
                <strong>{conversations!.total}</strong> hội thoại
              </Link>
            </p>
          ) : (
            <p className="desk-summary">
              Hỏi giáo trình và mở đúng trang nguồn để đối chiếu.
            </p>
          )}
        </div>
        <div className="desk-hero-actions">
          <Link className={buttonClass("outline")} to={`${base}/documents`}>
            <UploadIcon size={17} />
            Tải tài liệu lên
          </Link>
          <Link className={buttonClass("primary")} to={`${base}/ask`}>
            <ChatAskIcon size={17} />
            Bắt đầu hỏi đáp
          </Link>
        </div>
      </header>

      <StudySetShelf base={base} />

      {result.error ? (
        <ErrorNotice message={result.error} retry={result.reload} />
      ) : result.loading ? (
        <DashboardSkeleton label="Đang tải không gian học tập…" />
      ) : (
        result.data && (
          <>
            <section className="desk-continue" aria-labelledby="desk-continue">
              <div className="desk-heading">
                <h2 id="desk-continue">Học tiếp</h2>
                {conversations!.total > 0 && (
                  <Link
                    className="dashboard-view-all"
                    to={`${base}/conversations`}
                  >
                    Xem lịch sử <ArrowRight size={14} aria-hidden="true" />
                  </Link>
                )}
              </div>
              {conversations!.items.length ? (
                <div className="desk-threads">
                  {conversations!.items.map((conversation) => (
                    <Link
                      key={conversation.id}
                      className="desk-thread"
                      to={`${base}/conversations/${conversation.id}`}
                    >
                      <span className="desk-thread-top">
                        <span className="desk-thread-icon" aria-hidden="true">
                          <ChatAskIcon size={17} />
                        </span>
                        <span className="desk-thread-scope">
                          {scopeLabel[conversation.scope]}
                        </span>
                      </span>
                      <strong className="desk-thread-title">
                        {conversation.title}
                      </strong>
                      <span className="desk-thread-foot">
                        Cập nhật {formatDate(conversation.updated_at)}
                        <ArrowRight size={15} aria-hidden="true" />
                      </span>
                    </Link>
                  ))}
                </div>
              ) : (
                <div className="desk-first">
                  <p>
                    <strong>Chưa có hội thoại nào.</strong> Chọn một môn học
                    hoặc tài liệu rồi đặt câu hỏi, câu trả lời sẽ kèm trang
                    nguồn để bạn đối chiếu.
                  </p>
                  <Link className={buttonClass()} to={`${base}/ask`}>
                    Đặt câu hỏi đầu tiên
                  </Link>
                </div>
              )}
            </section>

            <div className="dashboard-columns desk-columns">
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
                  {documents!.items.map((document) => (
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
                          {`Thêm ${formatDate(document.created_at)}`}
                        </p>
                      </div>
                      <DocumentStatus status={document.processing_status} />
                    </div>
                  ))}
                </div>
                {!documents!.total && (
                  <div className="dashboard-empty">
                    <span className="dashboard-empty-icon" aria-hidden="true">
                      <PdfIcon size={24} />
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

              <section
                className="dashboard-documents desk-subjects"
                aria-labelledby="desk-subjects-title"
              >
                <div className="dashboard-section-heading">
                  <div>
                    <h2 id="desk-subjects-title">Môn học</h2>
                    <p>Chọn môn để xem tài liệu của môn</p>
                  </div>
                  <Link className="dashboard-view-all" to={`${base}/subjects`}>
                    Tất cả <ArrowRight size={14} aria-hidden="true" />
                  </Link>
                </div>
                {subjects!.length ? (
                  <ul className="desk-subject-list">
                    {subjects!.slice(0, SUBJECT_LIMIT).map((subject) => (
                      <li key={subject.id}>
                        <Link
                          className="desk-subject"
                          to={`${base}/documents?subject_id=${subject.id}`}
                        >
                          <BookFlipIcon size={16} />
                          <span className="desk-subject-name">
                            {subject.name}
                          </span>
                          <span className="desk-subject-code">
                            {subject.code}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="desk-subjects-empty">
                    Chưa có môn học nào.{" "}
                    <Link to={`${base}/subjects`}>Khám phá môn học</Link>
                  </p>
                )}
              </section>
            </div>
          </>
        )
      )}
    </div>
  );
}
