import { useCallback, useMemo, useState, type CSSProperties } from "react";
import { flushSync } from "react-dom";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowRight,
  BookOpen,
  ListChecks,
  Lock,
  Search,
  UserPlus,
} from "lucide-react";
import { majorApi } from "../api/majorApi";
import { subjectApi } from "../api/subjectApi";
import { conversationApi } from "../api/conversationApi";
import { studySetApi, teachingApi } from "../api/learningApi";
import type { SubjectMembership } from "../types/domain";
import { useAsync } from "../hooks/useAsync";
import { useAuth } from "../contexts/AuthContext";
import { roleHome } from "../utils/roles";
import { Button } from "../components/ui/Button";
import { CountUp } from "../components/ui/CountUp";
import { EmptyState, ErrorNotice } from "../components/ui/Feedback";
import { pendingSets } from "../utils/studentTasks";
import { toneOf } from "../utils/coverTone";
import "./covers.css";
import "./subjects.css";

// Filtering slides the notebooks into their new places instead of jumping,
// where the browser can animate it; elsewhere it simply updates.
function reflow(update: () => void) {
  const doc = document as Document & {
    startViewTransition?: (callback: () => void) => unknown;
  };
  if (
    !doc.startViewTransition ||
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  ) {
    update();
    return;
  }
  doc.startViewTransition(() => flushSync(update));
}

