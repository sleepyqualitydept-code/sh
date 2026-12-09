import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = process.cwd();
const outputDir = path.join(root, 'artifacts', 'final-validation');
fs.mkdirSync(outputDir, { recursive: true });
const steps = [
  ['TypeScript semantic typecheck', ['run', 'typecheck']],
  ['Vite production build', ['run', 'build']],
  ['Complete regression and contract suite', ['run', 'verify:all']],
];
const results = [];
let failed = false;
console.log('\nSLEEPEE FINAL VALIDATION — SEQUENTIAL RELEASE CHECK\n');
for (let index = 0; index < steps.length; index++) {
  const [label, args] = steps[index];
  console.log(`\n[${index + 1}/${steps.length}] ${label}`);
  const command = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const result = spawnSync(command, args, {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 48 * 1024 * 1024,
    shell: process.platform === 'win32',
    env: process.env,
  });
  const stdout = result.stdout || '';
  const stderr = result.stderr || '';
  const logName = `${String(index + 1).padStart(2, '0')}-${args[1]}.log`;
  fs.writeFileSync(path.join(outputDir, logName), `${stdout}\n${stderr}`);
  if (stdout) process.stdout.write(stdout);
  if (stderr) process.stderr.write(stderr);
  const passed = result.status === 0;
  results.push({ label, command: `npm ${args.join(' ')}`, status: passed ? 'PASS' : 'FAIL', exitCode: result.status, log: `artifacts/final-validation/${logName}` });
  console.log(`[${passed ? 'PASS' : 'FAIL'}] ${label}`);
  if (!passed) {
    failed = true;
    break;
  }
}
const report = {
  generatedAt: new Date().toISOString(),
  packageVersion: JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version,
  status: failed ? 'FAILED' : (results.length === steps.length ? 'PASS' : 'INCOMPLETE'),
  steps: results,
  nextStep: failed ? 'Fix the failed step, then rerun npm run release:full-check.' : 'Run the read-only Supabase schema inventory; do not execute migrations before reconciliation and verified backup/restore.',
  liveSupabaseSchemaInventory: 'NOT_RUN_BY_THIS_LOCAL_SCRIPT',
  note: 'TypeScript, Vite and regression checks run in order. A failed stage stops later stages. Live Supabase inventory, backup/restore evidence, RLS/Auth/Storage/Realtime and staging E2E remain separate environment checks.',
};
fs.writeFileSync(path.join(outputDir, 'final-validation.json'), `${JSON.stringify(report, null, 2)}\n`);
console.log(`\nFINAL STATUS: ${report.status}`);
console.log('Report: artifacts/final-validation/final-validation.json');
if (failed || results.length !== steps.length) process.exit(1);
