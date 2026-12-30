// PostgREST can cap a result below the requested range. Advance by the
// returned count and stop on an empty page rather than truncating a report.
export async function analyticsPages<T>(
  page: (start: number, end: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await page(rows.length, rows.length + 999);
    if (error) throw error;
    if (!data?.length) return rows;
    rows.push(...data);
  }
}
