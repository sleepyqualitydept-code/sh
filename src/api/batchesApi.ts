/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { supabase } from '../lib/supabase.ts';

function mapBatch(row: any) {
  const order = Array.isArray(row?.production_orders) ? row.production_orders[0] : row?.production_orders;
  const lines = Array.isArray(row?.production_batch_lines) ? row.production_batch_lines : [];
  const quantity = lines.reduce((sum: number, line: any) => sum + (Number.isFinite(Number(line?.quantity)) ? Number(line.quantity) : 0), 0);
  return {
    ...row,
    batchNumber: row?.batch_number || '',
    orderId: row?.production_order_id || order?.id || '',
    quantity: quantity > 0 ? quantity : 0,
    createdAt: row?.created_at || '',
    production_orders: order || null,
    production_batch_lines: lines
  };
}

const getClient = () => {
  if (!supabase) throw new Error('Supabase client is not initialized.');
  return supabase;
};

export const batchesApi = {
  async getAll() {
    const { data, error } = await getClient()
      .from('production_batches')
      .select(`
        *,
        production_batch_lines (
          id,
          production_order_line_id,
          quantity,
          production_order_lines (id, model_id, brand_id, category_id, quantity, width_cm, length_cm, height_cm, production_version_id)
        ),
        production_orders (
          id,
          order_number,
          status,
          created_at,
          production_order_lines (
            id,
            category_id,
            model_id,
            quantity,
            width_cm,
            length_cm,
            height_cm,
            categories (id, name_ar, name_en),
            models:models!production_order_lines_model_id_fkey (
              id,
              category_id,
              name_ar,
              name_en,
              categories (id, name_ar, name_en)
            )
          )
        )
      `)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return (data || []).map(mapBatch);
  },

  async getById(id: string) {
    const { data, error } = await getClient()
      .from('production_batches')
      .select(`
        *,
        production_batch_lines (
          id,
          production_order_line_id,
          quantity,
          production_order_lines (id, model_id, brand_id, category_id, quantity, width_cm, length_cm, height_cm, production_version_id)
        ),
        production_orders (
          id,
          order_number,
          status,
          created_at,
          production_order_lines (
            id,
            category_id,
            model_id,
            quantity,
            width_cm,
            length_cm,
            height_cm,
            categories (id, name_ar, name_en),
            models:models!production_order_lines_model_id_fkey (
              id,
              category_id,
              name_ar,
              name_en,
              categories (id, name_ar, name_en)
            )
          )
        )
      `)
      .eq('id', id)
      .single();
    if (error) throw error;
    return data ? mapBatch(data) : null;
  },

  async createBatch(
    orderId: string,
    requestedAllocations?: Array<{ production_order_line_id: string; quantity: number }>
  ) {
    if (!orderId || !orderId.trim()) throw new Error('BATCH_VALIDATION_ERROR: A linked production order is required.');

    let allocations = requestedAllocations;
    if (!allocations) {
      // The guided single-order wizard releases the remaining quantity in one batch.
      const { data: orderLines, error: lineError } = await getClient()
        .from('production_order_lines')
        .select('id, quantity')
        .eq('production_order_id', orderId);
      if (lineError) throw lineError;
      const existingBatches = (await this.getAll()).filter((batch: any) => batch.production_order_id === orderId);
      allocations = (orderLines || []).map((line: any) => {
        const allocated = existingBatches.reduce((sum: number, batch: any) =>
          sum + (batch.production_batch_lines || [])
            .filter((allocation: any) => allocation.production_order_line_id === line.id)
            .reduce((lineSum: number, allocation: any) => lineSum + Number(allocation.quantity || 0), 0), 0);
        return { production_order_line_id: line.id, quantity: Math.max(0, Number(line.quantity) - allocated) };
      }).filter((allocation: any) => allocation.quantity > 0);
    }

    if (!allocations.length || allocations.some((item) => !item.production_order_line_id || !Number.isInteger(Number(item.quantity)) || Number(item.quantity) <= 0)) {
      throw new Error('BATCH_VALIDATION_ERROR: Select a positive whole quantity from at least one remaining order line.');
    }

    const { data: batchId, error } = await getClient().rpc('create_production_batch_v1', {
      p_order_id: orderId,
      p_allocations: allocations.map((item) => ({
        production_order_line_id: item.production_order_line_id,
        quantity: Number(item.quantity)
      }))
    });
    if (error) throw error;
    if (!batchId) throw new Error('BATCH_CREATE_FAILED: Database did not return the created batch ID.');
    return this.getById(String(batchId));
  },

  async updateStatus(id: string, status: string) {
    if (status === 'printed') {
      throw new Error('BATCH_PRINT_STATUS_BLOCKED: Only a validated physical printer integration may mark a batch printed.');
    }
    const { data, error } = await getClient().rpc('update_production_batch_status_v1', {
      p_batch_id: id,
      p_status: status
    });
    if (error) throw error;
    return data;
  }
};
