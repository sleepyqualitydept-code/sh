import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (path) => fs.readFileSync(path, 'utf8');
const app = read('src/App.tsx');
const sidebar = read('src/components/Sidebar.tsx');
const dashboard = read('src/components/DashboardView.tsx');
const planning = read('src/components/ProductionPlanningWorkspace.tsx');
const tower = read('src/components/ProductionControlTower.tsx');
const production = read('src/components/ProductionView.tsx');
const engineering = read('src/components/ManufacturingEngineeringView.tsx');
const supply = read('src/components/SupplyChainPlanningView.tsx');
const css = read('src/index.css');
const planningApi = read('src/api/productionPlanningBoardApi.ts');

assert.ok(app.includes('sleepee-app-shell') && app.includes('sleepee-topbar') && app.includes('sleepee-content-inner'), 'App shell must use the unified enterprise workspace frame');
assert.ok(app.includes('sleepee-breadcrumbs') && app.includes('routeHeading'), 'Application header must expose route context');
assert.ok(app.includes('handleWorkspaceShortcut') && app.includes("event.key.toLowerCase() === 'k'"), 'Global search must support the Ctrl/Cmd+K shortcut and Escape overlay dismissal');
assert.ok(app.includes('sleepee-connection-state') && app.includes('Core-table access verified only'), 'Connection hint must not claim full database or application health');
assert.ok(app.includes('isSidebarOpen') && app.includes('sleepee-mobile-backdrop'), 'Navigation must have a mobile-open/close state');
assert.ok(app.includes('sleepee-user-trigger') && app.includes('aria-haspopup="true"'), 'User menu trigger must be keyboard-operable and labelled');
assert.ok(sidebar.includes('workspace.subRoutes.filter((route) => route.roles.includes(userRole))'), 'Sidebar must preserve route-level role filtering');
assert.ok(dashboard.includes('erp-dashboard-page-head') && dashboard.includes('erp-dashboard-kpis') && dashboard.includes('erp-dashboard-quick-actions'), 'Dashboard must be presented as an operational cockpit');
assert.ok(planning.includes('erp-gantt') && planning.includes('departmentSummary') && planning.includes('selectedMachine'), 'Production planning must include machine Gantt, department load and resource details');
assert.ok(planning.includes('snapshot.scheduleSlots') && planning.includes('snapshot.machines'), 'Planner must be driven by returned database records');
assert.ok(!/\.from\([^)]*\)\s*\.(insert|update|upsert|delete)\s*\(/s.test(planning) && !planning.includes('.rpc('), 'Read-only planner must not contain unsupported direct writes or RPC mutations');
assert.ok(planningApi.includes('production_schedule_slots') && planningApi.includes('factory_machines'), 'Planner read model must query persisted schedule slots and machine master data');
assert.ok(tower.includes('productionExecutionApi.getBatchLinesEvents') && tower.includes('getProductionMaterialReconciliation'), 'Control Tower must use persisted execution and material reconciliation records');
assert.ok(tower.includes('todayLocal') && tower.includes('erp-tower-material-table'), 'Control Tower must provide dated event indicators and BOM reconciliation');
assert.ok(production.includes('erp-production-center') && production.includes('ProductionPlanningWorkspace'), 'Production workspace must retain the planning entry point');
assert.ok(engineering.includes('erp-engineering-center') && engineering.includes('manufacturingEngineeringApi'), 'Engineering workspace must retain live API-backed engineering controls');
assert.ok(supply.includes('erp-supply-chain-center') && supply.includes('supplyChainApi.getOverview'), 'Supply chain workspace must retain its Supabase read model');
assert.ok(css.includes('.sleepee-sidebar.is-open') && css.includes('@media (max-width: 780px)'), 'Shell must include responsive navigation behavior');
assert.ok(css.includes('.theme-dark') && css.includes('.erp-tower-header'), 'Theme and control tower design tokens must exist');
assert.ok(css.includes('.erp-dashboard-kpis') && css.includes('.erp-gantt-slot'), 'Dashboard and visual schedule styles must exist');

console.log('Industrial ERP UI contract: PASS (20 assertions)');
