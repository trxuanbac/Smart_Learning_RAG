import { useCallback, useEffect, useState } from "react";
import type { DependencyList } from "react";
/** Ignore stale completions when filters or routes change. */
export function useAsync<T>(
  loader: () => Promise<T>,
  dependencies: DependencyList = [],
) {
  const [data, setData] = useState<T>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((value) => value + 1), []);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    void loader()
      .then((value) => {
        if (active) setData(value);
      })
      .catch((failure) => {
        if (active)
          setError(
            failure instanceof Error
              ? failure.message
              : "Không tải được dữ liệu.",
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [version, ...dependencies]);
  return { data, loading, error, reload };
}
