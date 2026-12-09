import { useEffect, useRef, useState } from "react";
export type DocumentSearchHit = { id: string; label: string; snippet: string };
export type DocumentSearchOutcome<T> = { results: T[]; warnings?: string[] };
export type DocumentSearcher<T> = (
  query: string,
  signal: AbortSignal,
  onProgress: (label: string) => void,
) => Promise<DocumentSearchOutcome<T>>;

/** Debounced, cancellable search. A stale source/query never navigates a current reader. */
export function useDocumentSearch<T extends DocumentSearchHit>(
  sourceKey: string,
  search: DocumentSearcher<T>,
  onSelect: (hit: T) => void,
) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [pending, setPending] = useState(false);
  const [results, setResults] = useState<T[]>([]);
  const [current, setCurrent] = useState(0);
  const [navigationVersion, setNavigationVersion] = useState(0);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState("");
  const owner = useRef(sourceKey);
  owner.current = sourceKey;
  const selectRef = useRef(onSelect);
  selectRef.current = onSelect;
  useEffect(() => {
    setOpen(false);
    setQuery("");
    setResults([]);
    setError("");
    setWarnings([]);
  }, [sourceKey]);
  useEffect(() => {
    const controller = new AbortController();
    setResults([]);
    setCurrent(0);
    setWarnings([]);
    setError("");
    setProgress("");
    if (!open || !query.trim()) {
      setPending(false);
      return () => controller.abort();
    }
    setPending(true);
    const timer = window.setTimeout(() => {
      void search(query, controller.signal, (label) => {
        if (!controller.signal.aborted && owner.current === sourceKey)
          setProgress(label);
      })
        .then((outcome) => {
          if (controller.signal.aborted || owner.current !== sourceKey) return;
          setResults(outcome.results);
          setWarnings(outcome.warnings ?? []);
          if (outcome.results[0]) {
            setNavigationVersion((value) => value + 1);
            selectRef.current(outcome.results[0]);
          }
        })
        .catch((failure) => {
          if (!controller.signal.aborted && owner.current === sourceKey)
            setError(
              failure instanceof Error
                ? failure.message
                : "Không tìm kiếm được tài liệu.",
            );
        })
        .finally(() => {
          if (!controller.signal.aborted && owner.current === sourceKey)
            setPending(false);
        });
    }, 180);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [open, query, sourceKey, search]);
  function select(index: number) {
    if (!results.length || pending) return;
    const next = (index + results.length) % results.length;
    setCurrent(next);
    setNavigationVersion((value) => value + 1);
    selectRef.current(results[next]);
  }
  return {
    open,
    setOpen,
    query,
    setQuery: (value: string) => setQuery(value.slice(0, 256)),
    pending,
    results,
    current,
    navigationVersion,
    select,
    warnings,
    error,
    progress,
  };
}
