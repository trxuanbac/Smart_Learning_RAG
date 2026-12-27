import { apiRequest } from "./http";
import type { StudyItem, StudySet } from "./learningApi";

const base = "/study-sets";
type Entry = { id: string; item: StudyItem };
type Deleted = {
  id: string;
  title: string;
  deleted_at: string;
  kind: "bank" | "set";
  subject_id: string;
};
export const libraryApi = {
  bank: (subject: string) => apiRequest<Entry[]>(base + "/bank/" + subject),
  save: (subject: string, items: StudyItem[]) =>
    apiRequest<string[]>(base + "/bank/" + subject, {
      method: "POST",
      body: items,
    }),
  edit: (id: string, item: StudyItem) =>
    apiRequest<Entry>(base + "/bank/items/" + id, {
      method: "PUT",
      body: item,
    }),
  remove: (id: string) =>
    apiRequest<void>(base + "/bank/items/" + id, { method: "DELETE" }),
  trash: () => apiRequest<Deleted[]>(base + "/trash"),
  restore: (id: string) =>
    apiRequest<{ id: string }>(base + "/trash/" + id + "/restore", {
      method: "POST",
    }),
  history: (id: string) =>
    apiRequest<StudySet[]>(base + "/" + id + "/versions"),
  recover: (id: string, version: string) =>
    apiRequest<{ id: string }>(
      base + "/" + id + "/versions/" + version + "/restore",
      { method: "POST" },
    ),
  rewrite: (subject: string, item: StudyItem) =>
    apiRequest<StudyItem>(base + "/rewrite?subject_id=" + subject, {
      method: "POST",
      body: item,
    }),
  template: () =>
    apiRequest<Blob>(base + "/excel/template", { responseType: "blob" }),
  excel: (subject: string, document: string, file: File) => {
    const body = new FormData();
    body.append("file", file);
    return apiRequest<StudyItem[]>(
      base + "/excel/import?subject_id=" + subject + "&document_id=" + document,
      { method: "POST", body },
    );
  },
};
