import { useEffect, useRef, useState, type FormEvent } from "react";
import { Pencil } from "lucide-react";
import { authApi } from "../../api/authApi";
import { useAuth } from "../../contexts/AuthContext";
import type { User } from "../../types/domain";
import { roleLabel } from "../../utils/roles";
import { Button, buttonClass } from "../ui/Button";
import { tokenStore } from "../../utils/tokenStore";
import { ErrorNotice } from "../ui/Feedback";
import { MemberCard } from "./MemberCard";
import { UserAvatar } from "./UserAvatar";
import { AvatarUploadRow } from "./AvatarUploadRow";

/** Readable identity rows with an explicit, reversible display-name editor. */
export function AccountProfilePanel({ user }: { user: User }) {
  const { refreshUser } = useAuth();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(user.full_name);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const editButton = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  useEffect(() => {
    if (wasEditing.current && !editing) editButton.current?.focus();
    wasEditing.current = editing;
  }, [editing]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !name.trim() || name.trim() === user.full_name) return;
    const initiatingSession = tokenStore.get();
    setPending(true);
    setError("");
    setSaved(false);
    try {
      const updated = await authApi.updateProfile(name.trim());
      if (tokenStore.get() !== initiatingSession) return;
      await refreshUser();
      if (tokenStore.get() !== initiatingSession) return;
      setName(updated.full_name);
      setEditing(false);
      setSaved(true);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Không lưu được hồ sơ. Vui lòng thử lại.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="settings-section">
      <header className="settings-section-header">
        <h2>Hồ sơ cá nhân</h2>
        <p>Thông tin của bạn trong không gian học tập.</p>
      </header>
      <MemberCard user={user} />
      {saved && (
        <p role="status" className="account-success">
          Đã cập nhật hồ sơ.
        </p>
      )}
      {error && <ErrorNotice message={error} />}
      <AvatarUploadRow user={user} />
      <div className="settings-row">
        <span className="settings-row-label">Tên hiển thị</span>
        <div className="settings-row-content">
          {editing ? (
            <form
              className="account-form settings-name-editor"
              aria-label="Cập nhật hồ sơ"
              onSubmit={save}
            >
              <fieldset disabled={pending}>
                <label>
                  Họ và tên
                  <input
                    name="full_name"
                    autoComplete="name"
                    required
                    maxLength={200}
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    autoFocus
                  />
                </label>
                <div className="account-actions">
                  <Button
                    type="submit"
                    disabled={
                      pending || !name.trim() || name.trim() === user.full_name
                    }
                  >
                    {pending ? "Đang lưu…" : "Lưu thay đổi"}
                  </Button>
                  <Button
                    variant="ghost"
                    disabled={pending}
                    onClick={() => {
                      setName(user.full_name);
                      setError("");
                      setEditing(false);
                    }}
                  >
                    Hủy
                  </Button>
                </div>
              </fieldset>
            </form>
          ) : (
            <div className="settings-row-inline">
              <div className="settings-profile-identity">
                <UserAvatar user={user} className="settings-avatar" />
                <p className="settings-row-value">{user.full_name}</p>
              </div>
              <button
                type="button"
                ref={editButton}
                className={buttonClass("ghost")}
                aria-label="Chỉnh sửa tên"
                onClick={() => {
                  setName(user.full_name);
                  setError("");
                  setSaved(false);
                  setEditing(true);
                }}
              >
                <Pencil size={15} aria-hidden="true" />
                Chỉnh sửa
              </button>
            </div>
          )}
        </div>
      </div>
      <div className="settings-row">
        <span className="settings-row-label">Email</span>
        <div className="settings-row-content">
          <p className="settings-row-value">{user.email}</p>
          <p className="account-help">Địa chỉ dùng để đăng nhập.</p>
        </div>
      </div>
      <div className="settings-row">
        <span className="settings-row-label">Vai trò</span>
        <div className="settings-row-content">
          <p className="settings-row-value">{roleLabel[user.role]}</p>
          <p className="account-help">Do quản trị viên quản lý.</p>
        </div>
      </div>
    </div>
  );
}
