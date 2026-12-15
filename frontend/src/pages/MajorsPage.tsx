import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { majorApi } from "../api/majorApi";
import type { Major } from "../types/domain";
import { useAsync } from "../hooks/useAsync";
import { PageHeader } from "../components/PageHeader";
import { MajorForm } from "../components/CatalogForms";
import { Button } from "../components/ui/Button";
import { ConfirmDialog } from "../components/ui/ConfirmDialog";
import { EmptyState, ErrorNotice, Loading } from "../components/ui/Feedback";
export function MajorsPage() {
  const majors = useAsync(() => majorApi.list());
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
      <section className="panel">
        {majors.loading ? (
          <Loading />
        ) : majors.error ? (
          <ErrorNotice message={majors.error} retry={majors.reload} />
        ) : majors.data?.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Mã ngành</th>
                  <th>Tên ngành</th>
                  <th>Mô tả</th>
                  <th className="text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {majors.data.map((major) => (
                  <tr key={major.id}>
                    <td className="font-medium">{major.code}</td>
                    <td className="font-medium min-w-40">{major.name}</td>
                    <td className="muted max-w-96 break-words">
                      {major.description || "—"}
                    </td>
                    <td>
                      <div className="row-actions justify-end">
                        <Button
                          variant="ghost"
                          onClick={() => setEditing(major)}
                        >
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
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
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
