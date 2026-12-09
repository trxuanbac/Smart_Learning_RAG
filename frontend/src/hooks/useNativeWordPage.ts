import { useEffect, useRef, useState } from "react";
import { documentApi } from "../api/documentApi";

type PageRequest = {
  key: string;
  active: boolean;
  controller: AbortController;
  promise: Promise<Blob>;
  url: string | null;
};
type State = { key: string; url: string; error: string };

/** Page URLs belong only to the current visible window and are always revoked. */
export function useNativeWordPage(
  documentId: string,
  previewId: string,
  pageNumber: number,
  active: boolean,
) {
  const [attempt, setAttempt] = useState(0);
  const key = JSON.stringify([documentId, previewId, pageNumber, attempt]);
  const requestRef = useRef<PageRequest | null>(null);
  const [state, setState] = useState<State>({ key: "", url: "", error: "" });
  useEffect(() => {
    if (!active) return;
    let listening = true;
    let request = requestRef.current;
    if (!request || request.key !== key || request.controller.signal.aborted) {
      const controller = new AbortController();
      request = {
        key,
        controller,
        active: true,
        url: null,
        promise: documentApi
          .previewPage(documentId, pageNumber, previewId, controller.signal)
          .then((blob) => {
            if (!blob.size || blob.type !== "image/png")
              throw new Error(
                `Ảnh trang ${pageNumber} không hợp lệ. Hãy thử tải lại.`,
              );
            return blob;
          }),
      };
      requestRef.current = request;
    }
    request.active = true;
    setState({ key, url: request.url ?? "", error: "" });
    void request.promise
      .then((blob) => {
        if (!listening) return;
        request.url ??= URL.createObjectURL(blob);
        setState({ key, url: request.url, error: "" });
      })
      .catch((failure: unknown) => {
        if (listening)
          setState({
            key,
            url: "",
            error:
              failure instanceof Error
                ? failure.message
                : `Không tải được trang ${pageNumber}. Hãy thử lại.`,
          });
      });
    return () => {
      listening = false;
      request.active = false;
      queueMicrotask(() => {
        if (request.active) return;
        request.controller.abort();
        if (request.url) {
          URL.revokeObjectURL(request.url);
          request.url = null;
        }
      });
    };
  }, [active, documentId, key, pageNumber, previewId]);
  const current = state.key === key && active ? state : { url: "", error: "" };
  return {
    ...current,
    retry: () => setAttempt((value) => value + 1),
    imageFailed: () => {
      const request = requestRef.current;
      if (request?.url) {
        URL.revokeObjectURL(request.url);
        request.url = null;
      }
      setState({
        key,
        url: "",
        error: `Không đọc được ảnh trang ${pageNumber}. Hãy thử tải lại.`,
      });
    },
  };
}
