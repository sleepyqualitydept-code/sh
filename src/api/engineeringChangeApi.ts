import { supabase } from '../lib/supabase.ts';

const getClient = () => {
  if (!supabase) throw new Error('Supabase client is not initialized. Configure the existing project credentials first.');
  return supabase;
};
const unwrap = (data: any, error: any) => {
  if (error) {
    const message = String(error.message || error);
    if (/relation .* does not exist|could not find the table|schema cache/i.test(message)) {
      throw new Error('ENGINEERING_CHANGE_SCHEMA_NOT_DEPLOYED: راجع Migration 037 قبل استخدام دورة التغيير الهندسي.');
    }
    throw error;
  }
  return data;
};
export const engineeringChangeApi = {
  async list(modelId?: string) {
    let query = getClient().from('engineering_change_requests').select('*,models(name_ar,name_en),engineering_change_events(id,from_status,to_status,action,rationale,created_at)').order('created_at', { ascending: false }).limit(500);
    if (modelId) query = query.eq('model_id', modelId);
    const { data, error } = await query;
    return unwrap(data || [], error);
  },
  async create(payload: { model_id: string; affected_production_version_id: string | null; change_type: string; title: string; reason: string; impact_assessment: string | null; source_reference: string | null }) {
    const { data, error } = await getClient().from('engineering_change_requests').insert(payload).select('*').single();
    return unwrap(data, error);
  },
  async updateDraft(id: string, payload: { affected_production_version_id: string | null; change_type: string; title: string; reason: string; impact_assessment: string | null; source_reference: string | null }) {
    const { data, error } = await getClient().from('engineering_change_requests').update(payload).eq('id', id).eq('status', 'draft').select('*').single();
    return unwrap(data, error);
  },
  async transition(id: string, action: 'submit' | 'start_review' | 'approve' | 'reject' | 'implement' | 'cancel', rationale: string, effectiveDate: string | null, resultingProductionVersionId: string | null) {
    const { data, error } = await getClient().rpc('sleepee_v23_transition_engineering_change', {
      p_request_id: id,
      p_action: action,
      p_rationale: rationale,
      p_effective_date: effectiveDate,
      p_resulting_production_version_id: resultingProductionVersionId
    });
    return unwrap(data, error);
  }
};
