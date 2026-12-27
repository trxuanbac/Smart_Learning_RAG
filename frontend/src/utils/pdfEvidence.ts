export interface EvidenceTextItem {
  str: string;
}
export interface EvidenceTextMatch {
  status: "matched" | "not-found" | "ambiguous" | "unavailable";
  itemIndexes: number[];
}

export function stripHeadingPrefix(excerpt: string): string {
  const trimmed = excerpt.trim();
  const match = /^\[[^\n\]]{2,220}\]\s*\n+([\s\S]+)$/u.exec(trimmed);
  return match ? match[1].trim() : trimmed;
}

function normalized(text: string): string {
  return text
    .normalize("NFC")
    .replace(/\u00ad/gu, "")
    .replace(/[\u2010-\u2015]/gu, "-")
    .toLocaleLowerCase("vi")
    .replace(/\s+/gu, " ")
    .trim();
}

function findUniqueSpan(
  haystack: string,
  candidate: string,
): {
  status: "matched" | "not-found" | "ambiguous";
  start: number;
  end: number;
} {
  const start = haystack.indexOf(candidate);
  if (start < 0) return { status: "not-found", start: -1, end: -1 };
  if (haystack.indexOf(candidate, start + 1) >= 0) {
    return { status: "ambiguous", start: -1, end: -1 };
  }
  return { status: "matched", start, end: start + candidate.length };
}

/** Locate a cited chunk excerpt inside extracted segment text (accent & whitespace tolerant). */
export function findExcerptSpan(
  segmentText: string,
  excerpt: string,
): { start: number; end: number } | null {
  const cleanExcerpt = stripHeadingPrefix(excerpt);
  if (cleanExcerpt.length < 8 || !segmentText) return null;
  const direct = segmentText.indexOf(cleanExcerpt);
  if (direct >= 0) {
    return { start: direct, end: direct + cleanExcerpt.length };
  }
  // Build a normalized string of segmentText with character offset map back to original indices.
  const normChars: string[] = [];
  const origOffsets: number[] = [];
  const nfcSegment = segmentText.normalize("NFC");
  let prevSpace = true;
  for (let i = 0; i < nfcSegment.length; i++) {
    const ch = nfcSegment[i];
    if (ch === "\u00ad") continue;
    if (/\s/u.test(ch)) {
      if (!prevSpace) {
        normChars.push(" ");
        origOffsets.push(i);
        prevSpace = true;
      }
      continue;
    }
    prevSpace = false;
    const mapped = /[\u2010-\u2015]/u.test(ch)
      ? "-"
      : ch.toLocaleLowerCase("vi");
    for (const outCh of mapped) {
      normChars.push(outCh);
      origOffsets.push(i);
    }
  }
  while (normChars.length && normChars[normChars.length - 1] === " ") {
    normChars.pop();
    origOffsets.pop();
  }
  const haystack = normChars.join("");
  const needle = normalized(cleanExcerpt);
  if (needle.length < 8) return null;
  const exact = haystack.indexOf(needle);
  if (exact >= 0 && exact + needle.length - 1 < origOffsets.length) {
    return {
      start: origOffsets[exact],
      end: origOffsets[exact + needle.length - 1] + 1,
    };
  }
  if (needle.length >= 36) {
    const head = needle.slice(0, 32).trim();
    const tail = needle.slice(-32).trim();
    const hIdx = head.length >= 16 ? haystack.indexOf(head) : -1;
    const tIdx =
      tail.length >= 16 && hIdx >= 0 ? haystack.indexOf(tail, hIdx) : -1;
    if (
      hIdx >= 0 &&
      tIdx >= hIdx &&
      tIdx + tail.length - hIdx <= needle.length * 1.45 &&
      tIdx + tail.length - 1 < origOffsets.length
    ) {
      return {
        start: origOffsets[hIdx],
        end: origOffsets[tIdx + tail.length - 1] + 1,
      };
    }
  }
  return null;
}

/** Match a unique literal excerpt, retaining accents, numbers and punctuation. */
export function matchEvidenceText(
  items: readonly EvidenceTextItem[],
  excerpt: string,
): EvidenceTextMatch {
  const needle = normalized(stripHeadingPrefix(excerpt));
  if (needle.length < 12) return { status: "unavailable", itemIndexes: [] };
  const indexes: number[] = [];
  let text = "";
  for (const [index, item] of items.entries()) {
    const part = normalized(item.str);
    if (!part) continue;
    if (text) {
      text += " ";
      indexes.push(index);
    }
    text += part;
    for (let offset = 0; offset < part.length; offset++) indexes.push(index);
  }
  const exact = findUniqueSpan(text, needle);
  if (exact.status === "ambiguous") {
    return { status: "ambiguous", itemIndexes: [] };
  }
  if (exact.status === "matched") {
    return {
      status: "matched",
      itemIndexes: [...new Set(indexes.slice(exact.start, exact.end))],
    };
  }
  // Fallback for multi-line PDF chunks where line-break hyphenation or page boundaries alter mid-text:
  if (needle.length >= 36) {
    const anchorLen = Math.min(
      44,
      Math.max(24, Math.floor(needle.length * 0.35)),
    );
    const head = needle.slice(0, anchorLen).trim();
    const tail = needle.slice(-anchorLen).trim();
    const headMatch =
      head.length >= 20
        ? findUniqueSpan(text, head)
        : { status: "not-found" as const, start: -1, end: -1 };
    const tailMatch =
      tail.length >= 20
        ? findUniqueSpan(text, tail)
        : { status: "not-found" as const, start: -1, end: -1 };
    if (headMatch.status === "ambiguous" && tailMatch.status === "ambiguous") {
      return { status: "ambiguous", itemIndexes: [] };
    }
    if (
      headMatch.status === "matched" &&
      tailMatch.status === "matched" &&
      tailMatch.end > headMatch.start &&
      tailMatch.end - headMatch.start <=
        Math.max(needle.length * 1.5, needle.length + 120)
    ) {
      return {
        status: "matched",
        itemIndexes: [
          ...new Set(indexes.slice(headMatch.start, tailMatch.end)),
        ],
      };
    }
    // Single-boundary overlap (chunk continues from previous page or onto next page):
    const clauses = stripHeadingPrefix(excerpt)
      .split(/(?<=[.!?;:\n])\s+/u)
      .map((clause) => normalized(clause))
      .filter((clause) => clause.length >= 24);
    const matchedIndexes = new Set<number>();
    let sawAmbiguous = false;
    for (const clause of clauses) {
      const found = findUniqueSpan(text, clause);
      if (found.status === "ambiguous") {
        sawAmbiguous = true;
      } else if (found.status === "matched") {
        for (const itemIdx of indexes.slice(found.start, found.end)) {
          matchedIndexes.add(itemIdx);
        }
      }
    }
    if (matchedIndexes.size > 0) {
      return { status: "matched", itemIndexes: [...matchedIndexes] };
    }
    if (sawAmbiguous) {
      return { status: "ambiguous", itemIndexes: [] };
    }
  }
  return { status: "not-found", itemIndexes: [] };
}
