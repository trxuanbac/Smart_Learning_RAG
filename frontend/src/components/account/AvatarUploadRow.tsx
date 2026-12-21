import { useRef, useState, type DragEvent } from "react";
import { Camera, LoaderCircle, Trash2, Upload } from "lucide-react";
import { authApi } from "../../api/authApi";
import { useAuth } from "../../contexts/AuthContext";
import type { User } from "../../types/domain";
import { AvatarImageError, squareAvatar } from "../../utils/avatarImage";
import { tokenStore } from "../../utils/tokenStore";
import { Button } from "../ui/Button";
import { ErrorNotice } from "../ui/Feedback";
import { UserAvatar } from "./UserAvatar";

/**
 * Profile photo: pick or drop an image, it is cropped to a square and shrunk
 * in the browser, then uploaded; the photo can also be removed.
 */
export function AvatarUploadRow({ user }: { user: User }) {
  const { refreshUser } = useAuth();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<"upload" | "remove" | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [over, setOver] = useState(false);
  const hasPhoto = Boolean(user.avatar_updated_at);

  async function run(kind: "upload" | "remove", work: () => Promise<unknown>) {
    const session = tokenStore.get();
    setBusy(kind);
    setError("");
    setNotice("");
    try {
      await work();
      if (tokenStore.get() !== session) return;
      await refreshUser();
      setNotice(
        kind === "upload" ? "Đã cập nhật ảnh đại diện." : "Đã gỡ ảnh đại diện.",
      );
    } catch (failure) {
      setError(
        failure instanceof AvatarImageError || failure instanceof Error
          ? failure.message
          : "Không lưu được ảnh. Vui lòng thử lại.",
      );
    } finally {
      setBusy(null);
    }
  }

  function take(file: File | undefined) {
    if (!file || busy) return;
    void run("upload", async () =>
      authApi.uploadAvatar(await squareAvatar(file)),
    );
  }

  function drop(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    setOver(false);
    take(event.dataTransfer.files[0]);
  }

  return (
    <div className="settings-row avatar-row">
      <span className="settings-row-label">Ảnh đại diện</span>
      <div className="settings-row-content">
        <div className="avatar-editor">
          <button
            type="button"
            className="avatar-drop"
            data-over={over || undefined}
            data-busy={busy ? "" : undefined}
            aria-label={hasPhoto ? "Đổi ảnh đại diện" : "Tải ảnh đại diện lên"}
            disabled={busy !== null}
            onClick={() => input.current?.click()}
            onDragOver={(event) => {
              event.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={drop}
          >
            <UserAvatar user={user} className="avatar-drop-photo" />
            <span className="avatar-drop-badge" aria-hidden="true">
              {busy ? (
                <LoaderCircle size={15} className="avatar-spin" />
              ) : (
                <Camera size={15} />
              )}
            </span>
          </button>
          <div className="avatar-editor-side">
            <div className="account-actions">
              <Button
                variant="outline"
                disabled={busy !== null}
                onClick={() => input.current?.click()}
              >
                <Upload size={15} aria-hidden="true" />
                {busy === "upload"
                  ? "Đang tải lên…"
                  : hasPhoto
                    ? "Đổi ảnh"
                    : "Tải ảnh lên"}
              </Button>
              {hasPhoto && (
                <Button
                  variant="ghost"
                  disabled={busy !== null}
                  onClick={() => void run("remove", authApi.removeAvatar)}
                >
                  <Trash2 size={15} aria-hidden="true" />
                  {busy === "remove" ? "Đang gỡ…" : "Gỡ ảnh"}
                </Button>
              )}
            </div>
            <p className="account-help">
              JPG, PNG hoặc WebP. Ảnh được cắt vuông và thu nhỏ trước khi gửi;
              chỉ bạn nhìn thấy ảnh này.
            </p>
          </div>
          <input
            ref={input}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            tabIndex={-1}
            aria-label="Chọn tệp ảnh đại diện"
            onChange={(event) => {
              take(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
        </div>
        {notice && (
          <p role="status" className="account-success">
            {notice}
          </p>
        )}
        {error && <ErrorNotice message={error} />}
      </div>
    </div>
  );
}
