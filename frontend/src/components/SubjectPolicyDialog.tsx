import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useMemo, useState } from "react";
import { Lock, ShieldCheck, UserCheck, Users } from "lucide-react";
import { subjectApi } from "../api/subjectApi";
import { userApi } from "../api/userApi";
import type { Subject, SubjectMembership, User } from "../types/domain";
import { Button } from "./ui/Button";
import { ErrorNotice, Loading } from "./ui/Feedback";

export function SubjectPolicyDialog({
  subject,
  membership,
  open,
  onOpenChange,
  onSaved,
}: {
  subject: Subject | null;
  membership?: SubjectMembership;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const [accounts, setAccounts] = useState<User[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [restricted, setRestricted] = useState(false);
  const [allowSelfEnroll, setAllowSelfEnroll] = useState(true);
  const [lecturerIds, setLecturerIds] = useState<string[]>([]);
  const [studentIds, setStudentIds] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open || !subject) return;
    setRestricted(membership?.restricted ?? false);
    setAllowSelfEnroll(membership?.allow_self_enroll ?? true);
    setLecturerIds(membership?.lecturers.map((l) => l.id) ?? []);
    setStudentIds(membership?.student_ids ?? []);
    setQuery("");
    setError("");
    setLoadingUsers(true);
    userApi
      .list()
      .then((list) => setAccounts(list))
      .catch((err) =>
        setError(
          err instanceof Error
            ? err.message
            : "Không tải được danh sách tài khoản.",
        ),
      )
      .finally(() => setLoadingUsers(false));
  }, [open, subject, membership]);

  const lecturers = useMemo(
    () =>
      accounts.filter(
        (u) =>
          u.role === "LECTURER" &&
          u.is_active &&
          (!query.trim() ||
            u.full_name.toLowerCase().includes(query.trim().toLowerCase()) ||
            u.email.toLowerCase().includes(query.trim().toLowerCase())),
      ),
    [accounts, query],
  );

  const students = useMemo(
    () =>
      accounts.filter(
        (u) =>
          u.role === "STUDENT" &&
          u.is_active &&
          (!query.trim() ||
            u.full_name.toLowerCase().includes(query.trim().toLowerCase()) ||
            u.email.toLowerCase().includes(query.trim().toLowerCase())),
      ),
    [accounts, query],
  );

  function toggleId(list: string[], id: string, setter: (v: string[]) => void) {
    setter(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  }

  async function save() {
    if (!subject) return;
    setSaving(true);
    setError("");
    try {
      await subjectApi.updatePolicy(subject.id, {
        restricted,
        allow_self_enroll: allowSelfEnroll,
        lecturer_ids: lecturerIds,
        student_ids: studentIds,
      });
      onSaved();
      onOpenChange(false);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Không lưu được cấu hình phân quyền môn học.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!saving) onOpenChange(next);
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content
          className="dialog-content max-w-2xl"
          aria-modal="true"
        >
          <div className="flex items-start gap-3">
            <div className="subject-icon shrink-0">
              <ShieldCheck size={20} />
            </div>
            <div>
              <Dialog.Title className="text-lg font-semibold">
                Phân quyền lớp học phần · {subject?.code} — {subject?.name}
              </Dialog.Title>
              <Dialog.Description className="muted text-sm mt-0.5">
                Phân công giảng viên phụ trách và kiểm soát quyền truy cập tài
                liệu phạm vi Môn học (SUBJECT RBAC).
              </Dialog.Description>
            </div>
          </div>

          {error && <ErrorNotice message={error} />}

          <div className="grid gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-3.5">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                className="mt-1 h-4 w-4 accent-[var(--accent)]"
                checked={restricted}
                onChange={(e) => setRestricted(e.target.checked)}
              />
              <span className="text-sm">
                <strong className="font-semibold flex items-center gap-1.5 text-[var(--ink)]">
                  <Lock size={14} />
                  Kiểm soát theo đăng ký lớp học phần (SUBJECT RBAC)
                </strong>
                <span className="muted text-xs block mt-0.5">
                  Khi bật, chỉ giảng viên được phân công mới được tải tài liệu
                  phạm vi Môn học và chỉ sinh viên đã đăng ký lớp mới được xem,
                  hỏi đáp, tạo trắc nghiệm trên tài liệu môn này.
                </span>
              </span>
            </label>

            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                className="mt-1 h-4 w-4 accent-[var(--accent)]"
                checked={allowSelfEnroll}
                onChange={(e) => setAllowSelfEnroll(e.target.checked)}
              />
              <span className="text-sm">
                <strong className="font-semibold text-[var(--ink)]">
                  Cho phép sinh viên tự đăng ký học phần
                </strong>
                <span className="muted text-xs block mt-0.5">
                  Khi tắt, danh sách lớp được chốt cố định theo phân công của
                  quản trị viên hoặc giảng viên phụ trách.
                </span>
              </span>
            </label>
          </div>

          <div>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm giảng viên hoặc sinh viên theo tên, email…"
              aria-label="Tìm tài khoản phân quyền"
              className="w-full"
            />
          </div>

          {loadingUsers ? (
            <Loading label="Đang tải danh sách giảng viên và sinh viên…" />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-[var(--border)] p-3">
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)] flex items-center gap-1.5 mb-2">
                  <UserCheck size={14} />
                  Giảng viên phụ trách ({lecturerIds.length})
                </p>
                <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
                  {lecturers.length ? (
                    lecturers.map((lec) => (
                      <label
                        key={lec.id}
                        className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-[var(--surface-muted)] cursor-pointer text-sm"
                      >
                        <input
                          type="checkbox"
                          className="h-4 w-4 accent-[var(--accent)]"
                          checked={lecturerIds.includes(lec.id)}
                          onChange={() =>
                            toggleId(lecturerIds, lec.id, setLecturerIds)
                          }
                        />
                        <span className="min-w-0">
                          <span className="font-medium block truncate">
                            {lec.full_name}
                          </span>
                          <span className="muted text-xs block truncate">
                            {lec.email}
                          </span>
                        </span>
                      </label>
                    ))
                  ) : (
                    <p className="muted text-xs py-2">
                      Không có tài khoản giảng viên khớp tìm kiếm.
                    </p>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-[var(--border)] p-3">
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)] flex items-center gap-1.5 mb-2">
                  <Users size={14} />
                  Sinh viên lớp học phần ({studentIds.length})
                </p>
                <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
                  {students.length ? (
                    students.map((stu) => (
                      <label
                        key={stu.id}
                        className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-[var(--surface-muted)] cursor-pointer text-sm"
                      >
                        <input
                          type="checkbox"
                          className="h-4 w-4 accent-[var(--accent)]"
                          checked={studentIds.includes(stu.id)}
                          onChange={() =>
                            toggleId(studentIds, stu.id, setStudentIds)
                          }
                        />
                        <span className="min-w-0">
                          <span className="font-medium block truncate">
                            {stu.full_name}
                          </span>
                          <span className="muted text-xs block truncate">
                            {stu.email}
                          </span>
                        </span>
                      </label>
                    ))
                  ) : (
                    <p className="muted text-xs py-2">
                      Không có tài khoản sinh viên khớp tìm kiếm.
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <Dialog.Close asChild>
              <Button variant="outline" disabled={saving}>
                Hủy
              </Button>
            </Dialog.Close>
            <Button onClick={() => void save()} disabled={saving}>
              {saving ? "Đang lưu…" : "Lưu phân quyền"}
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
