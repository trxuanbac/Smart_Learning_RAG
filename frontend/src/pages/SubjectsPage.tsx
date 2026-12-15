import { useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  BookOpen,
  ArrowRight,
  CheckCircle2,
  Lock,
  UserCheck,
  UserPlus,
  Users,
} from "lucide-react";
import { majorApi } from "../api/majorApi";
import { subjectApi } from "../api/subjectApi";
import { conversationApi } from "../api/conversationApi";
import type { SubjectMembership } from "../types/domain";
import { useAsync } from "../hooks/useAsync";
import { useAuth } from "../contexts/AuthContext";
import { roleHome } from "../utils/roles";
import { PageHeader } from "../components/PageHeader";
import { Button, buttonClass } from "../components/ui/Button";
import { Loading, EmptyState, ErrorNotice } from "../components/ui/Feedback";

export function SubjectsPage() {
  const [params, setParams] = useSearchParams();
  const majorId = params.get("major_id") || "";
  const [viewFilter, setViewFilter] = useState<"all" | "mine">("all");
  const [pending, setPending] = useState("");
  const [enrollPending, setEnrollPending] = useState("");
  const [error, setError] = useState("");
  const { currentUser } = useAuth();
  const role = currentUser!.role;
  const base = roleHome[role];
  const navigate = useNavigate();

  const majors = useAsync(() => majorApi.list());
  const subjects = useAsync(
    () => subjectApi.list(majorId || undefined),
    [majorId],
  );
  const memberships = useAsync(
    () =>
      typeof subjectApi.listMemberships === "function"
        ? subjectApi.listMemberships(majorId || undefined).catch(() => [])
        : Promise.resolve([] as SubjectMembership[]),
    [majorId],
  );

  const membershipBySubject = useMemo(() => {
    const map = new Map<string, SubjectMembership>();
    for (const item of memberships.data ?? []) {
      map.set(item.subject_id, item);
    }
    return map;
  }, [memberships.data]);

  const mySubjectCount = useMemo(() => {
    if (!subjects.data) return 0;
    return subjects.data.filter((subject) => {
      const m = membershipBySubject.get(subject.id);
      return role === "LECTURER" ? !!m?.is_assigned_lecturer : !!m?.enrolled;
    }).length;
  }, [subjects.data, membershipBySubject, role]);

  const displayedSubjects = useMemo(() => {
    const list = subjects.data ?? [];
    if (viewFilter !== "mine") return list;
    return list.filter((subject) => {
      const m = membershipBySubject.get(subject.id);
      return role === "LECTURER" ? !!m?.is_assigned_lecturer : !!m?.enrolled;
    });
  }, [subjects.data, viewFilter, membershipBySubject, role]);

  async function ask(id: string, name: string) {
    setPending(id);
    setError("");
    try {
      const conversation = await conversationApi.create({
        scope: "SUBJECT",
        subject_id: id,
        title: name,
      });
      navigate(`${base}/conversations/${conversation.id}`);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Không tạo được hội thoại.",
      );
    } finally {
      setPending("");
    }
  }

  async function toggleEnrollment(subjectId: string, enrolled: boolean) {
    setEnrollPending(subjectId);
    setError("");
    try {
      if (enrolled) {
        await subjectApi.unenroll(subjectId);
      } else {
        await subjectApi.enroll(subjectId);
      }
      memberships.reload();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Không cập nhật được đăng ký học phần.",
      );
    } finally {
      setEnrollPending("");
    }
  }

  async function toggleLecturerSelfEnroll(
    subjectId: string,
    allowSelfEnroll: boolean,
  ) {
    setEnrollPending(subjectId);
    setError("");
    try {
      await subjectApi.updatePolicy(subjectId, {
        allow_self_enroll: !allowSelfEnroll,
      });
      memberships.reload();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Không cập nhật được chế độ tự đăng ký.",
      );
    } finally {
      setEnrollPending("");
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="DANH MỤC HỌC TẬP"
        title="Môn học"
        description="Khám phá tài liệu theo ngành, đăng ký lớp học phần và bắt đầu hỏi đáp trong phạm vi môn học."
      />
      {error && <ErrorNotice message={error} />}
      <div className="toolbar">
        <div className="flex flex-wrap items-end gap-3">
          <label className="filter-label">
            Ngành học
            <select
              value={majorId}
              onChange={(event) =>
                setParams(
                  event.target.value ? { major_id: event.target.value } : {},
                )
              }
            >
              <option value="">Tất cả ngành học</option>
              {majors.data?.map((major) => (
                <option key={major.id} value={major.id}>
                  {major.name}
                </option>
              ))}
            </select>
          </label>
          {role !== "ADMIN" && (
            <div
              className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] p-1 gap-1"
              role="tablist"
              aria-label="Bộ lọc môn học của tôi"
            >
              <button
                type="button"
                role="tab"
                aria-selected={viewFilter === "all"}
                onClick={() => setViewFilter("all")}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                  viewFilter === "all"
                    ? "bg-[var(--surface)] text-[var(--ink)] shadow-xs"
                    : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
                }`}
              >
                Tất cả ({subjects.data?.length ?? 0})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewFilter === "mine"}
                onClick={() => setViewFilter("mine")}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                  viewFilter === "mine"
                    ? "bg-[var(--surface)] text-[var(--ink)] shadow-xs"
                    : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
                }`}
              >
                {role === "LECTURER" ? "Môn phụ trách" : "Môn đã đăng ký"} (
                {mySubjectCount})
              </button>
            </div>
          )}
        </div>
        <span className="muted text-sm">
          {displayedSubjects.length} môn học
        </span>
      </div>
      {majors.error && (
        <ErrorNotice message={majors.error} retry={majors.reload} />
      )}
      <section className="panel">
        {subjects.loading ? (
          <Loading />
        ) : subjects.error ? (
          <ErrorNotice message={subjects.error} retry={subjects.reload} />
        ) : displayedSubjects.length ? (
          displayedSubjects.map((subject) => {
            const membership = membershipBySubject.get(subject.id);
            const restricted = membership?.restricted ?? false;
            const enrolled = membership?.enrolled ?? false;
            const isAssignedLecturer =
              membership?.is_assigned_lecturer ?? false;
            const canAccess = membership?.can_access_content ?? true;
            const lecturers = membership?.lecturers ?? [];

            return (
              <article className="subject-row" key={subject.id}>
                <div className="subject-icon">
                  <BookOpen size={20} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="eyebrow">{subject.code}</p>
                    {isAssignedLecturer && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent)]">
                        <UserCheck size={12} />
                        Giảng viên phụ trách
                      </span>
                    )}
                    {role === "STUDENT" && enrolled && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                        <CheckCircle2 size={12} />
                        Đã đăng ký
                      </span>
                    )}
                    {restricted ? (
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                          canAccess
                            ? "bg-[var(--surface-muted)] text-[var(--ink-muted)]"
                            : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                        }`}
                      >
                        <Lock size={11} />
                        {canAccess ? "Lớp học phần" : "Yêu cầu đăng ký lớp"}
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-full bg-[var(--surface-muted)] px-2 py-0.5 text-[11px] text-[var(--ink-muted)]">
                        Môn mở
                      </span>
                    )}
                  </div>
                  <h3 className="mt-1">{subject.name}</h3>
                  <p className="muted text-xs mt-1.5">
                    {majors.data?.find((major) => major.id === subject.major_id)
                      ?.name ?? "Ngành học"}
                    {subject.description && ` · ${subject.description}`}
                  </p>
                  {(lecturers.length > 0 ||
                    (membership?.student_count ?? 0) > 0) && (
                    <p className="muted text-xs mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                      {lecturers.length > 0 && (
                        <span>
                          GV:{" "}
                          <strong className="font-medium text-[var(--ink)]">
                            {lecturers.map((l) => l.full_name).join(", ")}
                          </strong>
                        </span>
                      )}
                      {(membership?.student_count ?? 0) > 0 && (
                        <span className="inline-flex items-center gap-1">
                          <Users size={12} />
                          {membership?.student_count} sinh viên đăng ký
                        </span>
                      )}
                    </p>
                  )}
                </div>
                <div className="row-actions">
                  {role === "STUDENT" && (
                    <Button
                      variant={enrolled ? "outline" : "primary"}
                      disabled={
                        enrollPending === subject.id ||
                        (!enrolled &&
                          restricted &&
                          membership?.allow_self_enroll === false)
                      }
                      onClick={() =>
                        void toggleEnrollment(subject.id, enrolled)
                      }
                      title={
                        !enrolled &&
                        restricted &&
                        membership?.allow_self_enroll === false
                          ? "Lớp học phần đã đóng tự đăng ký"
                          : undefined
                      }
                    >
                      {enrolled ? (
                        <>
                          <CheckCircle2 size={14} />
                          {enrollPending === subject.id
                            ? "Đang hủy…"
                            : "Hủy đăng ký"}
                        </>
                      ) : (
                        <>
                          <UserPlus size={14} />
                          {enrollPending === subject.id
                            ? "Đang đăng ký…"
                            : restricted &&
                                membership?.allow_self_enroll === false
                              ? "Đóng tự ĐK"
                              : "Đăng ký học phần"}
                        </>
                      )}
                    </Button>
                  )}
                  {role === "LECTURER" && isAssignedLecturer && (
                    <Button
                      variant="outline"
                      disabled={enrollPending === subject.id}
                      onClick={() =>
                        void toggleLecturerSelfEnroll(
                          subject.id,
                          membership?.allow_self_enroll ?? true,
                        )
                      }
                    >
                      {membership?.allow_self_enroll === false
                        ? "Mở tự ĐK"
                        : "Khóa tự ĐK"}
                    </Button>
                  )}
                  <Link
                    to={`${base}/documents?subject_id=${subject.id}`}
                    className={buttonClass("outline")}
                  >
                    Tài liệu
                  </Link>
                  <Button
                    onClick={() => void ask(subject.id, subject.name)}
                    disabled={!!pending || !canAccess}
                    title={
                      !canAccess
                        ? "Đăng ký học phần hoặc liên hệ giảng viên để mở hỏi đáp môn học này"
                        : undefined
                    }
                  >
                    {pending === subject.id
                      ? "Đang tạo…"
                      : !canAccess
                        ? "Cần đăng ký"
                        : "Hỏi đáp"}
                    <ArrowRight size={15} />
                  </Button>
                </div>
              </article>
            );
          })
        ) : (
          <EmptyState
            art="documents"
            title={
              viewFilter === "mine"
                ? role === "LECTURER"
                  ? "Chưa có môn phụ trách"
                  : "Chưa đăng ký môn học nào"
                : "Chưa có môn học"
            }
            description={
              viewFilter === "mine"
                ? "Chuyển sang tab Tất cả để khám phá và đăng ký các học phần trong ngành."
                : "Chọn ngành học khác hoặc đợi quản trị viên bổ sung danh mục."
            }
          />
        )}
      </section>
    </>
  );
}
