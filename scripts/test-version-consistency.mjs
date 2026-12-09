import assert from 'node:assert/strict';
import fs from 'node:fs';

const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const lock = JSON.parse(fs.readFileSync('package-lock.json', 'utf8'));
const metadata = JSON.parse(fs.readFileSync('metadata.json', 'utf8'));
const app = fs.readFileSync('src/App.tsx', 'utf8');
const sidebar = fs.readFileSync('src/components/Sidebar.tsx', 'utf8');
const vite = fs.readFileSync('vite.config.ts', 'utf8');
const manifest = fs.readFileSync('RELEASE_MANIFEST.txt', 'utf8');

assert.equal(lock.version, pkg.version, 'package-lock top-level version must match package.json');
assert.equal(lock.packages[''].version, pkg.version, 'package-lock root package version must match package.json');
assert.equal(metadata.version, pkg.version, 'metadata version must match package.json');
assert.ok(vite.includes('packageMetadata.version') && vite.includes('__APP_VERSION__'), 'Vite must inject package.json version as the sole app version source');
assert.ok(app.includes('__APP_VERSION__'), 'Application shell must render the centralized build version');
assert.ok(sidebar.includes('__APP_VERSION__') && sidebar.includes('displayVersion'), 'Sidebar badge must use the centralized version');
assert.ok(!sidebar.includes('v2.1.5 RC'), 'Sidebar must not retain the stale hard-coded release marker');
assert.ok(manifest.includes(pkg.version), 'Release manifest must identify the package version');

console.log(`Version consistency: PASS (${pkg.version}; 8 assertions)`);
