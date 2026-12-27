type Page<T> = { data: T[] | null; error: { message: string } | null };

const PAGE = 1000;

/**
 * Reads every row of a query. Supabase returns at most 1,000 rows per request
 * whatever `.limit()` says, so longer lists are read in parts. `build` must
 * return a new query each time, sorted by something unique (end with "id").
 */
export async function fetchAll<T>(
  build: () => { range(from: number, to: number): PromiseLike<Page<T>> },
  max = 20000,
): Promise<{ data: T[]; error: { message: string } | null }> {
  const data: T[] = [];
  while (data.length < max) {
    const from = data.length;
    const res = await build().range(from, Math.min(from + PAGE, max) - 1);
    if (res.error) return { data, error: res.error };
    data.push(...(res.data ?? []));
    if ((res.data?.length ?? 0) < PAGE) break;
  }
  return { data, error: null };
}
