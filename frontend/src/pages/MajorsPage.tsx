import { useMemo, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { majorApi } from "../api/majorApi";
import { subjectApi } from "../api/subjectApi";
import type { Major, Subject } from "../types/domain";
import { useAsync } from "../hooks/useAsync";
import { PageHeader } from "../components/PageHeader";
import { MajorForm } from "../components/CatalogForms";
import { Button } from "../components/ui/Button";
import { ConfirmDialog } from "../components/ui/ConfirmDialog";
import { EmptyState, ErrorNotice, Loading } from "../components/ui/Feedback";
import { Book } from "./MajorsBrowserPage";
export function MajorsPage() {
  const majors = useAsync(() => majorApi.list());
  const subjects = useAsync(() =>
    typeof subjectApi?.list === "function"
      ? subjectApi.list().catch(() => [] as Subject[])
      : Promise.resolve([] as Subject[]),
  );
  const byMajor = useMemo(() => {
    const map = new Map<string, Subject[]>();
    for (const subject of subjects.data ?? [])
      map.set(subject.major_id, [
        ...(map.get(subject.major_id) ?? []),
        subject,
      ]);
    return map;
  }, [subjects.data]);
  const [editing, setEditing] = useState<Major | null | undefined>();
  const [deleting, setDeleting] = useState<Major | null>(null);
  return (
    <>
      <PageHeader
        eyebrow="QUẢN TRỊ DANH MỤC"
        title="Ngành học"
        description="Tổ chức các môn học theo ngành. Mã ngành không được trùng nhau."
        action={
          <Button onClick={() => setEditing(null)}>
            <Plus size={16} />
            Thêm ngành học
          </Button>
        }
      />
      {editing !== undefined && (
        <MajorForm
          key={editing?.id ?? "new"}
          initial={editing ?? undefined}
          onSaved={() => {
            setEditing(undefined);
            majors.reload();
          }}
          onCancel={() => setEditing(undefined)}
        />
      )}
      <section className="mj-admin">
        {majors.loading ? (
          <Loading />
        ) : majors.error ? (
          <ErrorNotice message={majors.error} retry={majors.reload} />
        ) : majors.data?.length ? (
          // Each major is a book on the shelf; edit and delete sit under it.
          <ul
            className="mj-shelf mj-shelf-admin"
            aria-label="Danh sách ngành học"
          >
            {majors.data.map((major, index) => (
              <Book
                key={major.id}
                major={major}
                subjects={byMajor.get(major.id) ?? []}
                index={Math.min(index, 8)}
                actions={
                  <div className="row-actions mj-actions">
                    <Button variant="outline" onClick={() => setEditing(major)}>
                      <Pencil size={14} />
                      Sửa
                    </Button>
                    <button
                      className="icon-button danger"
                      onClick={() => setDeleting(major)}
                      aria-label={`Xóa ngành ${major.name}`}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                }
              />
            ))}
          </ul>
        ) : (
          <EmptyState
            art="documents"
            title="Chưa có ngành học"
            description="Thêm ngành học đầu tiên trước khi tạo môn học."
          />
        )}
      </section>
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        title="Xóa ngành học?"
        description={`Xóa “${deleting?.name ?? ""}”. Nếu ngành đang có môn học, hệ thống sẽ từ chối để bảo toàn dữ liệu.`}
        confirmLabel="Xóa ngành học"
        onConfirm={async () => {
          if (deleting) {
            await majorApi.delete(deleting.id);
            majors.reload();
          }
        }}
      />
    </>
  );
}
