import type { WordDocumentContent } from "../types/domain";
import {
  findDocumentMatches,
  MAX_SEARCH_CHARACTERS,
  MAX_SEARCH_RESULTS,
} from "./documentSearch";
export type WordSearchHit = {
  id: string;
  label: string;
  snippet: string;
  segment: number;
  start: number;
  end: number;
};
/** A segment is an extraction locator, never a Word physical page. */
export function searchWordSegments(
  content: WordDocumentContent,
  query: string,
) {
  const results: WordSearchHit[] = [];
  let characters = 0,
    limited = false;
  for (const segment of content.segments) {
    if (characters + segment.text.length > MAX_SEARCH_CHARACTERS) {
      limited = true;
      break;
    }
    characters += segment.text.length;
    for (const match of findDocumentMatches(
      segment.text,
      query,
      MAX_SEARCH_RESULTS - results.length,
    ))
      results.push({
        ...match,
        id: `${segment.segment_number}:${match.start}:${match.end}`,
        segment: segment.segment_number,
        label: `Đoạn trích ${segment.segment_number}`,
        snippet: segment.text.slice(
          Math.max(0, match.start - 55),
          Math.min(segment.text.length, match.end + 100),
        ),
      });
    if (results.length >= MAX_SEARCH_RESULTS) {
      limited = true;
      break;
    }
  }
  return {
    results,
    warnings: limited
      ? [
          "Đã đạt giới hạn tìm kiếm an toàn; kết quả chưa bảo đảm bao gồm mọi đoạn.",
        ]
      : [],
  };
}
