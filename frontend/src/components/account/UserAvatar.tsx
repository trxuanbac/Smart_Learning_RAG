import { useEffect, useState } from "react";
import { authApi } from "../../api/authApi";
import type { User } from "../../types/domain";

/** One object URL per uploaded version, shared by every avatar on screen. */
const urls = new Map<string, Promise<string | null>>();

type AvatarOwner = Pick<User, "full_name"> &
  Partial<Pick<User, "id" | "avatar_updated_at">>;

function keyOf(user: AvatarOwner) {
  return user.id && user.avatar_updated_at
    ? `${user.id}:${user.avatar_updated_at}`
    : "";
}

function load(key: string): Promise<string | null> {
  let pending = urls.get(key);
  if (!pending) {
    pending = authApi
      .avatar()
      .then((blob) => URL.createObjectURL(blob))
      .catch(() => {
        urls.delete(key);
        return null;
      });
    // Older versions are no longer shown anywhere: release them.
    for (const [old, url] of urls) {
      if (old.split(":")[0] === key.split(":")[0] && old !== key) {
        urls.delete(old);
        void url.then((value) => value && URL.revokeObjectURL(value));
      }
    }
    urls.set(key, pending);
  }
  return pending;
}

/** The signed-in user's photo URL, or null while absent or loading. */
function useOwnAvatar(user: AvatarOwner | null | undefined) {
  const key = user ? keyOf(user) : "";
  const [state, setState] = useState<{ key: string; url: string | null }>({
    key: "",
    url: null,
  });
  useEffect(() => {
    if (!key) return;
    let live = true;
    void load(key).then((url) => {
      if (live) setState({ key, url });
    });
    return () => {
      live = false;
    };
  }, [key]);
  return key && state.key === key ? state.url : null;
}

/**
 * The user's own photo when one is set, otherwise the initial of their name.
 * Decorative: the name is always written next to it.
 */
export function UserAvatar({
  user,
  className,
}: {
  user: AvatarOwner;
  className: string;
}) {
  const url = useOwnAvatar(user);
  return (
    <span
      className={className}
      data-photo={url ? "" : undefined}
      aria-hidden="true"
    >
      {url ? (
        <img src={url} alt="" draggable={false} />
      ) : (
        user.full_name.slice(0, 1).toUpperCase()
      )}
    </span>
  );
}
