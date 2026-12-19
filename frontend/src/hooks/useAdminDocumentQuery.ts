import { useEffect, useLayoutEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import type { DocumentFilters } from "../api/documentApi";
import type {
  DocumentProcessingStatus,
  DocumentVisibility,
} from "../types/domain";

export interface AdminDocumentQuery {
  tab: "shared" | "private" | "mine";
  q: string;
  uploader_id: string;
  processing_status: DocumentProcessingStatus | "";
  visibility: DocumentVisibility | "";
  subject_id: string;
  file_type: "PDF" | "DOC" | "DOCX" | "";
  date_from: string;
  date_to: string;
  page: number;
  page_size: 20 | 50 | 100;
  owners_q: string;
  owners_page: number;
}
export interface AdminDocumentQueryUpdateOptions {
  replace?: boolean;
  resetPage?: boolean;
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const defaults: AdminDocumentQuery = {
  tab: "shared",
  q: "",
  uploader_id: "",
  processing_status: "",
  visibility: "",
  subject_id: "",
  file_type: "",
  date_from: "",
  date_to: "",
  page: 1,
  page_size: 20,
  owners_q: "",
  owners_page: 1,
};
function pageNumber(value: string | null): number {
  return value && /^\d+$/.test(value) && Number.isSafeInteger(Number(value))
    ? Math.max(1, Math.min(Number(value), 100_000))
    : 1;
}
function calendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < "0001-01-01") return false;
  const date = new Date(`${value}T00:00:00Z`);
  return (
    Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}
/** Parse untrusted URL values without weakening the selected tab's constraints. */
export function readAdminDocumentQuery(
  params: URLSearchParams,
  adminId: string,
) {
  const warnings: string[] = [];
  const tab = params.get("tab");
  const status = params.get("processing_status")?.toUpperCase() ?? "";
  const visibility = params.get("visibility")?.toUpperCase() ?? "";
  const file = params.get("file_type")?.toUpperCase() ?? "";
  const query: AdminDocumentQuery = {
    ...defaults,
    tab: tab === "private" || tab === "mine" ? tab : "shared",
    q: (params.get("q") ?? "").trim().slice(0, 255),
    owners_q: (params.get("owners_q") ?? "").trim().slice(0, 255),
    uploader_id: uuid.test(params.get("uploader_id") ?? "")
      ? params.get("uploader_id")!
      : "",
    subject_id: uuid.test(params.get("subject_id") ?? "")
      ? params.get("subject_id")!
      : "",
    processing_status: ["UPLOADED", "PROCESSING", "READY", "FAILED"].includes(
      status,
    )
      ? (status as DocumentProcessingStatus)
      : "",
    visibility: ["PRIVATE", "SUBJECT", "PUBLIC"].includes(visibility)
      ? (visibility as DocumentVisibility)
      : "",
    file_type: ["PDF", "DOC", "DOCX"].includes(file)
      ? (file as AdminDocumentQuery["file_type"])
      : "",
    date_from: params.get("date_from") ?? "",
    date_to: params.get("date_to") ?? "",
    page: pageNumber(params.get("page")),
    owners_page: pageNumber(params.get("owners_page")),
    page_size: ["20", "50", "100"].includes(params.get("page_size") ?? "")
      ? (Number(params.get("page_size")) as AdminDocumentQuery["page_size"])
      : 20,
  };
  if (query.tab === "private") {
    query.visibility = "PRIVATE";
    query.subject_id = "";
  }
  if (query.tab === "shared" && query.visibility === "PRIVATE")
    query.visibility = "";
  if (query.tab === "mine") query.uploader_id = adminId;
  if (
    (query.date_from && !calendarDate(query.date_from)) ||
    (query.date_to && !calendarDate(query.date_to)) ||
    (query.date_from && query.date_to && query.date_from > query.date_to)
  ) {
    query.date_from = "";
    query.date_to = "";
    warnings.push(
      "Khoảng ngày chưa hợp lệ. Hãy chọn ngày bắt đầu không sau ngày kết thúc.",
    );
  }
  return { query, warnings };
}
export function encodeAdminDocumentQuery(
  query: AdminDocumentQuery,
): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (key === "tab" || value !== defaults[key as keyof AdminDocumentQuery])
      params.set(key, String(value));
  }
  return params;
}
export function adminDocumentFilters(
  query: AdminDocumentQuery,
): DocumentFilters & { q?: string } {
  return {
    ...(query.tab === "shared" ? { shared_only: true } : {}),
    ...(query.q ? { q: query.q } : {}),
    ...(query.uploader_id ? { uploader_id: query.uploader_id } : {}),
    ...(query.visibility ? { visibility: query.visibility } : {}),
    ...(query.processing_status
      ? { processing_status: query.processing_status }
      : {}),
    ...(query.subject_id ? { subject_id: query.subject_id } : {}),
    ...(query.file_type ? { file_type: query.file_type } : {}),
    ...(query.date_from ? { date_from: query.date_from } : {}),
    ...(query.date_to ? { date_to: query.date_to } : {}),
  };
}
/** URL is the authoritative list context, including independent owner-directory paging. */
export function useAdminDocumentQuery(adminId: string) {
  const [params, setParams] = useSearchParams();
  const { query, warnings } = readAdminDocumentQuery(params, adminId);
  const canonical = encodeAdminDocumentQuery(query).toString();
  const current = params.toString();
  useEffect(() => {
    if (current !== canonical) setParams(canonical, { replace: true });
  }, [canonical, current, setParams]);
  // React Router hands a functional update the URL of the last render, so
  // two changes before a re-render (a subject, then a sharing scope) would
  // drop the first. Each change builds on the newest URL instead.
  const latest = useRef(params);
  useLayoutEffect(() => {
    latest.current = params;
  }, [params]);
  function setQuery(
    patch: Partial<AdminDocumentQuery>,
    options: AdminDocumentQueryUpdateOptions = {},
  ) {
    setParams(
      () => {
        const before = readAdminDocumentQuery(latest.current, adminId).query;
        const tabChange = patch.tab !== undefined && patch.tab !== before.tab;
        const next = { ...(tabChange ? defaults : before), ...patch };
        const changedFilter = Object.keys(patch).some(
          (key) => !["page", "owners_page", "owners_q"].includes(key),
        );
        if (
          options.resetPage !== false &&
          changedFilter &&
          patch.page === undefined
        )
          next.page = 1;
        if (patch.owners_q !== undefined && patch.owners_page === undefined)
          next.owners_page = 1;
        const safe = readAdminDocumentQuery(
          encodeAdminDocumentQuery(next),
          adminId,
        ).query;
        latest.current = encodeAdminDocumentQuery(safe);
        return latest.current;
      },
      { replace: options.replace ?? false },
    );
  }
  function clearFilters() {
    setQuery({ ...defaults, tab: query.tab, page_size: query.page_size });
  }
  return {
    query,
    setQuery,
    clearFilters,
    warnings,
    filters: adminDocumentFilters(query),
    documentOffset: (query.page - 1) * query.page_size,
    ownersOffset: (query.owners_page - 1) * query.page_size,
    limit: query.page_size,
  };
}
