import { useCallback, useEffect, useRef, useState } from "react";
import { documentApi } from "../api/documentApi";
import { ApiError } from "../api/http";
import type { DocumentFilters } from "../api/documentApi";
import type { Document } from "../types/domain";
import { pushToast } from "../utils/toastStore";

function isActive(document: Document) {
  return (
    document.processing_status === "UPLOADED" ||
    document.processing_status === "PROCESSING"
  );
}
/** A job seen running that is now done gets one background toast. */
function announceFinished(previous: Document | undefined, next: Document) {
  if (!previous || !isActive(previous) || isActive(next)) return;
  if (next.processing_status === "READY")
    pushToast({
      tone: "success",
      title: "Tài liệu đã sẵn sàng hỏi đáp",
      detail: next.file_name,
    });
  else if (next.processing_status === "FAILED")
    pushToast({
      tone: "error",
      title: "Xử lý tài liệu thất bại",
      detail: next.file_name,
    });
}
type ProcessingFilters = DocumentFilters & { q?: string };
export interface DocumentProcessingOptions {
  enabled?: boolean;
  offset?: number;
  limit?: number;
  onOffsetChange?: (offset: number) => void;
}
function matches(document: Document, filters: ProcessingFilters) {
  const uploaded = Date.parse(document.created_at);
  const from = filters.date_from
    ? Date.parse(`${filters.date_from}T00:00:00+07:00`)
    : undefined;
  const until = filters.date_to
    ? Date.parse(`${filters.date_to}T00:00:00+07:00`) + 86_400_000
    : undefined;
  return (
    (!filters.shared_only || document.visibility !== "PRIVATE") &&
    (!filters.file_type ||
      document.file_name
        .toLowerCase()
        .endsWith(`.${filters.file_type.toLowerCase()}`)) &&
    (from === undefined || uploaded >= from) &&
    (until === undefined || uploaded < until) &&
    (!filters.subject_id || document.subject_id === filters.subject_id) &&
    (!filters.uploader_id || document.uploader_id === filters.uploader_id) &&
    (!filters.visibility || document.visibility === filters.visibility) &&
    (!filters.processing_status ||
      document.processing_status === filters.processing_status) &&
    (!filters.q ||
      document.file_name
        .toLocaleLowerCase("vi")
        .includes(filters.q.toLocaleLowerCase("vi")))
  );
}

