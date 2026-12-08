/** @license SPDX-License-Identifier: Apache-2.0 */
import { supabase } from '../lib/supabase.ts';

const client = () => {
  if (!supabase) throw new Error('Supabase client is not initialized.');
  return supabase;
};

export const productionExecutionApi = {
  async getApprovedRoutingSteps(productionVersionId?: string) {
    if (!productionVersionId) return [];
    const { data: version, error: versionError } = await client().from('production_versions').select('routing_version_id,status').eq('id', productionVersionId).maybeSingle();
    if (versionError) throw versionError;
    if (!version || version.status !== 'approved' || !version.routing_version_id) return [];
    const { data, error } = await client().from('manufacturing_routing_steps').select('id,routing_version_id,step_sequence,department_code,operation_name_ar,operation_name_en,is_optional').eq('routing_version_id', version.routing_version_id).eq('is_optional', false).order('step_sequence', { ascending: true });
    if (error) throw error;
    return data || [];
  },
  async getBatchSerialCoverage(batchId: string, batchLines: any[]) {
    if (!batchId) throw new Error('PRODUCTION_SERIAL_COVERAGE_VALIDATION_ERROR: Batch is required.');
    const { data, error } = await client().from('serial_numbers')
      .select('id,serial_number,model_id,status,created_at')
      .eq('batch_id', batchId).order('created_at', { ascending: true });
    if (error) throw error;
    const serials = data || [];
    const allocated = (batchLines || []).reduce((sum: number, line: any) => sum + Number(line.quantity || 0), 0);
    return { allocated, serialCount: serials.length, gap: allocated - serials.length, serials };
  },
  async getBatchLineEvents(batchLineId: string) {
    if (!batchLineId) throw new Error('PRODUCTION_STAGE_VALIDATION_ERROR: Batch line is required.');
    const { data, error } = await client().from('production_stage_events')
      .select('id,batch_id,batch_line_id,production_order_line_id,routing_step_id,event_type,quantity,notes,created_at,manufacturing_routing_steps(step_sequence,department_code,operation_name_ar,operation_name_en)')
      .eq('batch_line_id', batchLineId).order('created_at', { ascending: true });
    if (error) throw error;
    return data || [];
  },
  async getBatchLinesEvents(batchLineIds: string[]) {
    const ids = Array.from(new Set((batchLineIds || []).filter(Boolean)));
    if (!ids.length) return [];
    const { data, error } = await client().from('production_stage_events')
      .select('id,batch_id,batch_line_id,production_order_line_id,routing_step_id,event_type,quantity,notes,created_at,manufacturing_routing_steps(step_sequence,department_code,operation_name_ar,operation_name_en)')
      .in('batch_line_id', ids).order('created_at', { ascending: true });
    if (error) throw error;
    return data || [];
  },
  async getDefectDispositions(batchLineId: string) {
    if (!batchLineId) throw new Error('PRODUCTION_DEFECT_VALIDATION_ERROR: Batch line is required.');
    const { data, error } = await client().from('production_defect_dispositions')
      .select('id,defect_event_id,disposition,quantity,reason,created_at,created_by')
      .in('defect_event_id', (await this.getBatchLineEvents(batchLineId)).filter((event: any) => event.event_type === 'defect').map((event: any) => event.id))
      .order('created_at', { ascending: true });
    if (error) throw error;
    return data || [];
  },
  async getScrapExecutions(batchLineId: string) {
    const events = await this.getBatchLineEvents(batchLineId);
    const defectIds = events.filter((event: any) => event.event_type === 'defect').map((event: any) => event.id);
    if (!defectIds.length) return [];
    const { data: dispositions, error: dispositionError } = await client().from('production_defect_dispositions')
      .select('id,defect_event_id,disposition,quantity').in('defect_event_id', defectIds).eq('disposition', 'scrap');
    if (dispositionError) throw dispositionError;
    const ids = (dispositions || []).map((row: any) => row.id);
    if (!ids.length) return [];
    const { data, error } = await client().from('production_scrap_executions')
      .select('id,disposition_id,executed_quantity,execution_reference,notes,executed_at,executed_by').in('disposition_id', ids).order('executed_at', { ascending: true });
    if (error) throw error;
    return data || [];
  },
  async recordScrapExecution(input: { dispositionId: string; reference: string; notes: string }) {
    if (!input.dispositionId || input.reference.trim().length < 3 || input.reference.trim().length > 120 || input.notes.trim().length < 3 || input.notes.trim().length > 500) throw new Error('PRODUCTION_SCRAP_EXECUTION_VALIDATION_ERROR');
    const { data, error } = await client().rpc('sleepee_v32_record_production_scrap_execution', { p_disposition_id: input.dispositionId, p_execution_reference: input.reference.trim(), p_notes: input.notes.trim() });
    if (error) throw error;
    return data as string;
  },
  async getReworkEvents(batchLineId: string) {
    const events = await this.getBatchLineEvents(batchLineId);
    const defectIds = events.filter((event: any) => event.event_type === 'defect').map((event: any) => event.id);
    if (!defectIds.length) return [];
    const { data: dispositions, error: dispositionError } = await client().from('production_defect_dispositions')
      .select('id,defect_event_id,disposition,quantity,reason').in('defect_event_id', defectIds).eq('disposition', 'rework_required');
    if (dispositionError) throw dispositionError;
    const ids = (dispositions || []).map((item: any) => item.id);
    if (!ids.length) return [];
    const { data, error } = await client().from('production_rework_events')
      .select('id,disposition_id,event_type,quantity,notes,created_at,created_by').in('disposition_id', ids).order('created_at', { ascending: true });
    if (error) throw error;
    const reworkRows = data || [];
    const qcIds = reworkRows.filter((event: any) => event.event_type === 'qc_accepted').map((event: any) => event.id);
    let postedIds = new Set<string>();
    if (qcIds.length) {
      const { data: posts, error: postError } = await client().from('production_qc_good_output_posts').select('qc_event_id,good_output_event_id,posted_quantity').in('qc_event_id', qcIds);
      if (postError) throw postError;
      postedIds = new Set((posts || []).map((post: any) => post.qc_event_id));
      return reworkRows.map((event: any) => ({ ...event, postedToGoodOutput: postedIds.has(event.id), disposition: dispositions?.find((item: any) => item.id === event.disposition_id) }));
    }
    return reworkRows.map((event: any) => ({ ...event, postedToGoodOutput: false, disposition: dispositions?.find((item: any) => item.id === event.disposition_id) }));
  },
  async postQcAcceptedGoodOutput(qcEventId: string) {
    if (!qcEventId) throw new Error('PRODUCTION_QC_POST_VALIDATION_ERROR');
    const { data, error } = await client().rpc('sleepee_v31_post_qc_accepted_good_output', { p_qc_event_id: qcEventId });
    if (error) throw error;
    return data as string;
  },
  async getAssignableBatchSerials(batchId: string, modelId: string) {
    if (!batchId || !modelId) throw new Error('PRODUCTION_QC_SERIAL_VALIDATION_ERROR');
    const { data, error } = await client().from('serial_numbers')
      .select('id,serial_number,status,model_id,batch_id')
      .eq('batch_id', batchId).eq('model_id', modelId).in('status', ['generated', 'printed'])
      .order('created_at', { ascending: true });
    if (error) throw error;
    return data || [];
  },
  async getQcAssignedSerials(qcEventId: string) {
    if (!qcEventId) throw new Error('PRODUCTION_QC_SERIAL_VALIDATION_ERROR');
    const { data, error } = await client().from('production_qc_good_output_serials')
      .select('id,qc_event_id,good_output_event_id,serial_id,created_at,serial_numbers(id,serial_number,batch_id,model_id,status)')
      .eq('qc_event_id', qcEventId).order('created_at', { ascending: true });
    if (error) throw error;
    return data || [];
  },
  async assignQcAcceptedSerials(qcEventId: string, serialIds: string[]) {
    const uniqueIds = Array.from(new Set(serialIds || []));
    if (!qcEventId || !uniqueIds.length || uniqueIds.length !== serialIds.length) throw new Error('PRODUCTION_QC_SERIAL_VALIDATION_ERROR');
    const { data, error } = await client().rpc('sleepee_v32_assign_qc_accepted_serials', { p_qc_event_id: qcEventId, p_serial_ids: uniqueIds });
    if (error) throw error;
    return Number(data || 0);
  },
  async recordReworkExecution(input: { dispositionId: string; quantity: number; notes: string }) {
    if (!input.dispositionId || !Number.isInteger(input.quantity) || input.quantity <= 0 || input.notes.trim().length < 3 || input.notes.trim().length > 500) throw new Error('PRODUCTION_REWORK_VALIDATION_ERROR');
    const { data, error } = await client().rpc('sleepee_v30_record_rework_execution', { p_disposition_id: input.dispositionId, p_quantity: input.quantity, p_notes: input.notes.trim() });
    if (error) throw error;
    return data as string;
  },
  async recordReworkQc(input: { dispositionId: string; result: 'qc_accepted' | 'qc_rejected'; quantity: number; notes: string }) {
    if (!input.dispositionId || !['qc_accepted','qc_rejected'].includes(input.result) || !Number.isInteger(input.quantity) || input.quantity <= 0 || input.notes.trim().length < 3 || input.notes.trim().length > 500) throw new Error('PRODUCTION_REWORK_QC_VALIDATION_ERROR');
    const { data, error } = await client().rpc('sleepee_v30_record_rework_qc', { p_disposition_id: input.dispositionId, p_result: input.result, p_quantity: input.quantity, p_notes: input.notes.trim() });
    if (error) throw error;
    return data as string;
  },
  async recordDefectDisposition(input: { defectEventId: string; disposition: 'rework_required' | 'scrap'; quantity: number; reason: string }) {
    if (!input.defectEventId || !['rework_required','scrap'].includes(input.disposition) || !Number.isInteger(input.quantity) || input.quantity <= 0 || input.reason.trim().length < 3 || input.reason.trim().length > 500) {
      throw new Error('PRODUCTION_DEFECT_VALIDATION_ERROR: Invalid disposition input.');
    }
    const { data, error } = await client().rpc('sleepee_v30_dispose_production_defect', {
      p_defect_event_id: input.defectEventId, p_disposition: input.disposition, p_quantity: input.quantity, p_reason: input.reason.trim()
    });
    if (error) throw error;
    return data as string;
  },
  async recordStageEvent(input: { batchLineId: string; routingStepId: string; eventType: 'processed' | 'good_output' | 'defect' | 'rework'; quantity: number; notes: string }) {
    if (!input.batchLineId || !input.routingStepId || !['processed', 'good_output', 'defect', 'rework'].includes(input.eventType)
      || !Number.isInteger(input.quantity) || input.quantity <= 0 || input.notes.trim().length < 3 || input.notes.trim().length > 500) {
      throw new Error('PRODUCTION_STAGE_VALIDATION_ERROR: Invalid stage event input.');
    }
    const { data, error } = await client().rpc('sleepee_v30_record_production_stage_event', {
      p_batch_line_id: input.batchLineId,
      p_routing_step_id: input.routingStepId,
      p_event_type: input.eventType,
      p_quantity: input.quantity,
      p_notes: input.notes.trim()
    });
    if (error) throw error;
    return data as string;
  }
};
