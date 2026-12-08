import assert from 'node:assert/strict';
import { fetchAllSupabasePages } from '../src/utils/supabasePagination.js';

const values = Array.from({ length: 2507 }, (_, index) => ({ id: index + 1 }));
const calls = [];
const rows = await fetchAllSupabasePages(() => ({
  async range(from, to) {
    calls.push([from, to]);
    return { data: values.slice(from, to + 1), error: null };
  }
}), 1000);
assert.equal(rows.length, 2507);
assert.deepEqual(calls, [[0, 999], [1000, 1999], [2000, 2999]]);
assert.equal(rows[0].id, 1);
assert.equal(rows.at(-1).id, 2507);
await assert.rejects(() => fetchAllSupabasePages(null), /SUPABASE_QUERY_FACTORY_REQUIRED/);
await assert.rejects(() => fetchAllSupabasePages(() => ({}), 0), /SUPABASE_PAGE_SIZE_INVALID/);
await assert.rejects(() => fetchAllSupabasePages(() => ({ range: async () => ({ data: null, error: { message: 'db failure' } }) })), /db failure/);
console.log('PASS: deterministic paginated reads preserve every row, validate page size and propagate database errors.');
