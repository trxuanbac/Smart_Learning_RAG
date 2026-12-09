import { useCallback, useEffect, useRef, useState } from "react";
import type { CollectionPage, PageOptions } from "../api/page";

/** A result belongs to an exact filter/page context; late responses cannot replace it. */
export function useCollectionPage<T>(
  key: string,
  loader: (options: PageOptions) => Promise<CollectionPage<T>>,
  limit = 20,
) {
  const loaderRef = useRef(loader);
  loaderRef.current = loader;
  const [position, setPosition] = useState({ key, offset: 0 });
  const offset = position.key === key ? position.offset : 0;
  useEffect(() => {
    setPosition((previous) =>
      previous.key === key ? previous : { key, offset: 0 },
    );
  }, [key]);
  const requestKey = JSON.stringify([key, offset, limit]);
  const [result, setResult] = useState<{
    key: string;
    data?: CollectionPage<T>;
    error: string;
    loading: boolean;
  }>({ key: requestKey, error: "", loading: true });
  const [version, setVersion] = useState(0);
  const setOffset = useCallback(
    (next: number) => setPosition({ key, offset: Math.max(0, next) }),
    [key],
  );
  const reload = useCallback(() => setVersion((value) => value + 1), []);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setResult((previous) => ({
      key: requestKey,
      data: previous.key === requestKey ? previous.data : undefined,
      error: "",
      loading: true,
    }));
    void loaderRef
      .current({ offset, limit, signal: controller.signal })
      .then((data) => {
        if (!active) return;
        if (offset > 0 && offset >= data.total) {
          setOffset(Math.max(0, Math.ceil(data.total / limit) - 1) * limit);
          return;
        }
        setResult({ key: requestKey, data, error: "", loading: false });
      })
      .catch((failure: unknown) => {
        if (active)
          setResult((previous) => ({
            ...previous,
            error:
              failure instanceof Error
                ? failure.message
                : "Không tải được danh sách.",
            loading: false,
          }));
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [requestKey, key, offset, limit, version, setOffset]);
  const current = result.key === requestKey;
  return {
    data: current ? result.data : undefined,
    error: current ? result.error : "",
    loading: !current || result.loading,
    offset,
    limit,
    setOffset,
    reload,
  };
}

export function useDebouncedValue<T>(value: T, delay = 250): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}
