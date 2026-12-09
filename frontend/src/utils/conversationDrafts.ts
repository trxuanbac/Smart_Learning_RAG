const prefix = "smart-learning-rag.chat-draft.";
const maxDrafts = 20;
const maxLength = 10_000;
const maxAge = 24 * 60 * 60 * 1000;

interface DraftRecord {
  text: string;
  updatedAt: number;
}

function draftKey(userId: string, conversationId: string): string {
  return `${prefix}${encodeURIComponent(userId)}/${encodeURIComponent(conversationId)}`;
}

function parseRecord(raw: string | null, now: number): DraftRecord | null {
  if (!raw) return null;
  try {
    const record: unknown = JSON.parse(raw);
    if (typeof record !== "object" || record === null) return null;
    const { text, updatedAt } = record as Partial<DraftRecord>;
    if (
      typeof text !== "string" ||
      !text.trim() ||
      text.length > maxLength ||
      typeof updatedAt !== "number" ||
      !Number.isFinite(updatedAt) ||
      updatedAt > now + 60_000 ||
      now - updatedAt > maxAge
    )
      return null;
    return { text, updatedAt };
  } catch {
    return null;
  }
}

function draftKeys(): string[] {
  return Array.from({ length: sessionStorage.length }, (_, index) =>
    sessionStorage.key(index),
  ).filter((key): key is string => !!key?.startsWith(prefix));
}

/** Bounded drafts for this tab only; storage failures never interrupt composing. */
export const conversationDrafts = {
  read(userId: string, conversationId: string): string {
    if (!userId || !conversationId) return "";
    try {
      const key = draftKey(userId, conversationId);
      const record = parseRecord(sessionStorage.getItem(key), Date.now());
      if (!record) sessionStorage.removeItem(key);
      return record?.text ?? "";
    } catch {
      return "";
    }
  },
  write(userId: string, conversationId: string, text: string): void {
    if (!userId || !conversationId) return;
    try {
      const key = draftKey(userId, conversationId);
      if (!text.trim()) {
        sessionStorage.removeItem(key);
        return;
      }
      const now = Date.now();
      const older: { key: string; updatedAt: number }[] = [];
      for (const candidate of draftKeys()) {
        const record = parseRecord(sessionStorage.getItem(candidate), now);
        if (!record) sessionStorage.removeItem(candidate);
        else if (candidate !== key)
          older.push({ key: candidate, updatedAt: record.updatedAt });
      }
      older.sort((first, second) => first.updatedAt - second.updatedAt);
      while (older.length >= maxDrafts)
        sessionStorage.removeItem(older.shift()!.key);
      sessionStorage.setItem(
        key,
        JSON.stringify({
          text: text.slice(0, maxLength),
          updatedAt: now,
        } satisfies DraftRecord),
      );
    } catch {
      // The current React draft remains usable when persistence is unavailable.
    }
  },
  clear(): void {
    try {
      for (const key of draftKeys()) sessionStorage.removeItem(key);
    } catch {
      // Authentication can still end when browser storage is unavailable.
    }
  },
};
