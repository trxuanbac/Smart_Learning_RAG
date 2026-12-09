/** Bounded literal Unicode search. Offsets always refer to the unchanged input text. */
export type TextMatch = { start: number; end: number };
export const MAX_SEARCH_RESULTS = 1000;
export const MAX_SEARCH_CHARACTERS = 4_000_000;
const combiningMark = /\p{M}/u;
const whitespace = /\s/u;

function folded(text: string) {
  let value = "";
  const starts: number[] = [];
  const ends: number[] = [];
  // Normal Vietnamese/English text needs one case conversion, avoiding a locale call per character.
  const lower = text.toLocaleLowerCase("vi");
  if (!combiningMark.test(text) && lower.length === text.length) {
    for (let index = 0; index < text.length; index += 1) {
      const char = whitespace.test(lower[index]) ? " " : lower[index];
      if (char === " " && value.endsWith(" ")) {
        ends[ends.length - 1] = index + 1;
        continue;
      }
      value += char;
      starts.push(index);
      ends.push(index + 1);
    }
    return { value, starts, ends };
  }
  let offset = 0;
  const points = Array.from(text);
  for (let index = 0; index < points.length; index += 1) {
    const start = offset;
    let cluster = points[index];
    offset += cluster.length;
    while (index + 1 < points.length && combiningMark.test(points[index + 1])) {
      cluster += points[++index];
      offset += points[index].length;
    }
    const normalized = whitespace.test(cluster)
      ? " "
      : cluster.normalize("NFC").toLocaleLowerCase("vi");
    if (normalized === " " && value.endsWith(" ")) {
      ends[ends.length - 1] = offset;
      continue;
    }
    value += normalized;
    for (let codeUnit = 0; codeUnit < normalized.length; codeUnit += 1) {
      starts.push(start);
      ends.push(offset);
    }
  }
  return { value, starts, ends };
}

export function findDocumentMatches(
  text: string,
  query: string,
  maximum = MAX_SEARCH_RESULTS,
): TextMatch[] {
  if (text.length > MAX_SEARCH_CHARACTERS)
    throw new RangeError("Search text exceeds its documented limit");
  if (!Number.isInteger(maximum) || maximum < 1) return [];
  const needle = folded(query.slice(0, 256).trim()).value;
  if (!needle) return [];
  const haystack = folded(text);
  const matches: TextMatch[] = [];
  let cursor = 0;
  while (matches.length < Math.min(maximum, MAX_SEARCH_RESULTS)) {
    const found = haystack.value.indexOf(needle, cursor);
    if (found < 0) break;
    matches.push({
      start: haystack.starts[found],
      end: haystack.ends[found + needle.length - 1],
    });
    cursor = found + 1;
  }
  return matches;
}

function clearMarks(root: HTMLElement) {
  for (const mark of root.querySelectorAll("mark[data-document-search]"))
    mark.replaceWith(...mark.childNodes);
  root.normalize();
}

type DomPart = { node: Text; start: number; end: number };
/** Marks a disposable preview only; no HTML is interpreted from the query. */
export function highlightDocumentText(
  root: HTMLElement,
  query: string,
  current = 0,
) {
  clearMarks(root);
  const parts: DomPart[] = [];
  const walker = root.ownerDocument.createTreeWalker(
    root,
    NodeFilter.SHOW_TEXT,
  );
  let text = "";
  let previousBlock: Element | null = null;
  let limited = false;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const element = node.parentElement;
    if (!element || element.closest("script,style,noscript,[hidden]")) continue;
    const block =
      element.closest("p,li,td,th,h1,h2,h3,h4,h5,h6,section") ?? root;
    const content = node.textContent ?? "";
    if (text.length + content.length + 1 > MAX_SEARCH_CHARACTERS) {
      limited = true;
      break;
    }
    if (previousBlock && previousBlock !== block) text += "\n";
    const start = text.length;
    text += content;
    parts.push({ node: node as Text, start, end: text.length });
    previousBlock = block;
  }
  const matches = findDocumentMatches(text, query);
  limited ||= matches.length >= MAX_SEARCH_RESULTS;
  const ranges = new Map<
    Text,
    { start: number; end: number; active: boolean }[]
  >();
  matches.forEach((match, index) => {
    for (const part of parts) {
      if (part.end <= match.start) continue;
      if (part.start >= match.end) break;
      const entry = {
        start: Math.max(0, match.start - part.start),
        end: Math.min(part.end, match.end) - part.start,
        active: index === current,
      };
      const entries = ranges.get(part.node) ?? [];
      entries.push(entry);
      ranges.set(part.node, entries);
    }
  });
  let activeElement: HTMLElement | null = null;
  for (const [node, entries] of ranges) {
    const boundaries = [
      ...new Set(entries.flatMap((entry) => [entry.start, entry.end])),
    ].sort((a, b) => b - a);
    for (let index = 0; index + 1 < boundaries.length; index += 1) {
      const start = boundaries[index + 1],
        end = boundaries[index];
      const covering = entries.filter(
        (entry) => entry.start < end && entry.end > start,
      );
      if (!covering.length) continue;
      const active = covering.some((entry) => entry.active);
      const range = root.ownerDocument.createRange();
      range.setStart(node, start);
      range.setEnd(node, end);
      const mark = root.ownerDocument.createElement("mark");
      mark.dataset.documentSearch = "true";
      mark.className = active
        ? "document-search-highlight is-current"
        : "document-search-highlight";
      mark.style.backgroundColor = active ? "#fed7aa" : "#fef08a";
      mark.style.color = "inherit";
      range.surroundContents(mark);
      if (active) activeElement = mark;
    }
  }
  return {
    matches,
    limited,
    activeElement,
    text,
    clear: () => clearMarks(root),
  };
}
