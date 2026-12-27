import { apiRequest, collection } from "./http";
import { collectionPage, type PageOptions } from "./page";
import type {
  Document,
  DocumentVisibility,
  DocumentProcessingStatus,
  WordDocumentContent,
  PrivateDocumentOwner,
  NativeWordPreview,
} from "../types/domain";
export interface DocumentFilters {
  subject_id?: string;
  visibility?: DocumentVisibility;
  processing_status?: DocumentProcessingStatus;
  uploader_id?: string;
  shared_only?: boolean;
  file_type?: "PDF" | "DOC" | "DOCX";
  date_from?: string;
  date_to?: string;
}
function documentQuery<T extends DocumentFilters>(filters: T) {
  const { shared_only, ...rest } = filters;
  return { ...rest, shared_only: shared_only ? "true" : undefined };
}
export interface DocumentUploadResult extends Document {
  /** An identical original already exists for this account and sharing scope. */
  reused?: boolean;
}
/** Shared (PUBLIC/SUBJECT) documents per processing stage; admin only. */
export interface DocumentStatusCounts {
  total: number;
  uploaded: number;
  processing: number;
  ready: number;
  failed: number;
}
export const documentApi = {
  /** Admin: shared documents. `mine`: the caller's own uploads, any role. */
  statusCounts: (signal?: AbortSignal, mine = false) =>
    apiRequest<DocumentStatusCounts>(
      mine ? "/documents/status-counts?mine=true" : "/documents/status-counts",
      { signal },
    ),
  list: (filters: DocumentFilters = {}) =>
    collection<Document>("/documents", documentQuery(filters)),
  listPage: (options: DocumentFilters & PageOptions = {}) =>
    collectionPage<Document>("/documents", documentQuery(options)),
  privateOwnersPage: (options: PageOptions = {}) =>
    collectionPage<PrivateDocumentOwner>("/documents/private-owners", {
      ...options,
    }),
  privateOwner: (id: string, signal?: AbortSignal) =>
    apiRequest<PrivateDocumentOwner>(`/documents/private-owners/${id}`, {
      signal,
    }),
  get: (id: string, signal?: AbortSignal) =>
    apiRequest<Document>(`/documents/${id}`, { signal }),
  updateMetadata: (
    id: string,
    payload: { visibility: DocumentVisibility; subject_id: string | null },
  ) =>
    apiRequest<Document>(`/documents/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  retry: (id: string) =>
    apiRequest<Document>(`/documents/${id}/retry`, { method: "POST" }),
  upload: (file: File, visibility: DocumentVisibility, subject_id?: string) => {
    const body = new FormData();
    body.set("file", file);
    body.set("visibility", visibility);
    if (subject_id) body.set("subject_id", subject_id);
    return apiRequest<DocumentUploadResult>("/documents", {
      method: "POST",
      body,
    });
  },
  delete: (id: string) =>
    apiRequest<void>(`/documents/${id}`, { method: "DELETE" }),
  download: (id: string) =>
    apiRequest<Blob>(`/documents/${id}/file`, { responseType: "blob" }),
  content: (id: string, signal?: AbortSignal) =>
    apiRequest<WordDocumentContent>(
      `/documents/${encodeURIComponent(id)}/content`,
      { signal },
    ),
  preview: (id: string, signal?: AbortSignal) =>
    apiRequest<NativeWordPreview>(
      `/documents/${encodeURIComponent(id)}/preview`,
      { signal },
    ),
  previewPage: (
    id: string,
    pageNumber: number,
    previewId: string,
    signal?: AbortSignal,
  ) =>
    apiRequest<Blob>(
      `/documents/${encodeURIComponent(id)}/preview/pages/${pageNumber}?${new URLSearchParams({ preview_id: previewId })}`,
      { signal, responseType: "blob" },
    ),
};
