import { useMemo, useState, type CSSProperties } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  BookOpen,
  GraduationCap,
  Lock,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Users,
} from "lucide-react";
import { majorApi } from "../api/majorApi";
import { subjectApi } from "../api/subjectApi";
import type { Subject, SubjectMembership } from "../types/domain";
import { useAsync } from "../hooks/useAsync";
import { SubjectForm } from "../components/CatalogForms";
import { SubjectPolicyDialog } from "../components/SubjectPolicyDialog";
import { Button } from "../components/ui/Button";
import { ConfirmDialog } from "../components/ui/ConfirmDialog";
import { CountUp } from "../components/ui/CountUp";
import { EmptyState, ErrorNotice, Loading } from "../components/ui/Feedback";
import { toneOf } from "../utils/coverTone";
import "./covers.css";
import "./subjects.css";
import "./subject-admin.css";

export function SubjectManagementPage() {
  const [params, setParams] = useSearchParams();
  const majorId = params.get("major_id") || "";
  const subjectId = params.get("subject_id") || "";
  const [query, setQuery] = useState("");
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
  const [editing, setEditing] = useState<Subject | null | undefined>();
  const [policySubject, setPolicySubject] = useState<Subject | null>(null);
  const [deleting, setDeleting] = useState<Subject | null>(null);

  const membershipBySubject = useMemo(() => {
    const map = new Map<string, SubjectMembership>();
    for (const item of memberships.data ?? []) {
      map.set(item.subject_id, item);
    }
    return map;
  }, [memberships.data]);

  const majorName = (id: string) =>
    majors.data?.find((major) => major.id === id)?.name ?? "—";
  const all = subjects.data ?? [];
  const focusedSubject = subjectId
    ? (all.find((subject) => subject.id === subjectId) ?? null)
    : null;
  const needle = query.trim().toLocaleLowerCase("vi");
  const shown = focusedSubject
    ? [focusedSubject]
    : needle
      ? all.filter((subject) =>
          `${subject.code} ${subject.name}`
            .toLocaleLowerCase("vi")
            .includes(needle),
        )
      : all;
  const staffed = all.filter(
    (subject) => membershipBySubject.get(subject.id)?.lecturers.length,
  ).length;
  const controlled = all.filter(
    (subject) => membershipBySubject.get(subject.id)?.restricted,
  ).length;

  return (
    <div className="sm-page">
      <header className="subject-hero">
        <div className="subject-hero-text">
          <p className="eyebrow">QUẢN TRỊ DANH MỤC</p>
          <h1>
            <span className="subject-hl">Môn học</span>
          </h1>
          <p className="subject-hero-lead">
            Quản lý danh mục môn học theo ngành, phân công giảng viên phụ trách
            và kiểm soát đăng ký lớp học phần.
          </p>
        </div>
        <div className="sm-hero-side">
          <dl className="subject-tally">
            <div>
              <dt>Môn học</dt>
              <dd>{subjects.data ? <CountUp value={all.length} /> : "–"}</dd>
            </div>
            <div data-hot={all.length > staffed || undefined}>
              <dt>Có giảng viên</dt>
              <dd>
                {subjects.data ? (
                  <>
                    <CountUp value={staffed} />/{all.length}
                  </>
                ) : (
                  "–"
                )}
              </dd>
            </div>
            <div>
              <dt>Kiểm soát lớp</dt>
              <dd>{subjects.data ? <CountUp value={controlled} /> : "–"}</dd>
            </div>
          </dl>
          <Button
            onClick={() => setEditing(null)}
            disabled={!majors.data?.length}
          >
            <Plus size={16} />
            Thêm môn học
          </Button>
        </div>
      </header>
      {editing !== undefined && (
        <SubjectForm
          key={editing?.id ?? "new"}
          initial={editing ?? undefined}
          majors={majors.data ?? []}
          onSaved={() => {
            setEditing(undefined);
            subjects.reload();
            memberships.reload();
          }}
          onCancel={() => setEditing(undefined)}
        />
      )}
      <div className="sm-filters">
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
        <label className="sm-search">
          <Search size={16} aria-hidden="true" />
          <span className="sr-only">Tìm môn học</span>
          <input
            type="search"
            value={query}
            maxLength={100}
            placeholder="Tìm mã hoặc tên môn"
            onChange={(event) => {
              if (subjectId) {
                setParams(majorId ? { major_id: majorId } : {}, {
                  replace: true,
                });
              }
              setQuery(event.target.value);
            }}
          />
        </label>
      </div>
      {majors.error && (
        <ErrorNotice message={majors.error} retry={majors.reload} />
      )}
      {subjects.loading ? (
        <Loading />
      ) : subjects.error ? (
        <ErrorNotice message={subjects.error} retry={subjects.reload} />
      ) : shown.length ? (
        <ul className="sm-list" aria-label="Danh sách môn học">
          {shown.map((subject, index) => {
            const m = membershipBySubject.get(subject.id);
            const lecturers = m?.lecturers ?? [];
            return (
              <li
                key={subject.id}
                className="sm-card"
                data-tone={toneOf(subject.major_id)}
                style={{ "--i": index } as CSSProperties}
              >
                <div className="sm-cover" aria-hidden="true">
                  <span className="sm-code">{subject.code}</span>
                </div>
                <div className="sm-body">
                  <p className="sm-major">{majorName(subject.major_id)}</p>
                  <h2 className="sm-name">
                    <span className="sr-only">{subject.code} · </span>
                    {subject.name}
                  </h2>
                  {subject.description && (
                    <p className="sm-desc">{subject.description}</p>
                  )}
                  <ul className="sm-meta" aria-label="Lớp học phần">
                    <li data-kind={m?.restricted ? "lock" : "open"}>
                      {m?.restricted ? (
                        <>
                          <Lock size={12} aria-hidden="true" />
                          Kiểm soát lớp
                        </>
                      ) : (
                        "Môn mở"
                      )}
                    </li>
                    <li>
                      <Users size={12} aria-hidden="true" />
                      {m?.student_count ?? 0} sinh viên
                    </li>
                    <li data-kind={lecturers.length ? "staff" : "warn"}>
                      <GraduationCap size={12} aria-hidden="true" />
                      {lecturers.length
                        ? `GV: ${lecturers.map((l) => l.full_name).join(", ")}`
                        : "Chưa phân công GV"}
                    </li>
                  </ul>
                </div>
                <div className="sm-actions">
                  <Link
                    className="button button-outline"
                    to={`/admin/documents?subject_id=${encodeURIComponent(subject.id)}`}
                  >
                    <BookOpen size={14} aria-hidden="true" />
                    Tài liệu
                  </Link>
                  <Button
                    variant="outline"
                    onClick={() => setPolicySubject(subject)}
                  >
                    <ShieldCheck size={14} />
                    Phân quyền
                  </Button>
                  <Button variant="ghost" onClick={() => setEditing(subject)}>
                    <Pencil size={14} />
                    Sửa
                  </Button>
                  <button
                    type="button"
                    className="icon-button danger"
                    onClick={() => setDeleting(subject)}
                    aria-label={`Xóa môn ${subject.name}`}
                    title="Xóa môn học"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      ) : all.length ? (
        <EmptyState
          art="search"
          title="Không có môn khớp"
          description="Thử mã hoặc tên môn khác, hoặc chọn Tất cả ngành."
        />
      ) : (
        <EmptyState
          art="documents"
          title="Chưa có môn học"
          description="Tạo ngành học rồi thêm các môn học thuộc ngành tương ứng."
        />
      )}

      <SubjectPolicyDialog
        subject={policySubject}
        membership={
          policySubject ? membershipBySubject.get(policySubject.id) : undefined
        }
        open={!!policySubject}
        onOpenChange={(open) => {
          if (!open) setPolicySubject(null);
        }}
        onSaved={() => memberships.reload()}
      />

      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        title="Xóa môn học?"
        description={`Xóa “${deleting?.name ?? ""}”. Môn có tài liệu hoặc hội thoại liên quan sẽ được bảo vệ bởi ràng buộc database.`}
        confirmLabel="Xóa môn học"
        onConfirm={async () => {
          if (deleting) {
            await subjectApi.delete(deleting.id);
            subjects.reload();
            memberships.reload();
          }
        }}
      />
    </div>
  );
}
