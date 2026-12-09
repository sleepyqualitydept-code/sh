import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = process.cwd();
const walk = (dir) => fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((entry) => {
  const rel = path.posix.join(dir, entry.name);
  if (entry.isDirectory()) return ['node_modules', 'dist', 'archive'].includes(entry.name) ? [] : walk(rel);
  return [rel];
});
const files = walk('src').filter((file) => /\.(ts|tsx)$/.test(file) && !file.endsWith('.d.ts'));
if (files.length === 0) throw new Error('No TypeScript source files were found under src/.');

// TypeScript 7 intentionally no longer exposes the legacy compiler API.
// Use the supported local tsc CLI in syntax-only mode here; full semantic
// typechecking remains a separate required release gate (npm run typecheck).
// Windows cmd shims require shell execution. Build one explicitly quoted
// command string so project paths containing spaces are passed as ONE argument.
// POSIX can invoke tsc directly without a shell.
const syntaxConfig = path.join(root, `.tsconfig-syntax-${process.pid}.json`);
fs.writeFileSync(syntaxConfig, JSON.stringify({
  extends: './tsconfig.json',
  compilerOptions: { types: [], noEmit: true, noCheck: true, pretty: false },
  include: ['src/**/*.ts', 'src/**/*.tsx']
}, null, 2));
let result;
try {
  if (process.platform === 'win32') {
    const tscShim = path.join(root, 'node_modules', '.bin', 'tsc.cmd');
    if (!fs.existsSync(tscShim)) {
      throw new Error(`Local TypeScript command shim was not found: ${tscShim}. Run npm ci first.`);
    }
    const quoteCmdArg = (value) => `\"${String(value)}\"`;
    const command = `${quoteCmdArg(tscShim)} --project ${quoteCmdArg(syntaxConfig)} --pretty false`;
    result = spawnSync(command, {
      cwd: root,
      encoding: 'utf8',
      shell: process.env.ComSpec || 'cmd.exe'
    });
  } else {
    result = spawnSync('tsc', ['--project', syntaxConfig, '--pretty', 'false'], {
      cwd: root,
      encoding: 'utf8',
      shell: false
    });
  }
} finally {
  fs.rmSync(syntaxConfig, { force: true });
}
if (result.stdout) process.stdout.write(result.stdout);
if (result.stderr) process.stderr.write(result.stderr);
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);

process.stdout.write(`${JSON.stringify({ status: 'PASS', sourceFiles: files.length, syntaxErrors: 0, compilerMode: 'tsc --noEmit --noCheck; type declarations excluded for syntax-only pass' }, null, 2)}\n`);
