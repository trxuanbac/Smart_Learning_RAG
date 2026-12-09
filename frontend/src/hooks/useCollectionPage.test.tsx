import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { useCollectionPage } from "./useCollectionPage";
import type { CollectionPage } from "../api/page";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

test("changing search aborts the old request and immediately hides another context's rows", async () => {
  const stale = deferred<CollectionPage<string>>();
  const load = vi
    .fn()
    .mockResolvedValueOnce({
      items: ["first"],
      total: 45,
      offset: 0,
      limit: 20,
    })
    .mockReturnValueOnce(stale.promise)
    .mockResolvedValue({ items: ["new"], total: 1, offset: 0, limit: 20 });
  const { result, rerender } = renderHook(
    ({ key }) => useCollectionPage<string>(key, load),
    { initialProps: { key: "all" } },
  );
  await waitFor(() => expect(result.current.data?.items).toEqual(["first"]));
  act(() => result.current.setOffset(20));
  expect(result.current.data).toBeUndefined();
  rerender({ key: "new-search" });
  await waitFor(() => expect(result.current.data?.items).toEqual(["new"]));
  expect(result.current.offset).toBe(0);
  expect(load.mock.calls[1][0].signal.aborted).toBe(true);
  await act(async () =>
    stale.resolve({ items: ["stale"], total: 45, offset: 20, limit: 20 }),
  );
  expect(result.current.data?.items).toEqual(["new"]);
  rerender({ key: "all" });
  expect(result.current.offset).toBe(0);
  await waitFor(() => expect(result.current.data?.items).toEqual(["new"]));
});

test("a removed final page returns to the last valid page", async () => {
  const load = vi
    .fn()
    .mockResolvedValueOnce({
      items: ["first"],
      total: 21,
      offset: 0,
      limit: 20,
    })
    .mockResolvedValueOnce({ items: [], total: 20, offset: 20, limit: 20 })
    .mockResolvedValue({
      items: ["remaining"],
      total: 20,
      offset: 0,
      limit: 20,
    });
  const { result } = renderHook(() => useCollectionPage<string>("all", load));
  await waitFor(() => expect(result.current.data?.total).toBe(21));
  act(() => result.current.setOffset(20));
  await waitFor(() =>
    expect(result.current.data?.items).toEqual(["remaining"]),
  );
  expect(result.current.offset).toBe(0);
});
