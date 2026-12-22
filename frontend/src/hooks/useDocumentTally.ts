import { useEffect, useState } from "react";
import { documentApi, type DocumentStatusCounts } from "../api/documentApi";

/** Documents by processing stage in one request (GET /documents/status-counts).
 * `mine` counts the caller's own uploads; otherwise the admin overview counts
 * shared documents only. `version` refetches when the visible rows change. */
export function useDocumentTally(
  version: string,
  { enabled = true, mine = false }: { enabled?: boolean; mine?: boolean } = {},
) {
  const [tally, setTally] = useState<DocumentStatusCounts | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    documentApi
      .statusCounts(controller.signal, mine)
      .then(setTally)
      .catch(() => {
        if (!controller.signal.aborted) setTally(null);
      });
    return () => controller.abort();
  }, [version, enabled, mine]);
  return tally;
}
