export interface EvidenceTextItem {
  str: string;
}
export interface EvidenceTextMatch {
  status: "matched" | "not-found" | "ambiguous" | "unavailable";
  itemIndexes: number[];
}

function normalized(text: string): string {
  return text
    .normalize("NFC")
    .toLocaleLowerCase("vi")
    .replace(/\s+/gu, " ")
    .trim();
}

/** Match a unique literal excerpt, retaining accents, numbers and punctuation. */
export function matchEvidenceText(
  items: readonly EvidenceTextItem[],
  excerpt: string,
): EvidenceTextMatch {
  const needle = normalized(excerpt);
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
  const start = text.indexOf(needle);
  if (start < 0) return { status: "not-found", itemIndexes: [] };
  if (text.indexOf(needle, start + 1) >= 0)
    return { status: "ambiguous", itemIndexes: [] };
  return {
    status: "matched",
    itemIndexes: [...new Set(indexes.slice(start, start + needle.length))],
  };
}
