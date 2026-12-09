import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const sqlPath = path.join(
  process.cwd(),
  'supabase/operations/release-freeze/SLEEPEE_RELEASE_SCHEMA_INVENTORY_READ_ONLY.sql'
);
const raw = fs.readFileSync(sqlPath, 'utf8');
const sql = raw
  .replace(/--[^\r\n]*/g, '')
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .trim();
const statements = sql.split(';').map((statement) => statement.trim()).filter(Boolean);

assert.equal(statements.length, 3, 'Inventory must remain a single read-only transaction with one query');
assert.match(statements[0], /^BEGIN\s+TRANSACTION\s+READ\s+ONLY$/i);
assert.match(statements[1], /^WITH\b[\s\S]*\bSELECT\s+jsonb_pretty\s*\(/i);
assert.match(statements[2], /^COMMIT$/i);

for (const statement of statements) {
  const firstKeyword = statement.match(/^([A-Za-z]+)/)?.[1]?.toUpperCase();
  assert.ok(['BEGIN', 'WITH', 'COMMIT'].includes(firstKeyword), `Unexpected SQL statement: ${firstKeyword}`);
}

for (const forbidden of [
  /^\s*(?:INSERT|UPDATE|DELETE|MERGE|CREATE|ALTER|DROP|TRUNCATE|GRANT|REVOKE|DO|CALL)\b/im,
  /\bSELECT\s+.+\s+FOR\s+(?:UPDATE|SHARE)\b/i
]) {
  assert.equal(forbidden.test(sql), false, `Read-only inventory contains forbidden SQL pattern: ${forbidden}`);
}

assert.match(sql, /pg_policies[\s\S]*schemaname\s+IN\s*\('public',\s*'storage'\)/i);
assert.match(sql, /tracked_schemas[\s\S]*ARRAY\['public',\s*'storage'\]/i);
assert.match(sql, /transaction_read_only/);
assert.match(sql, /pg_get_functiondef/);
assert.match(sql, /pg_publication_tables/);
assert.match(sql, /storage\.buckets/);

console.log(JSON.stringify({
  status: 'PASS',
  statements: statements.length,
  transaction: 'READ ONLY',
  trackedSchemas: ['public', 'storage'],
  checks: 10
}, null, 2));
