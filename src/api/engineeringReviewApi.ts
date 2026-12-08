/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import { supabase } from '../lib/supabase.ts';

export type EngineeringReviewDecision =
  | 'APPROVE_SOURCE_VALUE'
  | 'REJECT_SOURCE_VALUE'
  | 'REQUEST_CLARIFICATION'
  | 'DUPLICATE_CONFIRMED'
  | 'EXCLUDE_FROM_IMPORT';

export interface EngineeringReviewItem {
  review_id: string; category: string; severity: string; source_file: string; source_row: string;
  subject: string; issue: string; source_evidence: string; recommended_owner: string; created_at: string;
}
export interface EngineeringReviewEvent {
  id: string; review_id: string; decision: EngineeringReviewDecision; approved_value: string | null;
  rationale: string; evidence_reference: string; reviewer_user_id: string; reviewer_role: string; decided_at: string;
}
const client = () => { if (!supabase) throw new Error('Supabase client is not initialized.'); return supabase; };

export const engineeringReviewApi = {
  async listQueue(options: { severity?: string; category?: string; limit?: number; offset?: number } = {}) {
    const limit = Math.min(Math.max(options.limit ?? 100, 1), 500);
    const offset = Math.max(options.offset ?? 0, 0);
    let query = client().from('engineering_review_queue').select('*', { count: 'exact' }).order('severity').order('review_id').range(offset, offset + limit - 1);
    if (options.severity) query = query.eq('severity', options.severity);
    if (options.category) query = query.eq('category', options.category);
    const { data, error, count } = await query;
    if (error) throw error;
    return { items: (data || []) as EngineeringReviewItem[], count: count ?? 0, limit, offset };
  },
  async listDecisionEvents(reviewId?: string) {
    let query = client().from('engineering_review_decision_events').select('*').order('decided_at', { ascending: false }).limit(1000);
    if (reviewId) query = query.eq('review_id', reviewId);
    const { data, error } = await query;
    if (error) throw error;
    return (data || []) as EngineeringReviewEvent[];
  },
  async recordDecision(input: { reviewId: string; decision: EngineeringReviewDecision; approvedValue?: string | null; rationale: string; evidenceReference: string }) {
    if (!input.reviewId?.trim() || !input.rationale?.trim() || !input.evidenceReference?.trim()) throw new Error('ENGINEERING_REVIEW_VALIDATION_ERROR: review, rationale and evidence are required.');
    const approvedValue = input.decision === 'APPROVE_SOURCE_VALUE' ? input.approvedValue?.trim() : null;
    if (input.decision === 'APPROVE_SOURCE_VALUE' && !approvedValue) throw new Error('ENGINEERING_REVIEW_VALIDATION_ERROR: approved value is required.');
    if (input.decision !== 'APPROVE_SOURCE_VALUE' && input.approvedValue?.trim()) throw new Error('ENGINEERING_REVIEW_VALIDATION_ERROR: approved value is only valid for approval.');
    const { data, error } = await client().rpc('sleepee_v034_record_engineering_review_decision', {
      p_review_id: input.reviewId, p_decision: input.decision, p_approved_value: approvedValue ?? null,
      p_rationale: input.rationale.trim(), p_evidence_reference: input.evidenceReference.trim()
    });
    if (error) throw error;
    return data as string;
  }
};
