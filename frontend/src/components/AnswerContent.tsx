import { createContext, useContext } from "react";
import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import type { MessageSource } from "../types/domain";
import {
  useSourcePreview,
  type PdfLoader,
  type WordContentLoader,
} from "../hooks/useSourcePreview";
import { SourcePreview } from "./SourcePreview";
import { EvidencePreviewContext } from "../contexts/EvidencePreviewContext";
import { isWordDocument, sourceLocation } from "../utils/documentFormat";

type AnswerSource = Pick<
  MessageSource,
  "chunk_id" | "document_id" | "document_name" | "page_number"
> &
  Partial<Pick<MessageSource, "text">>;
const CitationContext = createContext<{
  sources: readonly AnswerSource[];
  pending: boolean;
  open: (source: AnswerSource) => Promise<void>;
} | null>(null);

function safeLink(url: string): string {
  if (/^source:/i.test(url)) return `source:${url.slice("source:".length)}`;
  if (!/^https?:\/\//i.test(url)) return "";
  try {
    const parsed = new URL(url);
    return (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      !parsed.username &&
      !parsed.password
      ? url
      : "";
  } catch {
    return "";
  }
}

// Stable component identities preserve citation focus while preview state changes.
const markdownComponents: Components = {
  a: function AnswerLink({ href, children }) {
    const citation = useContext(CitationContext);
    if (href?.startsWith("source:")) {
      let id: string | null = null;
      try {
        id = decodeURIComponent(href.slice("source:".length));
      } catch {
        // Invalid URL escapes cannot identify a trusted source.
      }
      const source = citation?.sources.find(
        (item) => item.chunk_id !== null && item.chunk_id === id,
      );
      return source && citation ? (
        <button
          type="button"
          className="answer-citation"
          data-chunk-id={source.chunk_id ?? undefined}
          disabled={citation.pending}
          onClick={() => void citation.open(source)}
          title={`${source.document_name} · ${sourceLocation(source.document_name, source.page_number)}`}
          aria-label={`Xem nguồn ${source.document_name}, ${sourceLocation(source.document_name, source.page_number).toLocaleLowerCase("vi-VN")}`}
        >
          {sourceLocation(source.document_name, source.page_number)}
        </button>
      ) : (
        <span className="answer-unavailable">
          <span>{children}</span>{" "}
          <span className="muted text-xs">(Nguồn không còn khả dụng)</span>
        </span>
      );
    }
    return href ? (
      <a href={href} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    ) : (
      <span>{children}</span>
    );
  },
  img({ alt }) {
    return alt ? <span className="muted">{alt}</span> : null;
  },
  table({ children }) {
    return (
      <div
        className="answer-table-scroll"
        tabIndex={0}
        role="region"
        aria-label="Bảng trong câu trả lời"
      >
        <table>{children}</table>
      </div>
    );
  },
  pre({ children }) {
    return (
      <pre
        className="answer-code-scroll"
        tabIndex={0}
        aria-label="Mã trong câu trả lời"
      >
        {children}
      </pre>
    );
  },
};

/** Generated text never supplies a file URL, document identity, page or executable HTML. */
export function AnswerContent({
  content,
  sources,
  loadPdf,
  loadWord,
}: {
  content: string;
  sources: readonly AnswerSource[];
  loadPdf?: PdfLoader;
  loadWord?: WordContentLoader | null;
}) {
  const localPreview = useSourcePreview(
    loadPdf,
    loadWord === undefined && loadPdf ? null : loadWord,
  );
  const sharedPreview = useContext(EvidencePreviewContext);
  const customLoader = !!loadPdf || loadWord !== undefined;
  const preview = customLoader ? localPreview : (sharedPreview ?? localPreview);
  return (
    <div className="answer-content">
      <CitationContext.Provider
        value={{ sources, pending: preview.pending, open: preview.open }}
      >
        <Markdown
          skipHtml
          remarkPlugins={[remarkGfm]}
          urlTransform={(url, key) => (key === "href" ? safeLink(url) : "")}
          components={markdownComponents}
        >
          {content}
        </Markdown>
      </CitationContext.Provider>
      {preview.pending && (!sharedPreview || customLoader) && (
        <p role="status" className="muted text-xs mt-2">
          Đang mở nguồn…
        </p>
      )}
      {preview.error &&
        !isWordDocument(preview.source?.document_name ?? "") &&
        (!sharedPreview || customLoader) && (
          <div role="alert" className="source-open-error">
            <span>{preview.error}</span>
            <button
              type="button"
              className="text-link"
              onClick={() =>
                preview.source && void preview.open(preview.source)
              }
              disabled={preview.pending}
            >
              Thử mở lại nguồn
            </button>
          </div>
        )}
      {preview.source && (!sharedPreview || customLoader) && (
        <SourcePreview
          enhanced
          source={preview.source}
          url={preview.url}
          content={preview.content}
          onDownload={() =>
            preview.source && void preview.open(preview.source, true)
          }
          pending={preview.pending}
          error={preview.error}
          onLoadContent={() => void preview.loadContent()}
          contentPending={preview.contentPending}
          contentError={preview.contentError}
          onClose={preview.close}
          onReturnFocus={preview.restoreFocus}
        />
      )}
    </div>
  );
}
