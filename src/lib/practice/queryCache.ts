// Module-level cache for local Practice queries. Lives across
// in-app navigations, dies on hard refresh — perfect for "instant on second
// visit in this tab" without making the data ever go stale across reloads.
// 5-minute TTL covers the common "I came back to this page" window.
const QUERY_CACHE = new Map<string, { at: number; rows: any[] }>();
const QUERY_TTL_MS = 5 * 60 * 1000;

export async function cachedRows<T = any>(
  key: string,
  fetcher: () => PromiseLike<{ data: T[] | null; error: any }>
): Promise<T[]> {
  const hit = QUERY_CACHE.get(key);
  if (hit && Date.now() - hit.at < QUERY_TTL_MS) {
    return hit.rows as T[];
  }
  const { data, error } = await fetcher();
  if (error || !data) return (hit?.rows as T[]) ?? [];
  QUERY_CACHE.set(key, { at: Date.now(), rows: data });
  return data;
}
