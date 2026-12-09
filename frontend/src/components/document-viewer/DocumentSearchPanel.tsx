import { ArrowDown, ArrowUp, Search, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { SearchHighlightedText } from "./SearchHighlightedText";
import type { DocumentSearchHit } from "../../hooks/useDocumentSearch";

type Props = {
  open: boolean;
  query: string;
  onQuery: (query: string) => void;
  onClose: () => void;
  pending: boolean;
  results: DocumentSearchHit[];
  current: number;
  onSelect: (index: number) => void;
  warnings: string[];
  error: string;
  progress: string;
  showSnippets?: boolean;
};
/** A compact floating reader tool; it never inserts a permanent second header row. */
export function DocumentSearchPanel({
  open,
  query,
  onQuery,
  onClose,
  pending,
  results,
  current,
  onSelect,
  warnings,
  error,
  progress,
  showSnippets = false,
}: Props) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);
  if (!open) return null;
  return (
    <section
      className="document-search-panel"
      role="search"
      aria-label="Tìm trong tài liệu"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          onClose();
        }
      }}
    >
      <div className="document-search-input-row">
        <Search size={16} aria-hidden="true" />
        <input
          ref={input}
          type="search"
          aria-label="Từ khóa trong tài liệu"
          placeholder="Tìm trong tài liệu…"
          value={query}
          maxLength={256}
          onChange={(event) => onQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              onSelect(current + (event.shiftKey ? -1 : 1));
            }
          }}
        />
        <button
          className="document-viewer-icon"
          type="button"
          aria-label="Đóng tìm kiếm tài liệu"
          title="Đóng tìm kiếm tài liệu (Esc)"
          onClick={onClose}
        >
          <X size={16} />
        </button>
      </div>
      <div className="document-search-controls">
        <output aria-live="polite">
          {pending
            ? progress || "Đang tìm…"
            : results.length
              ? `${current + 1} / ${results.length} · ${results[current].label}`
              : query.trim()
                ? "Không tìm thấy"
                : "Nhập từ khóa để tìm"}
        </output>
        <button
          type="button"
          className="document-viewer-icon"
          aria-label="Kết quả tìm kiếm trước"
          title="Kết quả trước (Shift+Enter)"
          disabled={!results.length || pending}
          onClick={() => onSelect(current - 1)}
        >
          <ArrowUp size={16} />
        </button>
        <button
          type="button"
          className="document-viewer-icon"
          aria-label="Kết quả tìm kiếm tiếp theo"
          title="Kết quả tiếp (Enter)"
          disabled={!results.length || pending}
          onClick={() => onSelect(current + 1)}
        >
          <ArrowDown size={16} />
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {warnings.map((warning) => (
        <p className="document-search-warning" key={warning}>
          {warning}
        </p>
      ))}
      {showSnippets && !!results.length && (
        <ol className="document-search-snippets">
          {results.map((hit, index) => (
            <li key={hit.id}>
              <button
                type="button"
                aria-current={index === current ? "true" : undefined}
                onClick={() => onSelect(index)}
              >
                <strong>{hit.label}</strong>
                <span>
                  <SearchHighlightedText text={hit.snippet} query={query} />
                </span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
