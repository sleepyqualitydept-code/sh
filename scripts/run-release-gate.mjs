import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';
import { readFileSync } from 'node:fs';

const root = process.cwd();
const packageMeta = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
const reportDir = resolve(root, 'artifacts/release-gate');
mkdirSync(reportDir, { recursive: true });
const checks = [
  ['Local regression suite', 'npm', ['run', 'verify:all']],
  ['Release structure and canonical contracts', process.execPath, ['scripts/verify-release.mjs']],
  ['Factory source staging audit', process.execPath, ['scripts/audit-source-staging.mjs']],
  ['Engineering review queue integrity', process.execPath, ['scripts/test-source-staging-audit.mjs']],
  ['Engineering review decision controls', process.execPath, ['scripts/test-engineering-review-decisions.mjs']],
  ['Identity-bound engineering review ledger', process.execPath, ['scripts/test-v214-engineering-review-ledger.mjs']],
  ['Engineering review workbench UI and navigation', process.execPath, ['scripts/test-v215-engineering-review-ui.mjs']],
  ['Engineering editing tools and completeness indicators', process.execPath, ['scripts/test-v217-engineering-editing.mjs']],
  ['BOM/Routing engineering detail comparison', process.execPath, ['scripts/test-v220-engineering-detail-comparison.mjs']],
  ['Machine Master, machine-aware Routing, snapshots and Engineering Change', process.execPath, ['scripts/test-v221-machine-change-snapshot.mjs']],
  ['Migration/verification pairing', process.execPath, ['scripts/test-migration-pairing.mjs']],
  ['Source syntax', process.execPath, ['scripts/test-source-syntax.mjs']],
  ['TypeScript typecheck', 'npm', ['run', 'typecheck']],
  ['Production build', 'npm', ['run', 'build']],
];
const results = [];
for (const [name, command, args] of checks) {
  console.log(`\n[RELEASE GATE] ${name}`);
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit', env: process.env, shell: process.platform === 'win32' && command === 'npm' });
  const passed = result.status === 0;
  results.push({ name, status: passed ? 'PASS' : 'FAIL', exitCode: result.status ?? null, signal: result.signal ?? null });
  console.log(`[${passed ? 'PASS' : 'FAIL'}] ${name}`);
  // Continue collecting evidence after a failure so the report exposes every blocked gate.
}
const complete = results.length === checks.length && results.every(x => x.status === 'PASS');
const payload = {
  project: 'Sleepee Manufacturing, Warranty & Customer Service Platform',
  version: packageMeta.version,
  generatedAt: new Date().toISOString(),
  status: complete ? 'LOCAL_RELEASE_GATES_PASS' : 'LOCAL_RELEASE_GATES_BLOCKED',
  checks: results,
  externalGates: {
    supabaseStagingMigrations: 'NOT_RUN_REQUIRES_OWNER_ENVIRONMENT',
    rlsAuthStorageRealtime: 'NOT_RUN_REQUIRES_OWNER_ENVIRONMENT',
    sourceStagingStructure: 'CHECKED_BY_LOCAL_AUDIT',
    sourceEngineeringDataApproval: 'BLOCKED_REQUIRES_FACTORY_SIGNOFF_AND_UNRESOLVED_MAPPING_REVIEW',
    externalMessagingAndOtp: 'NOT_RUN_REQUIRES_PROVIDER_CREDENTIALS',
    physicalPrinterScanner: 'NOT_RUN_REQUIRES_FACTORY_HARDWARE',
    backupRestoreAndLoad: 'NOT_RUN_REQUIRES_STAGING_INFRASTRUCTURE',
    githubAndGoogleAiStudioSync: 'NOT_RUN_OWNER_REQUESTED_NO_EXTERNAL_SYNC_BEFORE_FINAL_APPROVAL'
  }
};
writeFileSync(resolve(reportDir, 'release-gate.json'), JSON.stringify(payload, null, 2) + '\n');
const md = [
  `# Sleepee ${packageMeta.version} — Local Release Gate`,
  '',
  `- Generated: ${payload.generatedAt}`,
  `- Status: **${payload.status}**`,
  '',
  '| Check | Status | Exit |',
  '|---|---:|---:|',
  ...results.map(x => `| ${x.name} | ${x.status} | ${x.exitCode ?? 'n/a'} |`),
  '',
  '## External gates not proven by local execution',
  ...Object.entries(payload.externalGates).map(([k,v]) => `- ${k}: ${v}`),
  '',
  'A local PASS is not a production certification. External gates require the owner Staging environment, approved source data, provider credentials, and physical equipment.'
].join('\n');
writeFileSync(resolve(reportDir, 'release-gate.md'), md + '\n');
console.log(`\nRelease gate result: ${payload.status}`);
process.exit(complete ? 0 : 1);