export function SubjectsPage() {
  const [params, setParams] = useSearchParams();
  const majorId = params.get("major_id") || "";
  const subjectId = params.get("subject_id") || "";
  const [viewFilter, setViewFilter] = useState<"all" | "mine">("all");
  const [query, setQuery] = useState("");
  // What the list is filtered by; it follows the box through a transition.
  const [filterText, setFilterText] = useState("");
  const [pending, setPending] = useState("");
  const [enrollPending, setEnrollPending] = useState("");
  // The subject just enrolled in gets its stamp pressed on, once.
  const [stamped, setStamped] = useState("");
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

  // A lecturer "teaches" a subject when assigned to it or when sharing
  // documents in it: the same rule as the overview's "Môn phụ trách".
  const teaching = useAsync(
    () =>
      role === "LECTURER" && typeof teachingApi?.subjects === "function"
        ? teachingApi.subjects().catch(() => [])
        : Promise.resolve([]),
    [role],
  );
  const teachingIds = useMemo(
    () => new Set((teaching.data ?? []).map((item) => item.subject_id)),
    [teaching.data],
  );

  const membershipBySubject = useMemo(() => {
    const map = new Map<string, SubjectMembership>();
    for (const item of memberships.data ?? []) {
      map.set(item.subject_id, item);
    }
    return map;
  }, [memberships.data]);

  const isMine = useCallback(
    (subjectId: string) => {
      const m = membershipBySubject.get(subjectId);
      return role === "LECTURER"
        ? !!m?.is_assigned_lecturer || teachingIds.has(subjectId)
        : !!m?.enrolled;
    },
    [membershipBySubject, role, teachingIds],
  );

  const mySubjectCount = useMemo(
    () => (subjects.data ?? []).filter((subject) => isMine(subject.id)).length,
    [subjects.data, isMine],
  );

  const focusedSubject = useMemo(
    () =>
      subjectId
        ? ((subjects.data ?? []).find((subject) => subject.id === subjectId) ??
          null)
        : null,
    [subjects.data, subjectId],
  );

  const displayedSubjects = useMemo(() => {
    const list = subjects.data ?? [];
    if (subjectId) {
      const match = list.filter((subject) => subject.id === subjectId);
      if (match.length > 0) return match;
    }
    const needle = filterText.trim().toLocaleLowerCase("vi");
    return list.filter((subject) => {
      if (viewFilter === "mine" && !isMine(subject.id)) return false;
      return (
        !needle ||
        `${subject.code} ${subject.name}`
          .toLocaleLowerCase("vi")
          .includes(needle)
      );
    });
  }, [subjects.data, subjectId, viewFilter, isMine, filterText]);

  const waitingTotal = displayedSubjects.reduce(
    (sum, subject) => sum + (openSets.get(subject.id) ?? 0),
    0,
  );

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
        setStamped(subjectId);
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
      <header className="subject-hero">
        <div className="subject-hero-text">
          <p className="eyebrow">Danh mục học tập</p>
          <h1>
            <span className="subject-hl">Môn học</span>
          </h1>
          <p className="subject-hero-lead">
            Khám phá tài liệu theo ngành, đăng ký lớp học phần và bắt đầu hỏi
            đáp trong phạm vi môn học.
          </p>
        </div>
        <dl className="subject-tally">
          <div>
            <dt>Môn học</dt>
            <dd>
              <CountUp value={displayedSubjects.length} />
            </dd>
          </div>
          {role !== "ADMIN" && (
            <div>
              <dt>
                {role === "LECTURER" ? "Môn phụ trách" : "Môn đã đăng ký"}
              </dt>
              <dd>
                <CountUp value={mySubjectCount} />
              </dd>
            </div>
          )}
          {role === "STUDENT" ? (
            <div data-hot={waitingTotal > 0 || undefined}>
              <dt>Bộ ôn tập chưa làm</dt>
              <dd>
                <CountUp value={waitingTotal} />
              </dd>
            </div>
          ) : (
            <div>
              <dt>Ngành học</dt>
              <dd>
                <CountUp value={majors.data?.length ?? 0} />
              </dd>
            </div>
          )}
        </dl>
      </header>
      {error && <ErrorNotice message={error} />}
      <div className="subject-filters">
        <div className="subject-majors" role="group" aria-label="Ngành học">
          <button
            type="button"
            className="subject-chip"
            aria-pressed={!majorId}
            onClick={() => setParams({})}
          >
            Tất cả ngành
          </button>
          {majors.data?.map((major) => (
            <button
              key={major.id}
              type="button"
              className="subject-chip"
              data-tone={toneOf(major.id)}
              aria-pressed={majorId === major.id && !focusedSubject}
              onClick={() => setParams({ major_id: major.id })}
            >
              <span className="subject-swatch" aria-hidden="true" />
              {major.name}
            </button>
          ))}
          {focusedSubject && (
            <button
              type="button"
              className="subject-chip"
              aria-pressed={true}
              aria-label={`Bỏ lọc môn ${focusedSubject.name}`}
              onClick={() => setParams(majorId ? { major_id: majorId } : {})}
            >
              {`${focusedSubject.code} · ${focusedSubject.name} ×`}
            </button>
          )}
        </div>
        <div className="subject-tabline">
          {role !== "ADMIN" && (
            <div
              className="subject-tabs"
              role="tablist"
              aria-label="Bộ lọc môn học của tôi"
            >
              <button
                type="button"
                role="tab"
                aria-selected={viewFilter === "all"}
                onClick={() => reflow(() => setViewFilter("all"))}
              >
                Tất cả <span>{subjects.data?.length ?? 0}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewFilter === "mine"}
                onClick={() => reflow(() => setViewFilter("mine"))}
              >
                {role === "LECTURER" ? "Môn phụ trách" : "Môn đã đăng ký"}{" "}
                <span>{mySubjectCount}</span>
              </button>
            </div>
          )}
          <div className="subject-search" role="search">
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(event) => {
                const next = event.target.value;
                if (subjectId) {
                  setParams(majorId ? { major_id: majorId } : {}, {
                    replace: true,
                  });
                }
                setQuery(next);
                reflow(() => setFilterText(next));
              }}
              placeholder="Tìm mã hoặc tên môn"
              aria-label="Tìm môn học"
            />
          </div>
        </div>
      </div>
      {majors.error && (
        <ErrorNotice message={majors.error} retry={majors.reload} />
      )}
      {subjects.loading && !subjects.data ? (
        <ul className="subject-grid" aria-hidden="true">
          {[0, 1, 2, 3].map((index) => (
            <li key={index} className="subject-entry subject-entry-ghost">
              <div className="nb">
                <div className="nb-cover">
                  <span className="skeleton subject-ghost-code" />
                  <div className="nb-label">
                    <span className="skeleton skeleton-line" />
                    <span className="skeleton skeleton-line" />
                    <span className="skeleton skeleton-line short" />
                  </div>
                </div>
              </div>
            </li>
          ))}
        </ul>
      ) : subjects.error ? (
        <ErrorNotice message={subjects.error} retry={subjects.reload} />
      ) : displayedSubjects.length ? (
        <ul className="subject-grid" aria-label="Danh sách môn học">
          {displayedSubjects.map((subject, index) => {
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
              <li
                key={subject.id}
                className="subject-entry"
                style={
                  {
                    "--i": Math.min(index, 8),
                    viewTransitionName: `subject-${subject.id}`,
                  } as CSSProperties
                }
              >
                <div className="nb" data-tone={toneOf(subject.major_id)}>
                  <div className="nb-page" aria-hidden="true" />
                  <div
                    className="nb-cover"
                    data-clickable="true"
                    data-locked={!canAccess || undefined}
                    role="link"
                    tabIndex={0}
                    aria-label={
                      canAccess
                        ? `Xem tài liệu môn ${subject.name}`
                        : `Cần đăng ký lớp ${subject.name} để xem tài liệu`
                    }
                    onClick={() => {
                      if (canAccess) {
                        navigate(
                          `${base}/documents?subject_id=${encodeURIComponent(subject.id)}`,
                        );
                      } else {
                        setError(
                          `Môn “${subject.name}” yêu cầu đăng ký lớp học phần trước khi xem danh sách tài liệu.`,
                        );
                      }
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        if (canAccess) {
                          navigate(
                            `${base}/documents?subject_id=${encodeURIComponent(subject.id)}`,
                          );
                        } else {
                          setError(
                            `Môn “${subject.name}” yêu cầu đăng ký lớp học phần trước khi xem danh sách tài liệu.`,
                          );
                        }
                      }
                    }}
                  >
                    <span className="nb-rings" aria-hidden="true" />
                    <div className="nb-top">
                      <span className="subject-code">{subject.code}</span>
                      <span className="nb-major">{majorName}</span>
                    </div>
                    <span className="nb-open-hint" aria-hidden="true">
                      <BookOpen size={12} />
                      {canAccess
                        ? "Bấm mở tài liệu →"
                        : "Đăng ký lớp để mở tài liệu"}
                    </span>
                    {role === "STUDENT" && enrolled ? (
                      <span
                        className="subject-status"
                        data-kind="enrolled"
                        data-fresh={stamped === subject.id || undefined}
                      >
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
                    <div className="nb-label">
                      <h3 className="nb-row">
                        <span className="nb-key" aria-hidden="true">
                          Môn
                        </span>
                        <span className="nb-value">{subject.name}</span>
                      </h3>
                      <p className="nb-row">
                        <span className="nb-key">GV</span>
                        <span className="nb-value">
                          {lecturers.length > 0 ? (
                            <strong>
                              {lecturers.map((l) => l.full_name).join(", ")}
                            </strong>
                          ) : (
                            <span className="nb-blank">Chưa phân công</span>
                          )}
                        </span>
                      </p>
                      <p className="nb-row">
                        <span className="nb-key">Lớp</span>
                        <span className="nb-value">
                          {students > 0
                            ? `${students} sinh viên đăng ký`
                            : "Chưa có sinh viên"}
                          {isAssignedLecturer && (
                            <span className="subject-lead">
                              Giảng viên phụ trách
                            </span>
                          )}
                        </span>
                      </p>
                      {subject.description && (
                        <p className="subject-desc">{subject.description}</p>
                      )}
                      {role === "STUDENT" && !canAccess && (
                        <p className="subject-note">
                          Cần đăng ký để xem tài liệu và hỏi đáp.
                        </p>
                      )}
                    </div>
                  </div>
                  {waiting > 0 && (
                    <Link className="subject-todo" to={`${base}/study`}>
                      <ListChecks size={14} aria-hidden="true" />
                      <span>{`${waiting} bộ ôn tập chưa làm`}</span>
                    </Link>
                  )}
                </div>
                <div className="subject-actions">
                  <Button
                    className="subject-ask"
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
                    to={`${base}/documents?subject_id=${encodeURIComponent(subject.id)}`}
                    className="subject-docs-link"
                  >
                    <BookOpen size={14} aria-hidden="true" />
                    Tài liệu
                  </Link>
                  {role === "STUDENT" && (
                    <button
                      type="button"
                      className="subject-link subject-enroll"
                      // A restricted subject needs this before anything
                      // else works, so there it carries the weight.
                      data-needed={(!enrolled && !canAccess) || undefined}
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
                              : restricted
                                ? "Đăng ký học phần"
                                : "Tham gia lớp"}
                        </>
                      )}
                    </button>
                  )}
                  {role === "LECTURER" && isAssignedLecturer && (
                    <button
                      type="button"
                      className="subject-link subject-enroll"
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
                    </button>
                  )}
                </div>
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
