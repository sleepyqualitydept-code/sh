import fs from 'node:fs';
import path from 'node:path';

const migrationDir = 'supabase/proposed-migrations';
const verificationDir = 'supabase/verification';
const migrations = fs.readdirSync(migrationDir).filter((name) => name.endsWith('.sql')).sort();
const verifications = fs.readdirSync(verificationDir).filter((name) => name.endsWith('.sql')).sort();
const failures = [];

if (migrations.length === 0) failures.push('No proposed migrations found');
for (const name of migrations) {
  const sql = fs.readFileSync(path.join(migrationDir, name), 'utf8');
  if (!/(REVIEW[_ ]ONLY|DO NOT EXECUTE|DO NOT RUN)/i.test(sql.slice(0, 700)) && !/REVIEW_ONLY/i.test(name)) failures.push(`${name}: missing review-only safety label`);
  if (!/^\s*(?:--[^\n]*\n\s*)*BEGIN\s*;/im.test(sql)) failures.push(`${name}: missing explicit transaction BEGIN`);
  if (!/\bCOMMIT\s*;/i.test(sql)) failures.push(`${name}: missing transaction COMMIT`);
  if (/\b(DROP\s+(TABLE|SCHEMA|DATABASE)|TRUNCATE\s+TABLE)\b/i.test(sql.replace(/--.*$/gm, ''))) {
    failures.push(`${name}: destructive DDL/DML keyword detected`);
  }
}

for (const name of verifications) {
  const sql = fs.readFileSync(path.join(verificationDir, name), 'utf8');
  if (!/\b(SELECT|WITH|DO)\b/i.test(sql)) failures.push(`${name}: no recognizable verification statement`);
  if (/\b(INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM|DROP\s+|TRUNCATE\s+)/i.test(sql.replace(/--.*$/gm, ''))) {
    failures.push(`${name}: verification file appears to mutate data/schema`);
  }
}

const migrationIds = new Set(migrations.map((name) => name.match(/_(\d{3})_/)?.[1]).filter(Boolean));
const verificationIds = new Set(verifications.map((name) => name.match(/_(\d{3})_/)?.[1]).filter(Boolean));
for (const id of migrationIds) {
  if (!verificationIds.has(id)) failures.push(`Migration ${id} has no numbered verification file`);
}

if (failures.length) {
  console.error('FAIL: migration package integrity');
  for (const failure of failures) console.error(` - ${failure}`);
  process.exit(1);
}
console.log(JSON.stringify({ status: 'PASS', migrations: migrations.length, verificationScripts: verifications.length, migrationIds: [...migrationIds].sort() }, null, 2));
