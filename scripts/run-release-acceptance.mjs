import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = process.cwd();
const outputDir = path.join(root, 'artifacts', 'final-validation');
fs.mkdirSync(outputDir, { recursive: true });
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

console.log('\nSLEEPEE ONE-COMMAND RELEASE ACCEPTANCE\n');
console.log('[1/2] Install exact locked dependencies with npm ci');
const install = spawnSync(npm, ['ci'], {
  cwd: root,
  encoding: 'utf8',
  maxBuffer: 48 * 1024 * 1024,
  shell: process.platform === 'win32',
  env: process.env,
});
const installLog = `${install.stdout || ''}\n${install.stderr || ''}`;
fs.writeFileSync(path.join(outputDir, '00-npm-ci.log'), installLog);
if (install.stdout) process.stdout.write(install.stdout);
if (install.stderr) process.stderr.write(install.stderr);
if (install.status !== 0) {
  const report = {
    generatedAt: new Date().toISOString(),
    packageVersion: JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version,
    status: 'FAILED',
    failedStage: 'npm ci',
    exitCode: install.status,
    log: 'artifacts/final-validation/00-npm-ci.log',
    nextStep: 'Resolve the dependency installation or network issue and rerun npm run release:acceptance. No source checks were started.',
  };
  fs.writeFileSync(path.join(outputDir, 'acceptance-entry.json'), `${JSON.stringify(report, null, 2)}\n`);
  process.exit(1);
}

console.log('\n[2/2] TypeScript → Vite production build → complete regression suite');
const validation = spawnSync(npm, ['run', 'release:full-check'], {
  cwd: root,
  encoding: 'utf8',
  maxBuffer: 64 * 1024 * 1024,
  shell: process.platform === 'win32',
  env: process.env,
});
const validationLog = `${validation.stdout || ''}\n${validation.stderr || ''}`;
fs.writeFileSync(path.join(outputDir, 'release-full-check.log'), validationLog);
if (validation.stdout) process.stdout.write(validation.stdout);
if (validation.stderr) process.stderr.write(validation.stderr);
const report = {
  generatedAt: new Date().toISOString(),
  packageVersion: JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version,
  status: validation.status === 0 ? 'PASS' : 'FAILED',
  dependencyInstall: 'PASS',
  sequentialValidationExitCode: validation.status,
  validationReport: 'artifacts/final-validation/final-validation.json',
  validationLog: 'artifacts/final-validation/release-full-check.log',
  nextStep: validation.status === 0
    ? 'Run supabase/operations/release-freeze/SLEEPEE_RELEASE_SCHEMA_INVENTORY_READ_ONLY.sql in the exact target Supabase project and preserve the JSON result. Do not execute migrations yet.'
    : 'Fix the first failed validation stage and rerun npm run release:acceptance. Do not proceed to live schema reconciliation until source validation passes.',
};
fs.writeFileSync(path.join(outputDir, 'acceptance-entry.json'), `${JSON.stringify(report, null, 2)}\n`);
console.log(`\nRELEASE ACCEPTANCE: ${report.status}`);
console.log('Evidence: artifacts/final-validation/');
if (validation.status !== 0) process.exit(1);
