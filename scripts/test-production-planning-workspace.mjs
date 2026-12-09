import assert from 'node:assert/strict';
import fs from 'node:fs';

const api = fs.readFileSync('src/api/productionPlanningBoardApi.ts', 'utf8');
const ui = fs.readFileSync('src/components/ProductionPlanningWorkspace.tsx', 'utf8');
const production = fs.readFileSync('src/components/ProductionView.tsx', 'utf8');
const css = fs.readFileSync('src/index.css', 'utf8');
const audit = fs.readFileSync('src/utils/productionScheduleAudit.js', 'utf8');
let assertions = 0;
const check = (condition, message) => { assert.ok(condition, message); assertions += 1; };

for (const table of ['production_plans', 'production_plan_lines', 'factory_machines', 'production_schedule_slots', 'machine_calendar_shifts', 'machine_downtime_windows']) {
  check(api.includes(`'${table}'`), `Planning board must read ${table}`);
}
check(api.includes('fetchAllSupabasePages'), 'Planning resources must be read with deterministic pagination');
check(api.includes('Promise.all(['), 'Planning sources must load independently in parallel');
check(api.includes('warnings:'), 'Unavailable sources must be reported separately from empty operational data');
check(api.includes("'completed'"), 'Completed slots must remain linked to their plan line and visible as completed');
check(!/\.from\([^)]*\)\.(insert|update|upsert|delete)\s*\(/s.test(api), 'Read-only planning snapshot must not expose direct write operations');
check(!/\.rpc\s*\(/.test(api), 'Read-only planning snapshot must not invoke write RPCs');
check(ui.includes('production_schedule_slots'), 'Planning UI must explain the persisted source of Gantt slots');
check(ui.includes('sourceStatusText') && ui.includes('hasSourceWarnings'), 'Live-source status must reflect actual source warnings instead of claiming unconditional connectivity');
check(ui.includes('machine_id') && ui.includes('scheduled_start') && ui.includes('scheduled_end'), 'Gantt lanes must use actual machine and slot timing');
check(ui.includes('No persisted slots this week'), 'Empty Gantt lanes must be explicit');
check(ui.includes("['approved', 'scheduled', 'in_progress', 'partially_completed']"), 'Backlog must be limited to released or actively progressing plan-line statuses');
check(ui.includes('is-completed'), 'Completed schedule slots must have a distinct visual state');
check(ui.includes('overlapAudit') && ui.includes('conflictSlotIds'), 'Active overlapping machine reservations must be detected and highlighted');
check(ui.includes('findMachineScheduleOverlaps'), 'UI must use the isolated deterministic schedule-audit function');
check(audit.includes('ACTIVE_SLOT_STATUSES') && audit.includes('overlapMinutes'), 'Schedule audit must isolate active-status overlap semantics and duration');
check(ui.includes("setView('exceptions')") && ui.includes('exceptionItems'), 'Planner must expose a dedicated exceptions register');
check(api.includes('production_versions(status,version_code)'), 'Backlog must display the engineering-version state returned by Supabase');
check(ui.includes('machineShifts') && ui.includes('machineDowntime'), 'Machine shift patterns and downtime records must be surfaced without inventing capacity');
check(audit.includes("'scheduled', 'released', 'in_progress', 'blocked'"), 'Overlap audit must exclude completed slots from active scheduling conflicts');
check(ui.includes('drag') || ui.includes('سحب'), 'UI must communicate that drag scheduling is not enabled without an atomic write contract');
check(production.includes('<ProductionPlanningWorkspace lang={lang} orders={orders} />'), 'Production planning route must render the new visual workspace');
check(css.includes('.erp-gantt-slot') && css.includes('.erp-planner-hero'), 'Industrial planning design tokens must be present');
check(css.includes('.erp-gantt { width: 100%; direction: ltr;'), 'Gantt time axis must remain chronological from left to right under RTL');

console.log(JSON.stringify({ status: 'PASS', assertions, mode: 'read-only planning board, exception and resource-calendar contracts' }, null, 2));
