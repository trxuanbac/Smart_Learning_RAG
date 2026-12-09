import { apiRequest, queryString, ApiError } from "./http";

export interface CollectionPage<T> {
  items: T[];
  total: number;
  offset: number;
  limit: number;
}
export interface PageOptions {
  q?: string;
  offset?: number;
  limit?: number;
  signal?: AbortSignal;
}

/** Fetch one authorized page; complete catalog loading remains in collection(). */
export async function collectionPage<T>(
  path: string,
  options: PageOptions &
    Record<string, string | number | AbortSignal | undefined> = {},
): Promise<CollectionPage<T>> {
  const { signal, offset = 0, limit = 20, ...filters } = options;
  const response = await apiRequest<Response>(
    `${path}${queryString({ ...filters, offset, limit } as Record<string, string | number | undefined>)}`,
    { signal, responseType: "response" },
  );
  const items: T[] = await response.json();
  const count = response.headers.get("X-Total-Count");
  const total = count !== null ? Number(count) : NaN;
  if (!Array.isArray(items) || !Number.isSafeInteger(total) || total < 0)
    throw new ApiError(
      0,
      "Chưa đọc được tổng số kết quả. Vui lòng làm mới danh sách.",
    );
  return { items, total, offset, limit };
}
