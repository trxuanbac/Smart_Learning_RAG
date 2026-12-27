import { useMemo, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { majorApi } from "../api/majorApi";
import { subjectApi } from "../api/subjectApi";
import type { Major, Subject } from "../types/domain";
import { useAsync } from "../hooks/useAsync";
import { MajorForm } from "../components/CatalogForms";
import { SemanticSearchIcon } from "../components/icons/TopicIcons";
import { Button } from "../components/ui/Button";
import { ConfirmDialog } from "../components/ui/ConfirmDialog";
import { CountUp } from "../components/ui/CountUp";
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
  const [search, setSearch] = useState("");
  const [openedId, setOpenedId] = useState<string | null>(null);
  const [editing, setEditing] = useState<Major | null | undefined>();
  const [deleting, setDeleting] = useState<Major | null>(null);

  const filteredMajors = useMemo(() => {
    const list = majors.data ?? [];
    const needle = search.trim().toLocaleLowerCase("vi");
    if (!needle) return list;
    return list.filter((major) => {
      const majorSubjects = byMajor.get(major.id) ?? [];
      const haystack = [
        major.code,
        major.name,
        major.description ?? "",
        ...majorSubjects.flatMap((s) => [s.code, s.name]),
      ]
        .join(" ")
        .toLocaleLowerCase("vi");
      return haystack.includes(needle);
    });
  }, [majors.data, byMajor, search]);

  return (
    <div className="mj-page">
      <header className="subject-hero">
        <div className="subject-hero-text">
          <p className="eyebrow">QUẢN TRỊ DANH MỤC</p>
          <h1>
            <span className="subject-hl">Ngành học</span>
          </h1>
          <p className="subject-hero-lead">
            Tổ chức các môn học theo ngành. Mã ngành không được trùng nhau.
          </p>
        </div>
        <div className="mj-hero-side">
          <dl className="subject-tally">
            <div>
              <dt>Ngành học</dt>
              <dd>
                {majors.data ? <CountUp value={majors.data.length} /> : "–"}
              </dd>
            </div>
            <div>
              <dt>Môn học</dt>
              <dd>
                {subjects.data ? <CountUp value={subjects.data.length} /> : "–"}
              </dd>
            </div>
          </dl>
          <Button onClick={() => setEditing(null)}>
            <Plus size={16} aria-hidden="true" />
            Thêm ngành học
          </Button>
        </div>
      </header>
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
      {(majors.data?.length ?? 0) > 1 && (
        <div className="mj-toolbar">
          <div className="collection-search mj-search ti-host">
            <SemanticSearchIcon size={18} />
            <input
              type="search"
              className="search-input"
              aria-label="Tìm ngành học"
              placeholder="Tìm ngành hoặc môn học…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          {search.trim() && (
            <span className="muted text-xs">
              {`${filteredMajors.length}/${majors.data?.length ?? 0} ngành phù hợp`}
            </span>
          )}
        </div>
      )}
      <section className="mj-admin">
        {majors.loading ? (
          <Loading />
        ) : majors.error ? (
          <ErrorNotice message={majors.error} retry={majors.reload} />
        ) : filteredMajors.length ? (
          <ul
            className="mj-shelf mj-shelf-admin"
            aria-label="Danh sách ngành học"
          >
            {filteredMajors.map((major, index) => (
              <Book
                key={major.id}
                major={major}
                subjects={byMajor.get(major.id) ?? []}
                index={Math.min(index, 8)}
                opened={openedId === major.id}
                onToggle={() =>
                  setOpenedId((prev) => (prev === major.id ? null : major.id))
                }
                href={`/admin/subjects?major_id=${encodeURIComponent(major.id)}`}
                subjectHref={(subject) =>
                  `/admin/subjects?major_id=${encodeURIComponent(major.id)}&subject_id=${encodeURIComponent(subject.id)}`
                }
                actions={
                  <div className="row-actions mj-actions">
                    <Button variant="outline" onClick={() => setEditing(major)}>
                      <Pencil size={14} aria-hidden="true" />
                      Sửa
                    </Button>
                    <button
                      type="button"
                      className="icon-button danger"
                      onClick={() => setDeleting(major)}
                      aria-label={`Xóa ngành ${major.name}`}
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  </div>
                }
              />
            ))}
          </ul>
        ) : majors.data?.length ? (
          <EmptyState
            art="search"
            title="Không có ngành học phù hợp"
            description="Thử tìm theo mã ngành hoặc tên ngành khác."
          >
            <Button variant="outline" onClick={() => setSearch("")}>
              Xóa tìm kiếm
            </Button>
          </EmptyState>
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
    </div>
  );
}
