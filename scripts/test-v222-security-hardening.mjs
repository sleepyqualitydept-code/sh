import fs from 'node:fs';
const migration = fs.readFileSync('supabase/proposed-migrations/20261208_038_security_definer_fail_closed_REVIEW_ONLY.sql','utf8');
const checks = [
  ['hardening patch contains fail-closed role guards', /v_role\s+IS NULL\s+OR\s+v_role\s+NOT IN/i.test(migration)],
  ['Administrator guards are NULL-safe', /IS DISTINCT FROM\s+'Administrator'/i.test(migration)],
  ['replacement RPC has explicit role guard', /FUNCTION\s+public\.create_replacement_request_for_case_v1[\s\S]*?v_role\s*:=\s*public\.get_current_user_role\(\)[\s\S]*?v_role\s+IS NULL\s+OR\s+v_role\s+NOT IN/i.test(migration)],
  ['service case and replacement enforce known warranty ownership', (migration.match(/SERIAL_CUSTOMER_MISMATCH/g)||[]).length === 2],
  ['warranty activation rejects ambiguous identity match', /CUSTOMER_IDENTITY_CONFLICT/.test(migration)],
  ['replacement request number allocation is transaction-serialized', /pg_advisory_xact_lock\(hashtext\('sleepee-replacement-request:'/i.test(migration)],
  ['global search rejects NULL role', /FUNCTION\s+public\.global_search[\s\S]*?v_role\s+IS NULL\s+OR\s+v_role\s+NOT IN/i.test(migration)],
  ['global search serial branch is role-scoped', /SELECT\s+'serial'[\s\S]*?AND\s+v_role\s+IN\s*\(/i.test(migration)],
  ['dashboard KPI RPC rejects NULL role', /FUNCTION\s+public\.get_dashboard_kpis[\s\S]*?v_role\s+IS NULL\s+OR\s+v_role\s+NOT IN/i.test(migration)],
  ['patch has schema preflight and remains review-only', /REVIEW ONLY \/ DO NOT EXECUTE ON PRODUCTION/.test(migration) && /SLEEPEE_V222_PREFLIGHT_FAILED/.test(migration)],
  ['patch does not alter ACL grants', !/^\s*(GRANT|REVOKE)\b/im.test(migration)],
];
let failed=0;
for (const [name,ok] of checks) { console.log(`${ok?'PASS':'FAIL'}: ${name}`); if(!ok) failed++; }
console.log(`v2.2.2 security assertions: ${checks.length-failed}/${checks.length} PASS`);
if (failed) process.exit(1);
