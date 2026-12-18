import { useEffect, useState, type FormEvent } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { PenLine, Plus, Trash2, UserPlus, X } from "lucide-react";
import {
  classGroupApi,
  type ClassGroup,
  type ClassGroupMember,
} from "../../api/learningApi";
import { useAsync } from "../../hooks/useAsync";
import { Button } from "../ui/Button";
import { ErrorNotice, SkeletonRows } from "../ui/Feedback";
import { ConfirmDialog } from "../ui/ConfirmDialog";
import { pushToast } from "../../utils/toastStore";

/** Sections of one subject: a study set can be assigned to one group. */
export function ClassGroupsPanel({
  subjectId,
  subjectCode,
  onChanged,
}: {
  subjectId: string;
  subjectCode: string;
  onChanged: () => void;
}) {
  const groups = useAsync(() => classGroupApi.list(subjectId), [subjectId]);
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<ClassGroup | null>(null);
  const [deleting, setDeleting] = useState<ClassGroup | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(
    null,
  );

  async function create(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    setCreating(true);
    setError("");
    try {
      const group = await classGroupApi.create(subjectId, name.trim());
      setName("");
      groups.reload();
      setEditing(group);
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : "Không tạo được nhóm lớp.",
      );
    } finally {
      setCreating(false);
    }
  }

  async function rename(event: FormEvent) {
    event.preventDefault();
    if (!renaming?.name.trim()) return;
    try {
      await classGroupApi.rename(renaming.id, renaming.name.trim());
      setRenaming(null);
      groups.reload();
      onChanged();
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : "Không đổi được tên nhóm.",
      );
    }
  }

  return (
    <section className="class-card class-groups" aria-labelledby="groups-title">
      <div className="class-card-head">
        <h2 id="groups-title">Nhóm lớp của môn {subjectCode}</h2>
      </div>
      <p className="muted text-sm">
        Chia học viên thành nhóm để giao bộ ôn tập riêng cho từng nhóm. Bộ ôn
        tập không chọn nhóm thì cả môn đều thấy.
      </p>
      <form className="group-create" onSubmit={(event) => void create(event)}>
        <input
          aria-label="Tên nhóm lớp mới"
          placeholder="Ví dụ: Nhóm 1 – sáng thứ Hai"
          maxLength={100}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <Button type="submit" disabled={creating || !name.trim()}>
          <Plus size={15} aria-hidden="true" /> Tạo nhóm
        </Button>
      </form>
      {error && <ErrorNotice message={error} />}
      {groups.error ? (
        <ErrorNotice message={groups.error} retry={groups.reload} />
      ) : groups.loading ? (
        <SkeletonRows rows={2} />
      ) : groups.data!.length === 0 ? (
        <p className="class-empty">Chưa có nhóm lớp nào.</p>
      ) : (
        <ul className="group-list">
          {groups.data!.map((group) => (
            <li key={group.id}>
              {renaming?.id === group.id ? (
                <form
                  className="group-create"
                  onSubmit={(event) => void rename(event)}
                >
                  <input
                    aria-label="Tên nhóm lớp"
                    maxLength={100}
                    value={renaming.name}
                    autoFocus
                    onChange={(event) =>
                      setRenaming({ id: group.id, name: event.target.value })
                    }
                  />
                  <Button type="submit">Lưu</Button>
                  <Button variant="ghost" onClick={() => setRenaming(null)}>
                    Hủy
                  </Button>
                </form>
              ) : (
                <>
                  <div className="set-main">
                    <strong>{group.name}</strong>
                    <span className="muted text-xs">
                      {`${group.member_count} học viên · ${group.study_set_count} bộ ôn tập`}
                    </span>
                  </div>
                  <div className="set-actions">
                    <Button variant="outline" onClick={() => setEditing(group)}>
                      <UserPlus size={14} aria-hidden="true" /> Học viên
                    </Button>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={`Đổi tên ${group.name}`}
                      onClick={() =>
                        setRenaming({ id: group.id, name: group.name })
                      }
                    >
                      <PenLine size={15} />
                    </button>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={`Xóa ${group.name}`}
                      onClick={() => setDeleting(group)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {editing && (
        <MembersDialog
          group={editing}
          subjectId={subjectId}
          onClose={(changed) => {
            setEditing(null);
            if (changed) {
              groups.reload();
              onChanged();
            }
          }}
        />
      )}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Xóa nhóm lớp?"
        description={`Bộ ôn tập đang giao cho “${deleting?.name ?? ""}” sẽ chuyển thành bộ của cả môn. Kết quả luyện tập vẫn được giữ.`}
        confirmLabel="Xóa nhóm"
        onConfirm={async () => {
          if (!deleting) return;
          await classGroupApi.remove(deleting.id);
          groups.reload();
          onChanged();
        }}
      />
    </section>
  );
}

function MembersDialog({
  group,
  subjectId,
  onClose,
}: {
  group: ClassGroup;
  subjectId: string;
  onClose: (changed: boolean) => void;
}) {
  const [members, setMembers] = useState<ClassGroupMember[]>(group.members);
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(query.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [query]);
  const candidates = useAsync(
    () => classGroupApi.candidates(subjectId, search || undefined),
    [subjectId, search],
  );
  const chosen = new Set(members.map((member) => member.id));
  const options = (candidates.data ?? []).filter(
    (candidate) => !chosen.has(candidate.id),
  );

  async function save() {
    setSaving(true);
    setError("");
    try {
      await classGroupApi.setMembers(
        group.id,
        members.map((member) => member.id),
      );
      pushToast({
        tone: "success",
        title: `Đã cập nhật ${members.length} học viên`,
        detail: group.name,
      });
      onClose(true);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Không lưu được danh sách học viên.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog.Root
      open
      onOpenChange={(open) => !open && !saving && onClose(false)}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog-content max-w-2xl members-dialog">
          <Dialog.Title className="text-lg font-semibold">
            {`Học viên · ${group.name}`}
          </Dialog.Title>
          <Dialog.Description className="muted text-sm">
            Chỉ thêm được tài khoản sinh viên đang hoạt động và được học môn
            này.
          </Dialog.Description>
          <div className="members-columns">
            <div>
              <h3 className="members-heading">{`Trong nhóm (${members.length})`}</h3>
              {members.length === 0 ? (
                <p className="muted text-sm">Chưa có học viên.</p>
              ) : (
                <ul className="members-list">
                  {members.map((member) => (
                    <li key={member.id}>
                      <span>
                        <strong>{member.full_name}</strong>
                        <span className="muted text-xs">{member.email}</span>
                      </span>
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={`Bỏ ${member.full_name} khỏi nhóm`}
                        onClick={() =>
                          setMembers(
                            members.filter((entry) => entry.id !== member.id),
                          )
                        }
                      >
                        <X size={15} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <h3 className="members-heading">Thêm học viên</h3>
              <input
                type="search"
                aria-label="Tìm học viên theo tên hoặc email"
                placeholder="Tên hoặc email (ít nhất 2 ký tự)"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              <p className="muted text-xs">
                {search
                  ? "Kết quả tìm kiếm"
                  : "Học viên đã đăng ký môn; gõ để tìm thêm."}
              </p>
              {candidates.error ? (
                <ErrorNotice message={candidates.error} />
              ) : candidates.loading ? (
                <SkeletonRows rows={2} />
              ) : options.length === 0 ? (
                <p className="muted text-sm">Không có học viên phù hợp.</p>
              ) : (
                <ul className="members-list">
                  {options.map((candidate) => (
                    <li key={candidate.id}>
                      <span>
                        <strong>{candidate.full_name}</strong>
                        <span className="muted text-xs">{candidate.email}</span>
                      </span>
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={`Thêm ${candidate.full_name} vào nhóm`}
                        onClick={() => setMembers([...members, candidate])}
                      >
                        <Plus size={15} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
          {error && <ErrorNotice message={error} />}
          <div className="dialog-actions">
            <Button
              variant="ghost"
              disabled={saving}
              onClick={() => onClose(false)}
            >
              Hủy
            </Button>
            <Button disabled={saving} onClick={() => void save()}>
              {saving ? "Đang lưu…" : "Lưu danh sách"}
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
