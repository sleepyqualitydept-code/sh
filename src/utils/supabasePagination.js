/**
 * Read every row from a Supabase/PostgREST query in deterministic pages.
 * The queryFactory must return a fresh, ordered query builder on every call.
 * This avoids silent PostgREST row-cap truncation in stock/reservation/readiness reports.
 */
export async function fetchAllSupabasePages(queryFactory, pageSize = 1000) {
  if (typeof queryFactory !== 'function') throw new TypeError('SUPABASE_QUERY_FACTORY_REQUIRED');
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 1000) throw new RangeError('SUPABASE_PAGE_SIZE_INVALID');

  const rows = [];
  let offset = 0;
  while (true) {
    const { data, error } = await queryFactory().range(offset, offset + pageSize - 1);
    if (error) throw new Error(error.message || 'SUPABASE_PAGINATED_READ_FAILED');
    const page = Array.isArray(data) ? data : [];
    rows.push(...page);
    if (page.length < pageSize) return rows;
    offset += pageSize;
  }
}
