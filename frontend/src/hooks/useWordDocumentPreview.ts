import { useEffect, useRef, useState } from "react";
import { documentApi } from "../api/documentApi";
import type { WordDocumentContent } from "../types/domain";
import { renderWordPreview } from "../utils/renderWordPreview";

const MAX_PREVIEW_BYTES = 25 * 1024 * 1024;
type PreviewData = { html: string; content: WordDocumentContent | null };
type PreviewRequest = {
  key: string;
  lifetime: { active: boolean };
  promise: Promise<PreviewData | null>;
};

/** Each selected document owns one request; late responses cannot reopen a viewer. */
export function useWordDocumentPreview(
  documentId: string,
  documentName: string,
  fileSize?: number,
) {
  const [html, setHtml] = useState("");
  const [content, setContent] = useState<WordDocumentContent | null>(null);
  const [pending, setPending] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const requestRef = useRef<PreviewRequest | null>(null);
  const legacy = /\.doc$/i.test(documentName);

  useEffect(() => {
    let active = true;
    setHtml("");
    setContent(null);
    setPending(true);
    setError("");
    async function load(
      lifetime: PreviewRequest["lifetime"],
    ): Promise<PreviewData | null> {
      if (legacy) {
        const result = await documentApi.content(documentId);
        if (!lifetime.active) return null;
        if (
          result.document_id !== documentId ||
          result.location_type !== "SEGMENT"
        )
          throw new Error("Nội dung nguồn không khớp tài liệu đã chọn.");
        if (!result.segments.length)
          throw new Error(
            "Chưa có văn bản DOC có thể hiển thị. Bạn vẫn có thể tải tệp gốc.",
          );
        return { html: "", content: result };
      } else {
        if (fileSize && fileSize > MAX_PREVIEW_BYTES)
          throw new Error(
            "Bản xem Word hỗ trợ tệp tối đa 25 MB. Hãy tải tệp gốc để mở tài liệu này.",
          );
        const blob = await documentApi.download(documentId);
        if (!lifetime.active) return null;
        if (!blob.size || blob.size > MAX_PREVIEW_BYTES)
          throw new Error(
            "Tệp Word trống hoặc vượt giới hạn xem 25 MB. Bạn vẫn có thể tải tệp gốc.",
          );
        try {
          return { html: await renderWordPreview(blob), content: null };
        } catch {
          throw new Error(
            "Không đọc được bản xem DOCX. Tệp có thể bị lỗi hoặc chưa được hỗ trợ. Bạn vẫn có thể tải tệp gốc.",
          );
        }
      }
    }
    const key = JSON.stringify([documentId, documentName, fileSize, attempt]);
    let request = requestRef.current;
    if (!request || request.key !== key) {
      const lifetime = { active: true };
      request = { key, lifetime, promise: load(lifetime) };
      requestRef.current = request;
    }
    // React StrictMode replays effects. Reuse the same pending operation;
    // only an explicit retry or another source starts a new request.
    request.lifetime.active = true;
    void request.promise
      .then((result) => {
        if (active && result) {
          setHtml(result.html);
          setContent(result.content);
        }
      })
      .catch((failure: unknown) => {
        if (active)
          setError(
            failure instanceof Error
              ? failure.message
              : "Không đọc được tệp Word. Hãy thử lại hoặc tải tệp gốc.",
          );
      })
      .finally(() => {
        if (active) setPending(false);
      });
    return () => {
      active = false;
      request.lifetime.active = false;
    };
  }, [documentId, documentName, fileSize, legacy, attempt]);

  return {
    html,
    content,
    pending,
    error,
    legacy,
    retry: () => setAttempt((value) => value + 1),
  };
}
