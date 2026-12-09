import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { useDocumentSearch } from "./useDocumentSearch";

test("a newer query cancels old work and only its actual matches can navigate", async () => {
  let finishOld!: (value: {
    results: { id: string; label: string; snippet: string }[];
  }) => void;
  const queries: { query: string; signal: AbortSignal }[] = [];
  const search = vi.fn(async (query: string, signal: AbortSignal) => {
    queries.push({ query, signal });
    if (query === "old")
      return new Promise<{
        results: { id: string; label: string; snippet: string }[];
      }>((resolve) => {
        finishOld = resolve;
      });
    return {
      results: [{ id: "new", label: "Trang 3", snippet: "new evidence" }],
    };
  });
  const navigate = vi.fn();
  const { result } = renderHook(() =>
    useDocumentSearch("document", search, navigate),
  );
  act(() => {
    result.current.setOpen(true);
    result.current.setQuery("old");
  });
  await waitFor(() => expect(search).toHaveBeenCalledTimes(1));
  act(() => result.current.setQuery("new"));
  await waitFor(() => expect(result.current.results[0]?.id).toBe("new"));
  expect(queries[0].signal.aborted).toBe(true);
  await act(async () =>
    finishOld({
      results: [{ id: "old", label: "Trang 1", snippet: "old evidence" }],
    }),
  );
  expect(result.current.results[0].id).toBe("new");
  expect(navigate).toHaveBeenCalledTimes(1);
  expect(navigate).toHaveBeenCalledWith(expect.objectContaining({ id: "new" }));
});
