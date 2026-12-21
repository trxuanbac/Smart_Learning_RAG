import { useMemo, useState } from "react";
import { Lock, Pencil, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { majorApi } from "../api/majorApi";
import { subjectApi } from "../api/subjectApi";
import type { Subject, SubjectMembership } from "../types/domain";
import { useAsync } from "../hooks/useAsync";
import { PageHeader } from "../components/PageHeader";
import { SubjectForm } from "../components/CatalogForms";
import { SubjectPolicyDialog } from "../components/SubjectPolicyDialog";
import { Button } from "../components/ui/Button";
import { ConfirmDialog } from "../components/ui/ConfirmDialog";
import { EmptyState, ErrorNotice, Loading } from "../components/ui/Feedback";
import { toneOf } from "../utils/coverTone";
import "./covers.css";
import "./ledger-3d.css";
import { PaperSelect } from "../components/ui/PaperSelect";

export function SubjectManagementPage() {
  const [majorId, setMajorId] = useState("");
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

  return (
    <>
      <PageHeader
        eyebrow="QUẢN TRỊ DANH MỤC"
        title="Môn học"
        description="Quản lý danh mục môn học theo ngành, phân công giảng viên phụ trách và kiểm soát đăng ký lớp học phần."
        action={
          <Button
            onClick={() => setEditing(null)}
            disabled={!majors.data?.length}
          >
            <Plus size={16} />
            Thêm môn học
          </Button>
        }
      />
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
      <div className="toolbar">
        <label className="filter-label">
          Ngành học
          <PaperSelect
            value={majorId}
            onChange={(event) => setMajorId(event.target.value)}
          >
            <option value="">Tất cả ngành học</option>
            {majors.data?.map((major) => (
              <option key={major.id} value={major.id}>
                {major.name}
              </option>
            ))}
          </PaperSelect>
        </label>
      </div>
      {majors.error && (
        <ErrorNotice message={majors.error} retry={majors.reload} />
      )}
      <section className="panel">
        {subjects.loading ? (
          <Loading />
        ) : subjects.error ? (
          <ErrorNotice message={subjects.error} retry={subjects.reload} />
        ) : subjects.data?.length ? (
          <div className="table-scroll">
            <table className="ledger-3d">
              <thead>
                <tr>
                  <th>Mã môn</th>
                  <th>Tên môn học</th>
                  <th>Ngành học</th>
                  <th>Lớp học phần & Giảng viên</th>
                  <th className="text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {subjects.data.map((subject) => {
                  const m = membershipBySubject.get(subject.id);
                  return (
                    <tr
                      key={subject.id}
                      className="ledger-row"
                      data-tone={toneOf(subject.major_id)}
                    >
                      <td className="font-medium">{subject.code}</td>
                      <td className="font-medium min-w-48">
                        {subject.name}
                        <p className="muted text-xs mt-1 max-w-80 break-words">
                          {subject.description}
                        </p>
                      </td>
                      <td className="muted">
                        {majors.data?.find(
                          (major) => major.id === subject.major_id,
                        )?.name ?? "—"}
                      </td>
                      <td>
                        <div className="flex flex-col gap-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {m?.restricted ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                                <Lock size={11} />
                                Kiểm soát lớp
                              </span>
                            ) : (
                              <span className="inline-flex items-center rounded-full bg-[var(--surface-muted)] px-2 py-0.5 text-[11px] text-[var(--ink-muted)]">
                                Môn mở
                              </span>
                            )}
                            <span className="muted text-xs">
                              {m?.student_count ?? 0} SV
                            </span>
                          </div>
                          <span className="muted text-xs">
                            {m?.lecturers.length
                              ? `GV: ${m.lecturers.map((l) => l.full_name).join(", ")}`
                              : "Chưa phân công GV"}
                          </span>
                        </div>
                      </td>
                      <td>
                        <div className="row-actions justify-end">
                          <Button
                            variant="outline"
                            onClick={() => setPolicySubject(subject)}
                          >
                            <ShieldCheck size={14} />
                            Phân quyền
                          </Button>
                          <Button
                            variant="ghost"
                            onClick={() => setEditing(subject)}
                          >
                            <Pencil size={14} />
                            Sửa
                          </Button>
                          <button
                            className="icon-button danger"
                            onClick={() => setDeleting(subject)}
                            aria-label={`Xóa môn ${subject.name}`}
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            art="documents"
            title="Chưa có môn học"
            description="Tạo ngành học rồi thêm các môn học thuộc ngành tương ứng."
          />
        )}
      </section>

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
    </>
  );
}
