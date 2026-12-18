import { Download } from "lucide-react";
import { OpenSourceIcon, PdfIcon } from "./icons/TopicIcons";
import type { MessageSource } from "../types/domain";
import {
  useSourcePreview,
  type PdfLoader,
  type WordContentLoader,
} from "../hooks/useSourcePreview";
import { SourcePreview } from "./SourcePreview";
import { useContext } from "react";
import { EvidencePreviewContext } from "../contexts/EvidencePreviewContext";
import { isWordDocument, sourceLocation } from "../utils/documentFormat";
import { SaveSourceButton } from "./learning/NotebookContext";
/** Only server-provided source metadata is rendered here. */
export function SourceCard({
  source,
  loadPdf,
  loadWord,
}: {
  source: MessageSource;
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
  const { pending, error } = preview;
  return (
    <article
      className="source-card"
      data-source-rank={source.rank}
      data-chunk-id={source.chunk_id ?? undefined}
    >
      <div className="source-card-row">
        <span className="source-card-icon" aria-hidden="true">
          <PdfIcon size={16} />
        </span>
        <div className="source-card-body">
          <p className="source-card-title">
            <span className="source-rank">Nguồn {source.rank}</span>
            <span className="source-card-name">{source.document_name}</span>
          </p>
          <div className="source-card-meta">
            <p className="muted">
              {sourceLocation(source.document_name, source.page_number)} · Điểm
              tương đồng {source.score.toFixed(2)}
            </p>
            <div className="source-cosine-meter" aria-hidden="true">
              <span
                style={{
                  width: `${Math.round(Math.max(0, Math.min(1, source.score)) * 100)}%`,
                }}
              />
            </div>
          </div>
        </div>
        <div className="source-card-actions">
          <button
            className="button button-ghost source-open"
            disabled={pending}
            onClick={() => void preview.open(source)}
            aria-label={`Xem nguồn ${source.document_name}`}
          >
            <OpenSourceIcon size={15} />
            {pending ? "Đang tải…" : "Xem nguồn"}
          </button>
          <SaveSourceButton source={source} />
          <button
            className="icon-button"
            disabled={pending}
            onClick={() => void preview.open(source, true)}
            aria-label={`Tải nguồn ${source.document_name}`}
          >
            <Download size={14} />
          </button>
        </div>
      </div>
      {source.text && (
        <details className="source-excerpt">
          <summary className="text-link">Xem đoạn tham chiếu</summary>
          <p className="muted">{source.text}</p>
        </details>
      )}
      {preview.source && (!sharedPreview || customLoader) && (
        <SourcePreview
          enhanced
          source={preview.source}
          url={preview.url}
          content={preview.content}
          onDownload={() => void preview.open(source, true)}
          pending={preview.pending}
          error={preview.error}
          onLoadContent={() => void preview.loadContent()}
          contentPending={preview.contentPending}
          contentError={preview.contentError}
          onClose={preview.close}
          onReturnFocus={preview.restoreFocus}
        />
      )}
      {error &&
        !isWordDocument(preview.source?.document_name ?? "") &&
        (!sharedPreview || customLoader) && (
          <p role="alert" className="text-xs text-destructive mt-2">
            {error}
          </p>
        )}
    </article>
  );
}
