import { supabase } from '../lib/supabase.ts';

const client = () => {
  if (!supabase) throw new Error('Supabase client is not initialized. Configure the existing project credentials first.');
  return supabase;
};
const unwrap = (result: any) => {
  if (result.error) {
    const message = String(result.error.message || result.error);
    if (/relation .* does not exist|could not find the table|schema cache/i.test(message)) {
      throw new Error('FACTORY_MACHINE_SCHEMA_NOT_DEPLOYED: راجع Migration 005 وتحقق من نشر جداول الماكينات على Supabase.');
    }
    throw result.error;
  }
  return result.data;
};

export const factoryMachinesApi = {
  async list() {
    const data = unwrap(await client().from('factory_machines').select('*').order('department_code').order('machine_code'));
    return data || [];
  },
  async listCapabilities(machineId: string) {
    const data = unwrap(await client().from('machine_capabilities').select('*').eq('machine_id', machineId).order('operation_code'));
    return data || [];
  },
  async listRates(machineId: string) {
    const data = unwrap(await client().from('machine_capacity_rates').select('*').eq('machine_id', machineId).order('effective_from', { ascending: false }));
    return data || [];
  },
  async listShifts(machineId: string) {
    const data = unwrap(await client().from('machine_calendar_shifts').select('*').eq('machine_id', machineId).order('weekday').order('shift_start'));
    return data || [];
  },
  async listDowntime(machineId: string) {
    const data = unwrap(await client().from('machine_downtime_windows').select('*').eq('machine_id', machineId).order('starts_at', { ascending: false }));
    return data || [];
  },
  async saveMachine(id: string | null, payload: Record<string, unknown>) {
    const query = id
      ? client().from('factory_machines').update(payload).eq('id', id)
      : client().from('factory_machines').insert(payload);
    return unwrap(await query.select('*').single());
  },
  async saveCapability(id: string | null, payload: Record<string, unknown>) {
    const query = id
      ? client().from('machine_capabilities').update(payload).eq('id', id)
      : client().from('machine_capabilities').insert(payload);
    return unwrap(await query.select('*').single());
  },
  async saveRate(id: string | null, payload: Record<string, unknown>) {
    const query = id
      ? client().from('machine_capacity_rates').update(payload).eq('id', id)
      : client().from('machine_capacity_rates').insert(payload);
    return unwrap(await query.select('*').single());
  },
  async saveShift(payload: Record<string, unknown>) {
    return unwrap(await client().from('machine_calendar_shifts').insert(payload).select('*').single());
  },
  async saveDowntime(payload: Record<string, unknown>) {
    return unwrap(await client().from('machine_downtime_windows').insert(payload).select('*').single());
  },
  async listRoutingMachineOptions(stepId: string) {
    const data = unwrap(await client().from('routing_step_machine_options').select('*,factory_machines(machine_code,name_ar,department_code,production_line_type,status)').eq('routing_step_id', stepId).order('priority'));
    return data || [];
  },
  async addRoutingMachineOption(payload: Record<string, unknown>) {
    return unwrap(await client().from('routing_step_machine_options').insert(payload).select('*').single());
  },
  async deleteRoutingMachineOption(id: string) {
    unwrap(await client().from('routing_step_machine_options').delete().eq('id', id));
  },
  async setMachineActive(id: string, isActive: boolean) {
    return unwrap(await client().from('factory_machines').update({ status: isActive ? 'active' : 'inactive' }).eq('id', id).select('id,status').single());
  }
};
