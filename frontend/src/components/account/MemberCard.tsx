import type { User } from "../../types/domain";
import { roleLabel } from "../../utils/roles";
import { lean, settle } from "../../utils/pointerLean";
import { UserAvatar } from "./UserAvatar";

function since(iso: string) {
  const date = iso ? new Date(iso) : null;
  if (!date || Number.isNaN(date.getTime())) return "";
  return `${String(date.getMonth() + 1).padStart(2, "0")}/${date.getFullYear()}`;
}

/** Bars of a pretend barcode, derived from the account id so each card differs. */
function bars(id: string) {
  const source = (id.replace(/[^0-9a-f]/gi, "") || "smartlearning").slice(
    0,
    24,
  );
  return Array.from(source, (char) => 1 + (parseInt(char, 16) % 3 || 0));
}

/**
 * A member card for the profile: name, role, member-since and a code from the
 * account id. Decorative (the rows below carry the same facts for readers);
 * it tilts toward the pointer like the books and decks elsewhere.
 */
export function MemberCard({ user }: { user: User }) {
  const joined = since(user.created_at);
  const code = user.id.replace(/-/g, "").slice(0, 8).toUpperCase();
  return (
    <div
      className="member-stage"
      aria-hidden="true"
      onPointerMove={lean}
      onPointerLeave={settle}
    >
      <div className="member-card" data-role={user.role}>
        <span className="member-hole" />
        <span className="member-brand">Smart Learning RAG</span>
        <span className="member-kind">Thẻ thành viên</span>
        <UserAvatar user={user} className="member-photo" />
        <span className="member-name">{user.full_name}</span>
        <span className="member-role">{roleLabel[user.role]}</span>
        <span className="member-meta">
          {joined && <span>Từ {joined}</span>}
          <span className="member-code">#{code}</span>
        </span>
        <span className="member-bars">
          {bars(user.id).map((width, index) => (
            <i key={index} style={{ width }} />
          ))}
        </span>
        <span className="member-sheen" />
      </div>
    </div>
  );
}
