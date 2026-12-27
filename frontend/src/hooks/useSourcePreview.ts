import { useEffect, useRef, useState } from "react";
import type { MessageSource, WordDocumentContent } from "../types/domain";
import { documentApi } from "../api/documentApi";
import { saveBlob } from "../utils/format";
import { isWordDocument } from "../utils/documentFormat";

export type PdfSource = Pick<
  MessageSource,
  "document_id" | "document_name" | "page_number"
> &
  Partial<Pick<MessageSource, "text" | "chunk_id">>;
export type PdfLoader = (documentId: string) => Promise<Blob>;
export type WordContentLoader = (
  documentId: string,
) => Promise<WordDocumentContent>;

/** Both citations and cards use authenticated API blobs and own their URL lifecycle. */
export function useSourcePreview(
  loadPdf: PdfLoader = documentApi.download,
  loadWord: WordContentLoader | null = documentApi.content,
) {
  const [source, setSource] = useState<PdfSource | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [content, setContent] = useState<WordDocumentContent | null>(null);
  const [contentPending, setContentPending] = useState(false);
  const [contentError, setContentError] = useState("");
  const wordDocument = useRef<WordDocumentContent | null>(null);
  const selectedSource = useRef<PdfSource | null>(null);
  const wordVersion = useRef(0);
  const loadingWord = useRef<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const blobUrl = useRef<string | null>(null);
  const blobDocument = useRef<string | null>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const version = useRef(0);
  const lastAttempt = useRef<{ source: PdfSource; download: boolean } | null>(
    null,
  );
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      version.current += 1;
      wordVersion.current += 1;
      if (blobUrl.current) URL.revokeObjectURL(blobUrl.current);
    };
  }, []);
  function close() {
    version.current += 1;
    wordVersion.current += 1;
    selectedSource.current = null;
    loadingWord.current = null;
    setSource(null);
    if (blobUrl.current) URL.revokeObjectURL(blobUrl.current);
    blobUrl.current = null;
    blobDocument.current = null;
    setUrl(null);
    setContent(null);
    setContentPending(false);
    setContentError("");
    wordDocument.current = null;
    setPending(false);
    setError("");
    lastAttempt.current = null;
  }
  async function open(
    next: PdfSource,
    download = false,
    trigger?: HTMLElement,
  ) {
    lastAttempt.current = { source: next, download };
    const request = ++version.current;
    if (!download && trigger) returnFocus.current = trigger;
    else if (!download && document.activeElement instanceof HTMLElement)
      returnFocus.current = document.activeElement;
    if (!download) {
      const previous = selectedSource.current;
      selectedSource.current = next;
      setSource(next);
      if (
        previous?.document_id !== next.document_id ||
        isWordDocument(previous.document_name) !==
          isWordDocument(next.document_name)
      ) {
        wordVersion.current += 1;
        loadingWord.current = null;
        wordDocument.current = null;
        setContent(null);
        setContentPending(false);
        setContentError("");
      }
    }
    if (!download && isWordDocument(next.document_name)) {
      // Original Word is the primary source. Merely opening its source card
      // must not wait for extraction or generate a replacement document.
      if (blobUrl.current) URL.revokeObjectURL(blobUrl.current);
      blobUrl.current = null;
      blobDocument.current = null;
      setUrl(null);
      setPending(false);
      setError("");
      return;
    }
    if (
      !download &&
      blobDocument.current === next.document_id &&
      blobUrl.current
    ) {
      setPending(false);
      setError("");
      return;
    }
    if (!download) {
      if (blobUrl.current) URL.revokeObjectURL(blobUrl.current);
      blobUrl.current = null;
      blobDocument.current = null;
      setUrl(null);
      setContent(null);
      wordDocument.current = null;
    }
    setPending(true);
    setError("");
    try {
      const blob = await loadPdf(next.document_id);
      if (!active.current || request !== version.current) return;
      if (download) saveBlob(blob, next.document_name);
      else {
        if (blobUrl.current) URL.revokeObjectURL(blobUrl.current);
        blobUrl.current = URL.createObjectURL(blob);
        blobDocument.current = next.document_id;
        setUrl(blobUrl.current);
      }
    } catch (failure) {
      if (active.current && request === version.current)
        setError(
          failure instanceof Error
            ? failure.message
            : "Không tải được nguồn. Vui lòng thử lại.",
        );
    } finally {
      if (active.current && request === version.current) setPending(false);
    }
  }
  async function loadContent(): Promise<void> {
    const next = selectedSource.current;
    if (!next || !isWordDocument(next.document_name)) return;
    if (!loadWord) {
      setContentError(
        "Chưa có văn bản Word đầy đủ đã xác minh từ bản chụp nguồn này. Không dùng nội dung tài liệu hiện tại thay thế.",
      );
      return;
    }
    if (wordDocument.current?.document_id === next.document_id) {
      setContent(wordDocument.current);
      setContentError("");
      return;
    }
    if (loadingWord.current === next.document_id) return;
    const request = ++wordVersion.current;
    loadingWord.current = next.document_id;
    setContentPending(true);
    setContentError("");
    try {
      const nextContent = await loadWord(next.document_id);
      if (!active.current || request !== wordVersion.current) return;
      if (
        nextContent.document_id !== next.document_id ||
        nextContent.location_type !== "SEGMENT"
      )
        throw new Error("Nội dung nguồn không khớp tài liệu đã chọn.");
      wordDocument.current = nextContent;
      setContent(nextContent);
    } catch (failure) {
      if (active.current && request === wordVersion.current)
        setContentError(
          failure instanceof Error
            ? failure.message
            : "Không tải được văn bản trích xuất. Bạn vẫn có thể tải tệp gốc.",
        );
    } finally {
      if (active.current && request === wordVersion.current) {
        loadingWord.current = null;
        setContentPending(false);
      }
    }
  }
  function restoreFocus() {
    if (returnFocus.current?.isConnected) returnFocus.current.focus();
  }
  async function retry(): Promise<void> {
    const attempt = lastAttempt.current;
    if (attempt) await open(attempt.source, attempt.download);
  }
  return {
    source,
    url,
    content,
    contentPending,
    contentError,
    pending,
    error,
    open,
    loadContent,
    close,
    restoreFocus,
    retry,
  };
}
