import { useCallback, useRef } from "react";
import { documentApi } from "../api/documentApi";
import type { WordDocumentContent } from "../types/domain";
import { searchWordSegments } from "../utils/wordSearch";

/** Native Word images have no verified segment-to-page map: search only the authorized extracted text. */
export function useWordSegmentSearch(documentId: string, fileVersion: string) {
  const cache = useRef<{ key: string; content: WordDocumentContent } | null>(
    null,
  );
  const key = `${documentId}:${fileVersion}`;
  return useCallback(
    async (
      query: string,
      signal: AbortSignal,
      onProgress: (label: string) => void,
    ) => {
      onProgress("Đang đọc văn bản Word trích xuất…");
      const content =
        cache.current?.key === key
          ? cache.current.content
          : await documentApi.content(documentId, signal);
      if (signal.aborted)
        throw new DOMException("Search cancelled", "AbortError");
      if (
        content.document_id !== documentId ||
        content.location_type !== "SEGMENT" ||
        !Array.isArray(content.segments)
      )
        throw new Error("Văn bản tìm kiếm không khớp tài liệu Word đã chọn.");
      cache.current = { key, content };
      const outcome = searchWordSegments(content, query);
      return {
        ...outcome,
        warnings: [
          ...outcome.warnings,
          "Kết quả thuộc văn bản trích xuất. Mã đoạn chưa được ánh xạ với các trang ảnh Word; không tự chuyển sang một số trang phỏng đoán.",
          ...(!content.segments.length
            ? ["Chưa có văn bản trích xuất để tìm kiếm trong Word."]
            : []),
        ],
      };
    },
    [documentId, key],
  );
}
