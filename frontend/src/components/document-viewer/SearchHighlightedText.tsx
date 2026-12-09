import { Fragment } from "react";
import {
  findDocumentMatches,
  MAX_SEARCH_CHARACTERS,
} from "../../utils/documentSearch";
/** Render literal source text with safe marks, never HTML from a file or query. */
export function SearchHighlightedText({
  text,
  query,
  currentStart,
}: {
  text: string;
  query: string;
  currentStart?: number;
}) {
  if (!query.trim()) return <>{text}</>;
  const matches = findDocumentMatches(
    text.slice(0, MAX_SEARCH_CHARACTERS),
    query,
  );
  const nodes = [];
  let previous = 0;
  for (const match of matches) {
    if (match.start < previous) continue;
    nodes.push(
      <Fragment key={`before-${match.start}`}>
        {text.slice(previous, match.start)}
      </Fragment>,
    );
    nodes.push(
      <mark
        key={match.start}
        className={
          match.start === currentStart
            ? "document-search-highlight is-current"
            : "document-search-highlight"
        }
      >
        {text.slice(match.start, match.end)}
      </mark>,
    );
    previous = match.end;
  }
  nodes.push(<Fragment key="remaining">{text.slice(previous)}</Fragment>);
  return <>{nodes}</>;
}
