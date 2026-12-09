import assert from 'node:assert/strict';
import fs from 'node:fs';

const portal = fs.readFileSync('src/components/PublicPortalView.tsx', 'utf8');
const app = fs.readFileSync('src/App.tsx', 'utf8');
const api = fs.readFileSync('src/api/publicPortalApi.ts', 'utf8');

assert.ok(portal.includes("import { useNavigate } from 'react-router-dom';"));
assert.ok(portal.includes("const navigate = useNavigate();"));
assert.ok(portal.includes("onClick={() => navigate('/')}") && portal.includes('العودة إلى الإدارة'));
assert.ok(app.includes("if (location.pathname.startsWith('/verify'))") && app.indexOf("if (location.pathname.startsWith('/verify'))") < app.indexOf('<AuthProvider>'), 'The public portal must remain outside the authenticated employee provider.');
assert.ok(api.includes("rpc('public_verify_warranty'") && !api.includes("from('customers')"), 'Public lookup must remain on its privacy-scoped RPC, not direct customer-table access.');

console.log('Public warranty portal navigation and privacy contract: PASS (5 assertions)');
