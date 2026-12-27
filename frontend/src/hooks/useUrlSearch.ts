import { useState, useEffect, useRef } from "react";
export function useUrlSearch(
  value: string,
  context: string,
  commit: (value: string) => void,
) {
  const [draft, setDraft] = useState(value);
  const timer = useRef<number | undefined>(undefined);
  const commitRef = useRef(commit);
  commitRef.current = commit;
  useEffect(() => {
    window.clearTimeout(timer.current);
    setDraft(value);
    return () => window.clearTimeout(timer.current);
  }, [value, context]);
  function change(next: string) {
    setDraft(next);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(
      () => commitRef.current(next.trim()),
      350,
    );
  }
  return [draft, change] as const;
}
