import { useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  BookOpen,
  ArrowRight,
  CheckCircle2,
  ListChecks,
  Lock,
  Search,
  UserCheck,
  UserPlus,
  Users,
} from "lucide-react";
import { majorApi } from "../api/majorApi";
import { subjectApi } from "../api/subjectApi";
import { conversationApi } from "../api/conversationApi";
import { studySetApi } from "../api/learningApi";
import type { SubjectMembership } from "../types/domain";
import { useAsync } from "../hooks/useAsync";
import { useAuth } from "../contexts/AuthContext";
import { roleHome } from "../utils/roles";
import { PageHeader } from "../components/PageHeader";
import { Button, buttonClass } from "../components/ui/Button";
import { EmptyState, ErrorNotice } from "../components/ui/Feedback";
import { pendingSets } from "../utils/studentTasks";
import "./subjects.css";

/** Each subject keeps one cover colour, picked from its code. */
const TONES = 5;
function toneOf(code: string) {
  let hash = 0;
  for (const char of code) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return hash % TONES;
}

export function SubjectsPage() {
  const [params, setParams] = useSearchParams();
  const majorId = params.get("major_id") || "";
  const [viewFilter, setViewFilter] = useState<"all" | "mine">("all");
  const [query, setQuery] = useState("");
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

  // Students see how many shared sets wait in each subject.
  const studySets = useAsync(
    () =>
      role === "STUDENT"
        ? studySetApi.list().catch(() => [])
        : Promise.resolve([]),
    [role],
  );
  const openSets = useMemo(() => {
    const counts = new Map<string, number>();
    for (const set of pendingSets(studySets.data ?? []))
      counts.set(set.subject_id, (counts.get(set.subject_id) ?? 0) + 1);
    return counts;
  }, [studySets.data]);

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
    const needle = query.trim().toLocaleLowerCase("vi");
    return (subjects.data ?? []).filter((subject) => {
      if (viewFilter === "mine") {
        const m = membershipBySubject.get(subject.id);
        if (!(role === "LECTURER" ? m?.is_assigned_lecturer : m?.enrolled))
          return false;
      }
      return (
        !needle ||
        `${subject.code} ${subject.name}`
          .toLocaleLowerCase("vi")
          .includes(needle)
      );
    });
  }, [subjects.data, viewFilter, membershipBySubject, role, query]);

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
              className="segmented"
              role="tablist"
              aria-label="Bộ lọc môn học của tôi"
            >
              <button
                type="button"
                role="tab"
                aria-selected={viewFilter === "all"}
                onClick={() => setViewFilter("all")}
                className={viewFilter === "all" ? "selected" : ""}
              >
                Tất cả ({subjects.data?.length ?? 0})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewFilter === "mine"}
                onClick={() => setViewFilter("mine")}
                className={viewFilter === "mine" ? "selected" : ""}
              >
                {role === "LECTURER" ? "Môn phụ trách" : "Môn đã đăng ký"} (
                {mySubjectCount})
              </button>
            </div>
          )}
          <div className="subject-search" role="search">
            <Search size={15} aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Tìm mã hoặc tên môn"
              aria-label="Tìm môn học"
            />
          </div>
        </div>
        <span className="muted text-sm">
          {displayedSubjects.length} môn học
        </span>
      </div>
      {majors.error && (
        <ErrorNotice message={majors.error} retry={majors.reload} />
      )}
      {subjects.loading && !subjects.data ? (
        <ul className="subject-grid" aria-hidden="true">
          {[0, 1, 2].map((index) => (
            <li key={index} className="subject-card subject-card-ghost">
              <span className="skeleton subject-ghost-band" />
              <span className="skeleton skeleton-line" />
              <span className="skeleton skeleton-line short" />
            </li>
          ))}
        </ul>
      ) : subjects.error ? (
        <ErrorNotice message={subjects.error} retry={subjects.reload} />
      ) : displayedSubjects.length ? (
        <ul className="subject-grid" aria-label="Danh sách môn học">
          {displayedSubjects.map((subject) => {
            const membership = membershipBySubject.get(subject.id);
            const restricted = membership?.restricted ?? false;
            const enrolled = membership?.enrolled ?? false;
            const isAssignedLecturer =
              membership?.is_assigned_lecturer ?? false;
            const canAccess = membership?.can_access_content ?? true;
            const lecturers = membership?.lecturers ?? [];
            const students = membership?.student_count ?? 0;
            const closed =
              !enrolled &&
              restricted &&
              membership?.allow_self_enroll === false;
            const waiting = openSets.get(subject.id) ?? 0;
            const majorName =
              majors.data?.find((major) => major.id === subject.major_id)
                ?.name ?? "Ngành học";

            return (
              <li key={subject.id}>
                <article
                  className="subject-card"
                  data-tone={toneOf(subject.code)}
                >
                  <header className="subject-band">
                    <span className="subject-code">{subject.code}</span>
                    {role === "STUDENT" && enrolled ? (
                      <span className="subject-status" data-kind="enrolled">
                        <CheckCircle2 size={12} aria-hidden="true" />
                        Đã đăng ký
                      </span>
                    ) : restricted ? (
                      <span
                        className="subject-status"
                        data-kind={canAccess ? "class" : "locked"}
                      >
                        <Lock size={11} aria-hidden="true" />
                        {canAccess ? "Lớp học phần" : "Yêu cầu đăng ký lớp"}
                      </span>
                    ) : (
                      <span className="subject-status">Môn mở</span>
                    )}
                    <BookOpen
                      className="subject-glyph"
                      size={22}
                      aria-hidden="true"
                    />
                  </header>
                  <div className="subject-body">
                    {isAssignedLecturer && (
                      <span className="subject-status" data-kind="lead">
                        <UserCheck size={12} aria-hidden="true" />
                        Giảng viên phụ trách
                      </span>
                    )}
                    <h3>{subject.name}</h3>
                    <p className="subject-major">{majorName}</p>
                    {subject.description && (
                      <p className="subject-desc">{subject.description}</p>
                    )}
                    {(lecturers.length > 0 || students > 0 || waiting > 0) && (
                      <ul className="subject-meta">
                        {lecturers.length > 0 && (
                          <li>
                            <UserCheck size={13} aria-hidden="true" />
                            <strong>
                              {lecturers.map((l) => l.full_name).join(", ")}
                            </strong>
                          </li>
                        )}
                        {students > 0 && (
                          <li>
                            <Users size={13} aria-hidden="true" />
                            {`${students} sinh viên đăng ký`}
                          </li>
                        )}
                        {waiting > 0 && (
                          <li data-open>
                            <ListChecks size={13} aria-hidden="true" />
                            <Link to={`${base}/study`}>
                              {`${waiting} bộ ôn tập chưa làm`}
                            </Link>
                          </li>
                        )}
                      </ul>
                    )}
                  </div>
                  <footer className="subject-actions">
                    <Button
                      variant={canAccess ? "primary" : "outline"}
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
                      <ArrowRight size={15} aria-hidden="true" />
                    </Button>
                    <Link
                      to={`${base}/documents?subject_id=${subject.id}`}
                      className={buttonClass("outline")}
                    >
                      Tài liệu
                    </Link>
                    {role === "STUDENT" && (
                      <Button
                        className="subject-enroll"
                        // The filled button is enrolling only when the
                        // subject cannot be asked about without it.
                        variant={
                          enrolled ? "ghost" : canAccess ? "outline" : "primary"
                        }
                        disabled={enrollPending === subject.id || closed}
                        onClick={() =>
                          void toggleEnrollment(subject.id, enrolled)
                        }
                        title={
                          closed ? "Lớp học phần đã đóng tự đăng ký" : undefined
                        }
                      >
                        {enrolled ? (
                          enrollPending === subject.id ? (
                            "Đang hủy…"
                          ) : (
                            "Hủy đăng ký"
                          )
                        ) : (
                          <>
                            <UserPlus size={14} aria-hidden="true" />
                            {enrollPending === subject.id
                              ? "Đang đăng ký…"
                              : closed
                                ? "Đóng tự ĐK"
                                : "Đăng ký học phần"}
                          </>
                        )}
                      </Button>
                    )}
                    {role === "LECTURER" && isAssignedLecturer && (
                      <Button
                        className="subject-enroll"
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
                  </footer>
                </article>
              </li>
            );
          })}
        </ul>
      ) : (
        <section className="panel">
          <EmptyState
            art="documents"
            title={
              query.trim()
                ? "Không có môn học khớp"
                : viewFilter === "mine"
                  ? role === "LECTURER"
                    ? "Chưa có môn phụ trách"
                    : "Chưa đăng ký môn học nào"
                  : "Chưa có môn học"
            }
            description={
              query.trim()
                ? "Thử tìm theo mã môn hoặc một phần tên môn."
                : viewFilter === "mine"
                  ? "Chuyển sang tab Tất cả để khám phá và đăng ký các học phần trong ngành."
                  : "Chọn ngành học khác hoặc đợi quản trị viên bổ sung danh mục."
            }
          />
        </section>
      )}
    </>
  );
}
