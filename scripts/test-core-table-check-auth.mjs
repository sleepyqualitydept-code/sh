import assert from 'node:assert/strict';
import fs from 'node:fs';
import { checkCoreTablesWithClient, classifyCoreTableError, CORE_TABLES } from '../src/utils/coreTableHealth.js';

const passingClient = {
  from: () => ({ select: async () => ({ data: null, error: null }) })
};
const allPass = await checkCoreTablesWithClient(passingClient);
assert.equal(CORE_TABLES.length, 6);
assert.equal(allPass.tableCount, 6);
assert.equal(allPass.hasCoreTables, true);
assert.equal(allPass.isConnected, true);

const partialClient = {
  from: (table) => ({
    select: async () => table === 'models'
      ? ({ error: { code: '42501', status: 403, message: 'permission denied for table models' } })
      : table === 'serial_numbers'
        ? ({ error: { code: 'PGRST205', status: 404, message: 'Could not find the table public.serial_numbers' } })
        : ({ error: null })
  })
};
const partial = await checkCoreTablesWithClient(partialClient);
assert.equal(partial.tableCount, 4);
assert.equal(partial.hasCoreTables, false);
assert.equal(partial.tableDiagnostics.models.status, 'permission_denied');
assert.equal(partial.tableDiagnostics.serial_numbers.status, 'not_found');
assert.match(partial.errorMessage, /RLS\/permission denied: models/);
assert.match(partial.errorMessage, /Table not found.*serial_numbers/);

assert.equal(classifyCoreTableError({ code: '42501' }), 'permission_denied');
assert.equal(classifyCoreTableError({ code: 'PGRST205' }), 'not_found');
assert.equal(classifyCoreTableError({ status: 401 }), 'auth_required');
assert.equal(classifyCoreTableError({ status: 0, message: 'Failed to fetch' }), 'network_unavailable');
assert.equal(classifyCoreTableError({ code: 'XX000', message: 'unknown database error' }), 'query_error');

const authContext = fs.readFileSync('src/context/AuthContext.tsx', 'utf8');
const healthService = fs.readFileSync('src/services/databaseHealthCheck.ts', 'utf8');
const app = fs.readFileSync('src/App.tsx', 'utf8');
const notDeployed = fs.readFileSync('src/components/DatabaseNotDeployedScreen.tsx', 'utf8');
const masterData = fs.readFileSync('src/components/MasterDataView.tsx', 'utf8');
assert.ok(authContext.indexOf('supabase.auth.getSession()') < authContext.indexOf('void fetchUserProfile(data.session.user.id'), 'Auth restoration must precede profile/data checks');
assert.ok(!/await checkHealth\(\);\s*if \(!mountedRef\.current\) return;\s*if \(!supabase\)/.test(authContext), 'Initialization must not check protected tables before restoring Auth');
assert.ok(healthService.indexOf('supabase.auth.getSession()') < healthService.indexOf('checkCoreTablesWithClient(supabase)'), 'Health service must gate core-table checks on an authenticated session');
assert.ok(/if \(session && dbHealth && !dbHealth\.hasCoreTables\)/.test(app), 'Database failure screen must not preempt signed-out login');
assert.ok(/onSignOut=\{signOut\}/.test(app) && /onSignOut\?: \(\) => void/.test(notDeployed), 'Database access screen must permit recovery by signing out');
assert.ok(/setDbHealth\(null\)/.test(authContext), 'Sign-out must clear stale database health');
assert.ok(/dataScopeUserIdRef/.test(app) && /setCustomers\(\[\]\)/.test(app) && /setOrders\(\[\]\)/.test(app), 'Account changes must clear prior in-memory workspace data');
assert.ok(!masterData.includes('seed-master-data.sql') && /approved factory sources|مصدر المصنع المعتمد/.test(masterData), 'Empty master data must not instruct users to run an unverified seed');

console.log('Authenticated-first core-table diagnostics: PASS (23 assertions)');
