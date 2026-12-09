import { useEffect, useRef, useState } from "react";
import { documentApi, type DocumentUploadResult } from "../api/documentApi";
import { ApiError } from "../api/http";
import type { Document, DocumentVisibility } from "../types/domain";

export type UploadQueueStatus =
  "QUEUED" | "UPLOADING" | "ACCEPTED" | "FAILED" | "INVALID" | "UNKNOWN";
export interface UploadQueueItem {
  key: string;
  file: File;
  status: UploadQueueStatus;
  error?: string;
  document?: Document;
  reused?: boolean;
}
const MAX_QUEUE_FILES = 20;

function fileIdentity(file: File): string {
  return JSON.stringify([file.name, file.size, file.lastModified]);
}
function validationError(file: File): string | undefined {
  if (!/\.(pdf|doc|docx)$/i.test(file.name))
    return "Chỉ nhận tệp PDF, DOC hoặc DOCX.";
  if (file.size === 0) return "Tệp rỗng. Hãy chọn lại bản có nội dung.";
}

/** Only definite client rejections may retry; an uncertain save must be checked in the library. */
export function useDocumentUploadQueue(
  onUploaded: (document: Document) => void,
  onPendingChange?: (pending: boolean) => void,
) {
  const [items, setItems] = useState<UploadQueueItem[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const busy = useRef(false);
  const mounted = useRef(true);
  const callbacks = useRef({ onUploaded, onPendingChange });
  callbacks.current = { onUploaded, onPendingChange };
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  function addFiles(files: File[]) {
    if (busy.current) return;
    const identities = new Set(items.map((item) => item.key));
    const additions: UploadQueueItem[] = [];
    let exceeded = false;
    for (const file of files) {
      const key = fileIdentity(file);
      if (identities.has(key)) continue;
      if (items.length + additions.length >= MAX_QUEUE_FILES) {
        exceeded = true;
        continue;
      }
      identities.add(key);
      const error = validationError(file);
      additions.push({
        key,
        file,
        status: error ? "INVALID" : "QUEUED",
        error,
      });
    }
    setItems((current) => [...current, ...additions]);
    setError(
      exceeded
        ? "Mỗi đợt chọn tối đa 20 tệp. Hãy tải đợt này trước rồi thêm đợt tiếp theo."
        : "",
    );
  }
  function removeFile(key: string) {
    if (busy.current) return;
    setItems((current) =>
      current.filter((item) => item.key !== key || item.status === "ACCEPTED"),
    );
  }
  function update(key: string, changes: Partial<UploadQueueItem>) {
    if (mounted.current)
      setItems((current) =>
        current.map((item) =>
          item.key === key ? { ...item, ...changes } : item,
        ),
      );
  }
  async function upload(visibility: DocumentVisibility, subjectId?: string) {
    if (busy.current) return;
    const waiting = items.filter(
      (item) => item.status === "QUEUED" || item.status === "FAILED",
    );
    if (!waiting.length) {
      setError("Vui lòng chọn ít nhất một tệp PDF hoặc Word hợp lệ.");
      return;
    }
    busy.current = true;
    setPending(true);
    setError("");
    callbacks.current.onPendingChange?.(true);
    try {
      for (const item of waiting) {
        if (!mounted.current) break;
        update(item.key, { status: "UPLOADING", error: undefined });
        let document: DocumentUploadResult;
        try {
          document = await documentApi.upload(item.file, visibility, subjectId);
        } catch (failure) {
          if (!mounted.current) break;
          const rejected =
            failure instanceof ApiError &&
            failure.status >= 400 &&
            failure.status < 500;
          update(item.key, {
            status: rejected ? "FAILED" : "UNKNOWN",
            error: rejected
              ? failure.message
              : "Chưa xác nhận máy chủ đã lưu tệp. Làm mới và kiểm tra danh sách tài liệu trước khi bỏ tệp này hoặc chọn lại để tránh tải trùng.",
          });
          if (!rejected) break;
          continue;
        }
        if (!mounted.current) break;
        update(item.key, {
          status: "ACCEPTED",
          document,
          reused: document.reused === true,
        });
        callbacks.current.onUploaded(document);
      }
    } finally {
      busy.current = false;
      if (mounted.current) {
        setPending(false);
        callbacks.current.onPendingChange?.(false);
      }
    }
  }
  return { items, pending, error, addFiles, removeFile, upload };
}
