import { Download, FileText, Highlighter, Search } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { WordDocumentContent } from "../types/domain";
import { documentFormat } from "../utils/documentFormat";
import { findExcerptSpan } from "../utils/pdfEvidence";
import { Button } from "./ui/Button";
import "./word-source-viewer.css";
import { DocumentViewerToolbar } from "./document-viewer/DocumentViewerToolbar";
import { DocumentSearchPanel } from "./document-viewer/DocumentSearchPanel";
import { SearchHighlightedText } from "./document-viewer/SearchHighlightedText";
import { useDocumentSearch } from "../hooks/useDocumentSearch";
import { useViewerShortcuts } from "../hooks/useViewerShortcuts";
import { searchWordSegments } from "../utils/wordSearch";

/** Prioritize the original file; searchable text is never a facsimile of Word pages. */
export function WordSourceViewer({
  documentId,
  documentName,
  content,
  initialSegment,
  excerpt = "",
  onDownload,
  pending = false,
  error = "",
  onLoadContent,
  contentPending = false,
  contentError = "",
  toolbarContainer,
}: {
  documentId: string;
  documentName: string;
  content: WordDocumentContent | null;
  initialSegment: number;
  excerpt?: string;
  onDownload?: () => void;
  pending?: boolean;
  error?: string;
  onLoadContent?: () => void;
  contentPending?: boolean;
  contentError?: string;
  toolbarContainer?: HTMLElement | null;
}) {
  const [selected, setSelected] = useState(initialSegment);
  const [expanded, setExpanded] = useState(false);
  const selectedElement = useRef<HTMLElement | null>(null);
  const excerptMarkRef = useRef<HTMLElement | null>(null);
  const viewerRef = useRef<HTMLDivElement>(null);
  const searchDocument = useCallback(
    async (query: string) => {
      if (!content)
        return {
          results: [],
          warnings: [
            "Chưa có văn bản trích xuất. Hãy mở phần văn bản hoặc thử tải lại để tìm kiếm.",
          ],
        };
      return searchWordSegments(content, query);
    },
    [content],
  );
  const search = useDocumentSearch(
    `${documentId}:${initialSegment}`,
    searchDocument,
    (hit) => {
      setExpanded(true);
      setSelected(hit.segment);
    },
  );
  function openSearch() {
    setExpanded(true);
    if (!content && !contentPending) onLoadContent?.();
    search.setOpen(true);
  }
  useViewerShortcuts(viewerRef, search.open, openSearch, () =>
    search.setOpen(false),
  );
  const currentHit = search.current;
  const id = useId();
  useEffect(() => {
    setSelected(initialSegment);
  }, [documentId, initialSegment]);
  useEffect(() => setExpanded(false), [documentId]);
  useEffect(() => {
    if (!expanded) return;
    if (selected === initialSegment && excerptMarkRef.current) {
      excerptMarkRef.current.scrollIntoView?.({ block: "center" });
    } else {
      selectedElement.current?.scrollIntoView?.({ block: "nearest" });
    }
  }, [expanded, selected, initialSegment, documentId, content, excerpt]);
  useEffect(() => {
    if (search.open)
      selectedElement.current
        ?.querySelector<HTMLElement>("mark.is-current")
        ?.scrollIntoView?.({ block: "nearest" });
  }, [search.open, currentHit, search.results]);
  return (
    <div className="word-source-viewer" ref={viewerRef}>
      <DocumentViewerToolbar
        label="Công cụ văn bản Word"
        container={toolbarContainer}
        actions={[
          {
            label: "Tìm trong tài liệu",
            icon: Search,
            onClick: openSearch,
            pressed: search.open,
            closeMenu: true,
          },
        ]}
      />
      <DocumentSearchPanel
        open={search.open}
        query={search.query}
        onQuery={search.setQuery}
        onClose={() => search.setOpen(false)}
        pending={search.pending || contentPending}
        results={search.results}
        current={search.current}
        onSelect={search.select}
        warnings={search.warnings}
        error={search.error || contentError}
        progress={search.progress}
      />
      <section
        className="word-original-file"
        aria-label="Tệp Word gốc không đổi"
      >
        <div className="word-original-heading">
          <FileText size={20} aria-hidden="true" />
          <div className="min-w-0">
            <h3>Tệp Word gốc</h3>
            <p className="word-original-name">{documentName}</p>
          </div>
          <span className="word-original-format">
            {documentFormat(documentName)}
          </span>
        </div>
        <p className="word-original-description">
          Tệp tải lên được giữ nguyên, không đổi nội dung hoặc chuyển định dạng.
          Mở tệp trong ứng dụng soạn thảo để đối chiếu trang, bảng và ảnh. Bố
          cục có thể phụ thuộc ứng dụng và phông chữ.
        </p>
        <div className="word-original-actions">
          <Button onClick={onDownload} disabled={pending || !onDownload}>
            <Download size={16} aria-hidden="true" />
            {pending ? "Đang tải Word gốc…" : "Tải Word gốc"}
          </Button>
          {excerpt.trim() && (
            <Button
              variant="outline"
              disabled={contentPending}
              onClick={() => {
                setSelected(initialSegment);
                if (!expanded) {
                  if (!content && !contentPending) onLoadContent?.();
                  setExpanded(true);
                } else {
                  (
                    excerptMarkRef.current ?? selectedElement.current
                  )?.scrollIntoView?.({ block: "center" });
                }
              }}
            >
              <Highlighter size={15} aria-hidden="true" />
              Định vị & tô sáng đoạn trích
            </Button>
          )}
        </div>
        {error && (
          <p role="alert" className="word-original-error">
            {error}
          </p>
        )}
        <p className="word-original-pagination">
          Số trang Word chưa được xác minh.
        </p>
      </section>
      <details className="word-extracted-text" open={expanded}>
        <summary
          onClick={(event) => {
            event.preventDefault();
            if (!expanded && !content && !contentPending) onLoadContent?.();
            setExpanded((value) => !value);
          }}
        >
          Văn bản trích xuất dùng cho tìm kiếm
        </summary>
        {expanded && (
          <>
            <p className="word-source-note">
              Đây là văn bản trích xuất, không phải bản xem trang gốc. Mã đoạn
              giúp tìm nội dung tham chiếu, không phải số trang Word; bố cục,
              bảng và ảnh có thể không hiển thị đầy đủ.
            </p>
            {contentPending && (
              <p role="status" className="word-source-note">
                Đang tải văn bản trích xuất…
              </p>
            )}
            {contentError && (
              <div className="word-extraction-error">
                <p role="alert">{contentError}</p>
                <Button
                  variant="outline"
                  onClick={onLoadContent}
                  disabled={contentPending || !onLoadContent}
                >
                  Thử lại trích xuất
                </Button>
              </div>
            )}
            {content && (
              <>
                <div className="word-source-toolbar">
                  <label htmlFor={id}>
                    Mã đoạn
                    <input
                      id={id}
                      type="number"
                      min={1}
                      max={content.segments.at(-1)?.segment_number ?? 1}
                      value={selected}
                      onChange={(event) => {
                        const number = Number(event.target.value);
                        if (
                          content.segments.some(
                            (segment) => segment.segment_number === number,
                          )
                        )
                          setSelected(number);
                      }}
                    />
                  </label>
                  <span>{content.segments.length} đoạn trích xuất</span>
                </div>
                <div className="word-source-segments">
                  {content.segments.map((segment) => (
                    <section
                      key={segment.segment_number}
                      ref={
                        segment.segment_number === selected
                          ? selectedElement
                          : undefined
                      }
                      className={`word-source-segment${segment.segment_number === initialSegment ? " is-cited" : ""}`}
                      role="region"
                      aria-label={`Nội dung trích xuất đoạn ${segment.segment_number}`}
                      data-testid={
                        segment.segment_number === initialSegment
                          ? "word-evidence-highlight"
                          : undefined
                      }
                    >
                      <h3>Đoạn trích {segment.segment_number}</h3>
                      <p>
                        {(() => {
                          if (
                            !search.open &&
                            segment.segment_number === initialSegment &&
                            excerpt.trim()
                          ) {
                            const span = findExcerptSpan(segment.text, excerpt);
                            if (span) {
                              return (
                                <>
                                  {segment.text.slice(0, span.start)}
                                  <mark
                                    ref={excerptMarkRef}
                                    className="word-excerpt-mark"
                                    data-testid="word-chunk-mark"
                                  >
                                    {segment.text.slice(span.start, span.end)}
                                  </mark>
                                  {segment.text.slice(span.end)}
                                </>
                              );
                            }
                          }
                          return (
                            <SearchHighlightedText
                              text={segment.text}
                              query={search.open ? search.query : ""}
                              currentStart={
                                search.results[search.current]?.segment ===
                                segment.segment_number
                                  ? search.results[search.current]?.start
                                  : undefined
                              }
                            />
                          );
                        })()}
                      </p>
                    </section>
                  ))}
                </div>
              </>
            )}
          </>
        )}
      </details>
    </div>
  );
}
