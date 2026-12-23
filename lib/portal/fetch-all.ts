/** Supabase returns at most 1000 rows per request and does not say that it cut the rest off. */
const PAGE = 1000;

type Page = { data: unknown[] | null; error: unknown };

/** Reads up to `max` rows in pages. The query must have a stable order, otherwise rows repeat or go missing. */
export async function fetchAll(page: (from: number, to: number) => PromiseLike<Page>, max: number): Promise<{ data: Record<string, unknown>[]; error: unknown }> {
  const rows: unknown[] = [];
  while (rows.length < max) {
    const size = Math.min(PAGE, max - rows.length);
    const { data, error } = await page(rows.length, rows.length + size - 1);
    if (error) return { data: [], error };
    rows.push(...(data ?? []));
    if ((data?.length ?? 0) < size) break;
  }
  return { data: rows as Record<string, unknown>[], error: null };
}
