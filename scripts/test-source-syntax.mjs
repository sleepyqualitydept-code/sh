import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const tsModule = require('typescript');
const ts = tsModule.default ?? tsModule;
const root = process.cwd();
const walk = (dir) => fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((entry) => {
  const rel = path.posix.join(dir, entry.name);
  if (entry.isDirectory()) return ['node_modules', 'dist', 'archive'].includes(entry.name) ? [] : walk(rel);
  return [rel];
});
const files = walk('src').filter((file) => /\.(ts|tsx)$/.test(file) && !file.endsWith('.d.ts'));
const diagnostics = [];
for (const file of files) {
  const result = ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), {
    fileName: path.join(root, file),
    reportDiagnostics: true,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      jsx: ts.JsxEmit.ReactJSX,
      isolatedModules: true
    }
  });
  for (const diagnostic of result.diagnostics || []) {
    if (diagnostic.category !== ts.DiagnosticCategory.Error) continue;
    const position = diagnostic.file && diagnostic.start !== undefined
      ? diagnostic.file.getLineAndCharacterOfPosition(diagnostic.start)
      : null;
    diagnostics.push({
      file,
      line: position ? position.line + 1 : null,
      column: position ? position.character + 1 : null,
      code: diagnostic.code,
      message: ts.flattenDiagnosticMessageText(diagnostic.messageText, ' ')
    });
  }
}
if (diagnostics.length) {
  for (const diagnostic of diagnostics) process.stderr.write(`${JSON.stringify(diagnostic)}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(`${JSON.stringify({ status: 'PASS', sourceFiles: files.length, syntaxErrors: 0 }, null, 2)}\n`);
}
