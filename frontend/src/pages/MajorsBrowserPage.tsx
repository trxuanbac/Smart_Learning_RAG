import { Link } from "react-router-dom";
import { GraduationCap, ArrowRight } from "lucide-react";
import { majorApi } from "../api/majorApi";
import { useAsync } from "../hooks/useAsync";
import { useAuth } from "../contexts/AuthContext";
import { roleHome } from "../utils/roles";
import { PageHeader } from "../components/PageHeader";
import { buttonClass } from "../components/ui/Button";
import { EmptyState, ErrorNotice, Loading } from "../components/ui/Feedback";

/** Read-only major navigation backed by the existing authorized catalog API. */
export function MajorsBrowserPage() {
  const majors = useAsync(() => majorApi.list());
  const { currentUser } = useAuth();
  const base = roleHome[currentUser!.role];
  return (
    <>
      <PageHeader
        eyebrow="DANH MỤC HỌC TẬP"
        title="Ngành học"
        description="Chọn ngành để khám phá môn học và tài liệu được chia sẻ."
      />
      <section className="panel">
        {majors.loading ? (
          <Loading />
        ) : majors.error ? (
          <ErrorNotice message={majors.error} retry={majors.reload} />
        ) : majors.data?.length ? (
          majors.data.map((major) => (
            <article className="subject-row" key={major.id}>
              <span className="subject-icon">
                <GraduationCap size={20} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="eyebrow">{major.code}</p>
                <h3 className="mt-1 break-words">{major.name}</h3>
                {major.description && (
                  <p className="muted text-sm mt-2 break-words">
                    {major.description}
                  </p>
                )}
              </div>
              <Link
                className={buttonClass("outline")}
                to={`${base}/subjects?major_id=${encodeURIComponent(major.id)}`}
              >
                Xem môn học <ArrowRight size={15} />
              </Link>
            </article>
          ))
        ) : (
          <EmptyState
            art="documents"
            title="Chưa có ngành học"
            description="Quản trị viên sẽ bổ sung danh mục ngành và môn học."
          />
        )}
      </section>
    </>
  );
}