/** Keep known jobs alive across filters; polling never replaces the table with a loader. */
export function useDocumentProcessing(
  filters: ProcessingFilters,
  ownerKey = "",
  options: DocumentProcessingOptions = {},
) {
  const enabled = options.enabled ?? true;
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const filtersKey = JSON.stringify(filters);
  const contextKey = JSON.stringify([ownerKey, filtersKey, enabled]);
  const ownerRef = useRef(ownerKey);
  ownerRef.current = ownerKey;
  const [position, setPosition] = useState({ key: contextKey, offset: 0 });
  const offset =
    options.offset ?? (position.key === contextKey ? position.offset : 0);
  useEffect(() => {
    setPosition((previous) =>
      previous.key === contextKey ? previous : { key: contextKey, offset: 0 },
    );
  }, [contextKey]);
  const limit = options.limit ?? 20;
  const requestKey = JSON.stringify([contextKey, offset, limit]);
  const requestKeyRef = useRef(requestKey);
  requestKeyRef.current = requestKey;
  const [dataKey, setDataKey] = useState("");
  const [total, setTotal] = useState<number>();
  const [pageIds, setPageIds] = useState<string[]>([]);
  const setOffset = useCallback(
    (value: number) => {
      const next = Math.max(0, value);
      if (
        optionsRef.current.offset !== undefined &&
        optionsRef.current.onOffsetChange
      )
        optionsRef.current.onOffsetChange(next);
      else setPosition({ key: contextKey, offset: next });
    },
    [contextKey],
  );
  const filtersRef = useRef(filters);
  filtersRef.current = filters;
  const known = useRef(new Map<string, Document>());
  const revisions = useRef(new Map<string, number>());
  const updateContexts = useRef(new Map<string, string>());
  const revision = useRef(0);
  const mounted = useRef(false);
  const [data, setData] = useState<Document[]>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [pollError, setPollError] = useState("");
  const [version, setVersion] = useState(0);
  const [activeKey, setActiveKey] = useState("[]");
  const reload = useCallback(() => setVersion((value) => value + 1), []);
  const track = useCallback(() => {
    setActiveKey(
      JSON.stringify(
        [...known.current.values()]
          .filter(isActive)
          .map((document) => document.id)
          .sort(),
      ),
    );
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    known.current.clear();
    revisions.current.clear();
    updateContexts.current.clear();
    setData(undefined);
    setActiveKey("[]");
  }, [ownerKey]);

  const update = useCallback(
    (documents: Document[]) => {
      if (!mounted.current || ownerRef.current !== ownerKey) return;
      for (const document of documents) {
        announceFinished(known.current.get(document.id), document);
        known.current.set(document.id, document);
        revisions.current.set(document.id, ++revision.current);
        updateContexts.current.set(document.id, requestKeyRef.current);
      }
      setData((previous) => {
        const rows = new Map(
          previous?.map((document) => [document.id, document]),
        );
        for (const document of documents) rows.set(document.id, document);
        return [...rows.values()].filter((document) =>
          matches(document, filtersRef.current),
        );
      });
      track();
    },
    [track, ownerKey],
  );
  const upsert = useCallback(
    (document: Document) => {
      update([document]);
      reload();
    },
    [update, reload],
  );
  const remove = useCallback(
    (id: string) => {
      if (!mounted.current || ownerRef.current !== ownerKey) return;
      known.current.delete(id);
      revisions.current.set(id, ++revision.current);
      setData((previous) => previous?.filter((document) => document.id !== id));
      track();
      reload();
    },
    [track, reload, ownerKey],
  );
  const refresh = useCallback(
    async (id: string) => {
      const started = revisions.current.get(id);
      const document = await documentApi.get(id);
      if (
        ownerRef.current === ownerKey &&
        revisions.current.get(id) === started
      )
        upsert(document);
    },
    [upsert, ownerKey],
  );

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    let current = true;
    const controller = new AbortController();
    const started = revision.current;
    const requestedFilters = JSON.parse(filtersKey) as ProcessingFilters;
    setLoading(true);
    setError("");
    void documentApi
      .listPage({
        ...requestedFilters,
        offset,
        limit,
        signal: controller.signal,
      })
      .then((page) => {
        if (!current) return;
        if (offset > 0 && offset >= page.total) {
          setOffset(Math.max(0, Math.ceil(page.total / limit) - 1) * limit);
          return;
        }
        const documents = page.items;
        const rows = new Map<string, Document>();
        for (const document of documents) {
          // Metadata received after this list request wins, including local deletion.
          const latest = known.current.get(document.id);
          const hasRevision = revisions.current.has(document.id);
          if (hasRevision && !latest) continue;
          if (
            (revisions.current.get(document.id) ?? 0) > started ||
            (latest && hasRevision && latest.updated_at >= document.updated_at)
          ) {
            if (latest) rows.set(latest.id, latest);
          } else {
            announceFinished(latest, document);
            known.current.set(document.id, document);
            rows.set(document.id, document);
          }
        }
        for (const document of known.current.values()) {
          if (
            isActive(document) ||
            updateContexts.current.get(document.id) === requestKey ||
            (revisions.current.get(document.id) ?? 0) > started
          )
            rows.set(document.id, document);
        }
        setData(
          [...rows.values()].filter((document) =>
            matches(document, requestedFilters),
          ),
        );
        setDataKey(requestKey);
        setTotal(page.total);
        setPageIds(documents.map((document) => document.id));
        track();
      })
      .catch((failure: unknown) => {
        if (current)
          setError(
            failure instanceof Error
              ? failure.message
              : "Không tải được tài liệu.",
          );
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
      controller.abort();
    };
  }, [
    filtersKey,
    contextKey,
    requestKey,
    offset,
    limit,
    enabled,
    version,
    track,
    setOffset,
  ]);

  useEffect(() => {
    if (!enabled) return;
    const ids = JSON.parse(activeKey) as string[];
    if (!ids.length) {
      setPollError("");
      return;
    }
    let disposed = false;
    let epoch = 0;
    let timer: number | undefined;
    let controller: AbortController | undefined;
    const visible = () => document.visibilityState !== "hidden";
    const schedule = () => {
      if (!disposed && visible())
        timer = window.setTimeout(() => void poll(), 2_000);
    };
    async function poll() {
      const requestEpoch = epoch;
      const started = ids.map((id) => revisions.current.get(id));
      controller = new AbortController();
      const signal = controller.signal;
      const results: PromiseSettledResult<Document>[] = new Array(ids.length);
      let next = 0;
      async function loadNext() {
        while (
          next < ids.length &&
          !disposed &&
          requestEpoch === epoch &&
          visible()
        ) {
          const index = next++;
          try {
            results[index] = {
              status: "fulfilled",
              value: await documentApi.get(ids[index], signal),
            };
          } catch (reason) {
            results[index] = { status: "rejected", reason };
          }
        }
      }
      await Promise.all(
        Array.from({ length: Math.min(4, ids.length) }, () => loadNext()),
      );
      if (disposed || requestEpoch !== epoch || !visible()) return;
      const updates: Document[] = [];
      let membershipChanged = false;
      let transientFailure = false;
      results.forEach((result, index) => {
        if (revisions.current.get(ids[index]) !== started[index]) return;
        if (result.status === "fulfilled") {
          const previous = known.current.get(result.value.id);
          if (
            previous &&
            matches(previous, filtersRef.current) !==
              matches(result.value, filtersRef.current)
          )
            membershipChanged = true;
          updates.push(result.value);
        } else if (
          result.reason instanceof ApiError &&
          [403, 404].includes(result.reason.status)
        )
          remove(ids[index]);
        else transientFailure = true;
      });
      if (updates.length) update(updates);
      if (membershipChanged) reload();
      setPollError(
        transientFailure
          ? "Chưa cập nhật được tiến độ. Hệ thống sẽ tự thử lại."
          : "",
      );
      schedule();
    }
    function visibilityChanged() {
      epoch++;
      window.clearTimeout(timer);
      controller?.abort();
      if (visible()) schedule();
    }
    document.addEventListener("visibilitychange", visibilityChanged);
    schedule();
    return () => {
      disposed = true;
      window.clearTimeout(timer);
      controller?.abort();
      document.removeEventListener("visibilitychange", visibilityChanged);
    };
  }, [activeKey, update, remove, reload, ownerKey, enabled]);

  return {
    data:
      enabled && dataKey === requestKey
        ? data?.filter((document) => matches(document, filters))
        : undefined,
    loading:
      enabled && (dataKey !== requestKey || (loading && data === undefined)),
    refreshing: enabled && loading,
    total: enabled && dataKey === requestKey ? total : undefined,
    offset,
    limit,
    setOffset,
    trackedIds:
      enabled && dataKey === requestKey
        ? (data
            ?.filter((document) => !pageIds.includes(document.id))
            .map((document) => document.id) ?? [])
        : [],
    error,
    pollError,
    reload,
    upsert,
    remove,
    refresh,
  };
}
