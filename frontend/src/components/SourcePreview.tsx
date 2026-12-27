import { useOptionalAuth } from "../contexts/AuthContext";
import * as Dialog from "@radix-ui/react-dialog";
import { lazy, Suspense, useState } from "react";
import type { PdfSource } from "../hooks/useSourcePreview";
import type { WordDocumentContent } from "../types/domain";
import { isWordDocument, sourceLocation } from "../utils/documentFormat";
import { WordSourceViewer } from "./WordSourceViewer";
import { DocumentViewerHeader } from "./document-viewer/DocumentViewerHeader";
const PdfDocumentViewer = lazy(() =>
  import("./PdfDocumentViewer").then((module) => ({
    default: module.PdfDocumentViewer,
  })),
);

/** Render an authenticated blob; no token or private storage URL appears in the iframe. */
export function SourcePreview({
  source,
  url,
  onClose,
  onReturnFocus,
  enhanced = false,
  content = null,
  onDownload,
  pending = false,
  error = "",
  onLoadContent,
  contentPending = false,
  contentError = "",
  readerUserId,
  openWhenPending = false,
}: {
  source: PdfSource;
  url: string | null;
  onClose: () => void;
  onReturnFocus?: () => void;
  enhanced?: boolean;
  content?: WordDocumentContent | null;
  onDownload?: () => void;
  pending?: boolean;
  error?: string;
  onLoadContent?: () => void;
  contentPending?: boolean;
  contentError?: string;
  readerUserId?: string;
  openWhenPending?: boolean;
}) {
  const optionalAuth = useOptionalAuth();
  const effectiveReaderUserId = readerUserId ?? optionalAuth?.currentUser?.id;
  const [toolbarContainer, setToolbarContainer] =
    useState<HTMLDivElement | null>(null);
  return (
    <Dialog.Root
      open={
        !!url ||
        isWordDocument(source.document_name) ||
        Boolean(openWhenPending && (pending || error))
      }
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content
          className="dialog-content source-preview"
          onCloseAutoFocus={(event) => {
            if (onReturnFocus) {
              event.preventDefault();
              onReturnFocus();
            }
          }}
        >
          <DocumentViewerHeader
            documentName={source.document_name}
            title={
              <Dialog.Title title={source.document_name}>
                {source.document_name}
              </Dialog.Title>
            }
            toolbarRef={setToolbarContainer}
            onDownload={onDownload}
            downloadPending={pending}
            onClose={onClose}
          />
          <Dialog.Description className="sr-only">
            {sourceLocation(source.document_name, source.page_number)} · Đối
            chiếu câu trả lời với tài liệu nguồn.
          </Dialog.Description>
          <div className="source-preview-body">
            {openWhenPending &&
              pending &&
              !url &&
              !isWordDocument(source.document_name) && (
                <p role="status" className="p-6 text-center muted text-sm">
                  Đang tải trình đọc PDF…
                </p>
              )}
            {error && !isWordDocument(source.document_name) && (
              <p role="alert" className="text-xs text-destructive mt-2">
                {error}
              </p>
            )}
            {isWordDocument(source.document_name) && (
              <WordSourceViewer
                documentId={source.document_id}
                documentName={source.document_name}
                content={content}
                initialSegment={source.page_number}
                excerpt={source.text ?? ""}
                onDownload={onDownload}
                pending={pending}
                error={error}
                onLoadContent={onLoadContent}
                contentPending={contentPending}
                contentError={contentError}
                toolbarContainer={toolbarContainer}
              />
            )}
            {url && !isWordDocument(source.document_name) && enhanced && (
              <Suspense fallback={<p role="status">Đang tải trình đọc PDF…</p>}>
                <PdfDocumentViewer
                  url={url}
                  initialPage={source.page_number}
                  documentId={source.document_id}
                  readerUserId={effectiveReaderUserId}
                  readingIntent="CITATION"
                  excerpt={source.text ?? ""}
                  toolbarContainer={toolbarContainer}
                />
              </Suspense>
            )}
            {url && !isWordDocument(source.document_name) && !enhanced && (
              <iframe
                title={`${source.document_name} — Trang ${source.page_number}`}
                src={`${url}#page=${source.page_number}`}
                className="source-pdf"
              />
            )}
            {enhanced && source.text && (
              <details className="pdf-source-excerpt" open>
                <summary>
                  {isWordDocument(source.document_name)
                    ? "Đoạn trích tham chiếu"
                    : "Đoạn tham chiếu"}
                </summary>
                <p>{source.text}</p>
              </details>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
