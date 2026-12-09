import { supabase } from '../lib/supabase.ts';
import { fetchAllSupabasePages } from '../utils/supabasePagination.js';

export interface PlanningBoardWarning {
  resource: string;
  message: string;
}

export interface ProductionPlanningSnapshot {
  plans: any[];
  planLines: any[];
  machines: any[];
  scheduleSlots: any[];
  machineShifts: any[];
  machineDowntime: any[];
  warnings: PlanningBoardWarning[];
  fetchedAt: string;
}

/**
 * Read-only planning-board snapshot. Each resource is isolated so a missing
 * optional planning migration does not blank otherwise available resources.
 * This module deliberately exposes no write methods: slot creation and
 * rescheduling must be implemented as audited, atomic database RPCs first.
 */
export const productionPlanningBoardApi = {
  async getSnapshot(): Promise<ProductionPlanningSnapshot> {
    if (!supabase) {
      return {
        plans: [], planLines: [], machines: [], scheduleSlots: [], machineShifts: [], machineDowntime: [],
        warnings: [{ resource: 'Supabase', message: 'SUPABASE_NOT_CONFIGURED' }],
        fetchedAt: new Date().toISOString(),
      };
    }

    const read = async (resource: string, queryFactory: () => any) => {
      try {
        const rows = await fetchAllSupabasePages(queryFactory);
        return { rows, warning: null as PlanningBoardWarning | null };
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error || 'UNKNOWN_READ_ERROR');
        return { rows: [] as any[], warning: { resource, message } };
      }
    };

    const [plans, planLines, machines, scheduleSlots, machineShifts, machineDowntime] = await Promise.all([
      read('production_plans', () => supabase!.from('production_plans')
        .select('id,plan_number,plan_name,status,horizon_start,horizon_end,created_at')
        .order('created_at', { ascending: false }).order('id')),
      read('production_plan_lines', () => supabase!.from('production_plan_lines')
        .select('id,plan_id,line_no,model_id,production_version_id,planned_quantity,status,planned_start,planned_finish,models(name_ar,name_en),production_versions(status,version_code),production_plans(plan_number,plan_name)')
        .order('planned_start').order('line_no').order('id')),
      read('factory_machines', () => supabase!.from('factory_machines')
        .select('id,machine_code,name_ar,department_code,production_line_type,status')
        .order('department_code').order('machine_code').order('id')),
      read('production_schedule_slots', () => supabase!.from('production_schedule_slots')
        .select('id,plan_line_id,machine_id,slot_sequence,scheduled_start,scheduled_end,scheduled_quantity,capacity_unit,status,production_order_id,actual_start,actual_end,actual_quantity,factory_machines(machine_code,name_ar,department_code,status),production_plan_lines(line_no,planned_quantity,status,production_plans(plan_number,plan_name))')
        .in('status', ['scheduled', 'released', 'in_progress', 'blocked', 'completed'])
        .order('scheduled_start').order('id')),
      read('machine_calendar_shifts', () => supabase!.from('machine_calendar_shifts')
        .select('id,machine_id,shift_code,weekday,shift_start,shift_end,break_minutes,effective_from,effective_to,is_active')
        .eq('is_active', true).order('machine_id').order('weekday').order('shift_start').order('id')),
      read('machine_downtime_windows', () => supabase!.from('machine_downtime_windows')
        .select('id,machine_id,downtime_type,starts_at,ends_at,status,reason')
        .in('status', ['scheduled', 'in_progress', 'completed'])
        .order('starts_at').order('id')),
    ]);

    return {
      plans: plans.rows,
      planLines: planLines.rows,
      machines: machines.rows,
      scheduleSlots: scheduleSlots.rows,
      machineShifts: machineShifts.rows,
      machineDowntime: machineDowntime.rows,
      warnings: [plans.warning, planLines.warning, machines.warning, scheduleSlots.warning, machineShifts.warning, machineDowntime.warning].filter(Boolean) as PlanningBoardWarning[],
      fetchedAt: new Date().toISOString(),
    };
  },
};
