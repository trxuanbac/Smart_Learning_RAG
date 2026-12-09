import { Download, FileText } from "lucide-react";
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
    <article className="source-card">
      <div className="flex gap-2 items-start">
        <FileText size={15} className="text-primary shrink-0 mt-0.5" />
        <div className="min-w-0 flex-1">
          <p className="source-rank">Nguồn {source.rank}</p>
          <p className="text-xs font-semibold break-words">
            {source.document_name}
          </p>
          <p className="muted text-xs mt-1">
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
          <button
            className="text-link text-xs mt-2"
            disabled={pending}
            onClick={() => void preview.open(source)}
            aria-label={`Xem nguồn ${source.document_name}`}
          >
            {pending ? "Đang tải…" : "Xem nguồn"}
          </button>
        </div>
        <button
          className="icon-button"
          disabled={pending}
          onClick={() => void preview.open(source, true)}
          aria-label={`Tải nguồn ${source.document_name}`}
        >
          <Download size={14} />
        </button>
      </div>
      {source.text && (
        <details className="mt-3 text-xs">
          <summary className="text-link cursor-pointer">
            Xem đoạn tham chiếu
          </summary>
          <p className="mt-2 whitespace-pre-wrap break-words muted">
            {source.text}
          </p>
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
