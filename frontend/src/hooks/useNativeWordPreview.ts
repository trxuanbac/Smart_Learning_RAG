import { useEffect, useRef, useState } from "react";
import { documentApi } from "../api/documentApi";
import type { NativeWordPreview } from "../types/domain";

/** Validate identity and page geometry before allocating any authenticated image. */
function validPreview(
  value: unknown,
  documentId: string,
): value is NativeWordPreview {
  if (!value || typeof value !== "object") return false;
  const result = value as Partial<NativeWordPreview>;
  return (
    result.document_id === documentId &&
    typeof result.document_name === "string" &&
    /^[a-f0-9]{64}$/.test(result.preview_id ?? "") &&
    result.renderer === "LIBREOFFICE" &&
    result.original_layout_verified === false &&
    Number.isInteger(result.page_count) &&
    (result.page_count ?? 0) > 0 &&
    Array.isArray(result.pages) &&
    result.pages.length === result.page_count &&
    result.pages.every(
      (page, index) =>
        page &&
        page.page_number === index + 1 &&
        [page.width, page.height, page.pixel_width, page.pixel_height].every(
          (size) => Number.isFinite(size) && size > 0,
        ) &&
        Number.isInteger(page.pixel_width) &&
        Number.isInteger(page.pixel_height),
    )
  );
}

type Request = {
  key: string;
  active: boolean;
  controller: AbortController;
  promise: Promise<NativeWordPreview>;
};
type State = {
  key: string;
  preview: NativeWordPreview | null;
  error: string;
  pending: boolean;
};

/** Deduplicate StrictMode effect replay while aborting abandoned document requests. */
export function useNativeWordPreview(documentId: string, documentName: string) {
  const [attempt, setAttempt] = useState(0);
  const key = JSON.stringify([documentId, documentName, attempt]);
  const requestRef = useRef<Request | null>(null);
  const [state, setState] = useState<State>({
    key: "",
    preview: null,
    error: "",
    pending: true,
  });
  useEffect(() => {
    let listening = true;
    setState({ key, preview: null, error: "", pending: true });
    let request = requestRef.current;
    if (!request || request.key !== key || request.controller.signal.aborted) {
      const controller = new AbortController();
      const promise = documentApi
        .preview(documentId, controller.signal)
        .then((value) => {
          if (!validPreview(value, documentId))
            throw new Error(
              "Dữ liệu bản xem Word không hợp lệ hoặc không khớp tài liệu nguồn.",
            );
          return value;
        });
      request = { key, controller, promise, active: true };
      requestRef.current = request;
    }
    request.active = true;
    void request.promise
      .then((preview) => {
        if (listening) setState({ key, preview, error: "", pending: false });
      })
      .catch((failure: unknown) => {
        if (listening)
          setState({
            key,
            preview: null,
            pending: false,
            error:
              failure instanceof Error
                ? failure.message
                : "Không tải được bản xem Word. Hãy thử lại.",
          });
      });
    return () => {
      listening = false;
      request.active = false;
      // React replays cleanup/setup synchronously; a new subscriber retains the request.
      queueMicrotask(() => {
        if (!request.active) request.controller.abort();
      });
    };
  }, [documentId, key]);
  const current =
    state.key === key ? state : { preview: null, error: "", pending: true };
  return { ...current, retry: () => setAttempt((value) => value + 1) };
}
