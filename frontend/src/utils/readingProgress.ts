/** Device-local, opt-in locator memory. Never stores document text, credentials or email. */
export type ReaderIdentity = {
  userId: string;
  documentId: string;
  fileVersion: string;
  kind: "PDF" | "WORD_NATIVE" | "SEGMENT" | "WORD_DOM";
};
export type ReadingPosition = {
  page: number;
  fraction: number;
  leftFraction: number;
  zoom: number;
  anchor?: string;
  fit?: "actual" | "width" | "page";
};
export type SavedReadingPosition = {
  documentId: string;
  fileVersion: string;
  kind: ReaderIdentity["kind"];
  position: ReadingPosition;
  updatedAt: number;
};
type Memory = { version: 1; enabled: true; entries: SavedReadingPosition[] };
const PREFIX = "smart-learning-rag.reader-memory.v1:";
const EXPIRY_MS = 90 * 24 * 60 * 60 * 1000;
const MAX_ENTRIES = 100;
const validId = (id: string) =>
  typeof id === "string" && id.trim().length > 0 && id.length <= 255;
function key(userId: string) {
  return PREFIX + encodeURIComponent(userId);
}
function validPosition(value: unknown): value is ReadingPosition {
  if (!value || typeof value !== "object") return false;
  const item = value as ReadingPosition;
  return (
    Number.isInteger(item.page) &&
    item.page >= 1 &&
    item.page <= 100_000 &&
    [item.fraction, item.leftFraction, item.zoom].every(Number.isFinite) &&
    item.fraction >= -2 &&
    item.fraction <= 2 &&
    item.leftFraction >= 0 &&
    item.leftFraction <= 2 &&
    item.zoom >= 0.1 &&
    item.zoom <= 2 &&
    (item.fit === undefined ||
      ["actual", "width", "page"].includes(item.fit)) &&
    (item.anchor === undefined ||
      (typeof item.anchor === "string" && item.anchor.length <= 255))
  );
}
function load(userId: string): Memory | null {
  if (!validId(userId)) return null;
  const raw = localStorage.getItem(key(userId));
  if (!raw || raw.length > 150_000) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const record = parsed as Partial<Memory>;
  if (
    record.version !== 1 ||
    record.enabled !== true ||
    !Array.isArray(record.entries)
  )
    return null;
  const now = Date.now();
  return {
    version: 1,
    enabled: true,
    entries: record.entries
      .filter(
        (entry) =>
          entry &&
          validId(entry.documentId) &&
          validId(entry.fileVersion) &&
          ["PDF", "WORD_NATIVE", "SEGMENT", "WORD_DOM"].includes(entry.kind) &&
          validPosition(entry.position) &&
          Number.isFinite(entry.updatedAt) &&
          now - entry.updatedAt <= EXPIRY_MS &&
          entry.updatedAt <= now + 300_000,
      )
      .slice(-MAX_ENTRIES),
  };
}
const same = (entry: SavedReadingPosition, identity: ReaderIdentity) =>
  entry.documentId === identity.documentId &&
  entry.fileVersion === identity.fileVersion &&
  entry.kind === identity.kind;
const validIdentity = (identity: ReaderIdentity) =>
  [identity.userId, identity.documentId, identity.fileVersion].every(validId);
export function readReadingProgress(identity: ReaderIdentity): {
  enabled: boolean;
  saved: SavedReadingPosition | null;
  unavailable?: boolean;
} {
  if (!validIdentity(identity)) return { enabled: false, saved: null };
  try {
    const memory = load(identity.userId);
    return {
      enabled: !!memory,
      saved: memory?.entries.find((entry) => same(entry, identity)) ?? null,
    };
  } catch {
    return { enabled: false, saved: null, unavailable: true };
  }
}
export function setReadingMemoryEnabled(
  userId: string,
  enabled: boolean,
): boolean {
  if (!validId(userId)) return false;
  try {
    if (enabled)
      localStorage.setItem(
        key(userId),
        JSON.stringify(
          load(userId) ?? { version: 1, enabled: true, entries: [] },
        ),
      );
    else localStorage.removeItem(key(userId));
    return true;
  } catch {
    return false;
  }
}
export function writeReadingProgress(
  identity: ReaderIdentity,
  position: ReadingPosition,
): boolean {
  if (!validIdentity(identity) || !validPosition(position)) return false;
  try {
    const memory = load(identity.userId);
    if (!memory) return false;
    memory.entries = [
      ...memory.entries.filter((entry) => !same(entry, identity)),
      {
        documentId: identity.documentId,
        fileVersion: identity.fileVersion,
        kind: identity.kind,
        position: { ...position },
        updatedAt: Date.now(),
      },
    ].slice(-MAX_ENTRIES);
    localStorage.setItem(key(identity.userId), JSON.stringify(memory));
    return true;
  } catch {
    return false;
  }
}
export function clearReadingProgress(identity: ReaderIdentity): boolean {
  if (!validIdentity(identity)) return false;
  try {
    const memory = load(identity.userId);
    if (memory) {
      memory.entries = memory.entries.filter((entry) => !same(entry, identity));
      localStorage.setItem(key(identity.userId), JSON.stringify(memory));
    }
    return true;
  } catch {
    return false;
  }
}
