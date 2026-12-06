/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { supabase } from '../lib/supabase.ts';

function mapSerial(row: any) {
  if (!row) return row;
  const batch = Array.isArray(row.production_batches) ? row.production_batches[0] : row.production_batches;
  const model = Array.isArray(row.models) ? row.models[0] : row.models;
  const brand = Array.isArray(model?.brands) ? model.brands[0] : model?.brands;
  const category = Array.isArray(model?.categories) ? model.categories[0] : model?.categories;
  const activationRaw = Array.isArray(row.warranty_activations) ? row.warranty_activations[0] : row.warranty_activations;
  const activation = activationRaw || null;
  const end = activation?.warranty_end_date ? String(activation.warranty_end_date).slice(0, 10) : '';
  const today = new Date().toISOString().slice(0, 10);
  const isActivated = Boolean(activation?.activation_date || activation?.id);
  return {
    ...row,
    serialNumber: row.serial_number || '',
    batchId: row.batch_id || '',
    modelId: row.model_id || model?.id || '',
    brandId: model?.brand_id || brand?.id || '',
    category: model?.category_id || category?.id || '',
    orderId: batch?.production_order_id || batch?.production_orders?.id || '',
    createdAt: row.created_at || '',
    warrantyActive: isActivated && Boolean(end) && end >= today,
    warrantyStart: activation?.invoice_date || '',
    warrantyEnd: end,
    warrantyDurationYears: Number(activation?.duration_years) || 0,
    invoiceNo: activation?.invoice_number || '',
    invoiceDate: activation?.invoice_date || '',
    customerId: activation?.customer_id || '',
    activationSource: activation ? 'database_snapshot' : '',
    // Customer identity/contact fields are intentionally not bulk-loaded with serial lists.
    customerName: '', customerPhone: '', customerAltPhone: '', customerNationalId: '',
    customerGovernorate: '', customerCity: '', customerAddress: ''
  };
}

const SERIAL_WARRANTY_SELECT = `
  warranty_activations (
    id, customer_id, invoice_number, invoice_date, activation_date, duration_years, warranty_end_date
  )
`;

const getClient = () => {
  if (!supabase) throw new Error('Supabase client is not initialized.');
  return supabase;
};

export const serialNumbersApi = {
  async getAll() {
    const { data, error } = await getClient()
      .from('serial_numbers')
      .select(`
        *,
        production_batches (
          id,
          batch_number,
          status,
          production_orders (
            id,
            order_number,
            status
          )
        ),
        models (
          id, brand_id, category_id,
          name_ar,
          name_en,
          brands (id, name_ar, name_en)
        ),
        ${SERIAL_WARRANTY_SELECT}
      `)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return (data || []).map(mapSerial);
  },

  async getById(id: string) {
    const { data, error } = await getClient()
      .from('serial_numbers')
      .select(`
        *,
        production_batches (
          id,
          batch_number,
          status,
          created_at,
          production_orders (
            id,
            order_number,
            status,
            created_at
          )
        ),
        models (
          id, brand_id, category_id,
          name_ar,
          name_en,
          brands (id, name_ar, name_en),
          categories (id, name_ar, name_en)
        ),
        ${SERIAL_WARRANTY_SELECT},
        serial_history (
          id,
          event_type,
          event_date,
          notes,
          created_by
        )
      `)
      .eq('id', id)
      .maybeSingle();
    if (error) throw error;
    return data ? mapSerial(data) : null;
  },

  async search(filters: {
    query?: string;
    batchId?: string;
    modelId?: string;
    status?: string;
  }) {
    let q = getClient()
      .from('serial_numbers')
      .select(`
        *,
        production_batches (
          id,
          batch_number,
          status,
          production_orders (
            id,
            order_number,
            status
          )
        ),
        models (
          id, brand_id, category_id,
          name_ar,
          name_en,
          brands (id, name_ar, name_en)
        ),
        ${SERIAL_WARRANTY_SELECT}
      `);

    if (filters.status && filters.status !== 'all') {
      q = q.eq('status', filters.status);
    }
    if (filters.batchId && filters.batchId !== 'all') {
      q = q.eq('batch_id', filters.batchId);
    }
    if (filters.modelId && filters.modelId !== 'all') {
      q = q.eq('model_id', filters.modelId);
    }

    if (filters.query && filters.query.trim()) {
      const trimmed = filters.query.trim();
      const orConditions: string[] = [`serial_number.ilike.%${trimmed}%`];

      // Match batch numbers
      const { data: matchedBatches } = await getClient()
        .from('production_batches')
        .select('id')
        .ilike('batch_number', `%${trimmed}%`);
      const matchedBatchIds = (matchedBatches || []).map((b: any) => b.id);

      // Match order numbers -> batch ids
      const { data: matchedOrders } = await getClient()
        .from('production_orders')
        .select('id')
        .ilike('order_number', `%${trimmed}%`);
      if (matchedOrders && matchedOrders.length > 0) {
        const orderIds = matchedOrders.map((o: any) => o.id);
        const { data: batchesFromOrders } = await getClient()
          .from('production_batches')
          .select('id')
          .in('production_order_id', orderIds);
        if (batchesFromOrders) {
          matchedBatchIds.push(...batchesFromOrders.map((b: any) => b.id));
        }
      }

      // Match model names
      const { data: matchedModels } = await getClient()
        .from('models')
        .select('id')
        .or(`name_ar.ilike.%${trimmed}%,name_en.ilike.%${trimmed}%`);
      const matchedModelIds = (matchedModels || []).map((m: any) => m.id);

      const uniqueBatchIds = Array.from(new Set(matchedBatchIds));
      if (uniqueBatchIds.length > 0) {
        orConditions.push(`batch_id.in.(${uniqueBatchIds.join(',')})`);
      }
      if (matchedModelIds.length > 0) {
        orConditions.push(`model_id.in.(${Array.from(new Set(matchedModelIds)).join(',')})`);
      }

      q = q.or(orConditions.join(','));
    }

    const { data, error } = await q.order('created_at', { ascending: false });
    if (error) throw error;
    return (data || []).map(mapSerial);
  },

  async generate(batchId: string) {
    const cleanBatchId = (batchId && batchId.trim() !== '') ? batchId : null;

    if (!cleanBatchId) {
      throw new Error('Serialization failed: A valid production batch ID is required.');
    }

    // Load the selected Production Batch from PostgreSQL with production orders and lines
    const { data: batchData, error: batchErr } = await getClient()
      .from('production_batches')
      .select(`
        id,
        status,
        batch_number,
        production_order_id,
        production_orders (id, order_number, status),
        production_batch_lines (
          id,
          production_order_line_id,
          quantity,
          production_order_lines (id, model_id, quantity)
        )
      `)
      .eq('id', cleanBatchId)
      .maybeSingle();

    if (batchErr) throw batchErr;
    if (!batchData) {
      throw new Error('Serialization failed: Production batch not found in database.');
    }

    // Validate Batch status must be 'created'
    if (batchData.status !== 'created') {
      throw new Error(`BATCH_ALREADY_SERIALIZED: Production batch ${batchData.batch_number || cleanBatchId} status is '${batchData.status}'. Serialization can only be executed on batches in 'created' status.`);
    }

    const prodOrder: any = Array.isArray(batchData.production_orders)
      ? batchData.production_orders[0]
      : batchData.production_orders;

    if (!prodOrder) {
      throw new Error('Serialization failed: No linked production order found for this batch.');
    }

    // A batch is created only after approval; subsequent partial batches may serialize while the order is partially completed.
    const validOrderStatuses = ['in_production', 'partially_completed'];
    const isOrderValid = validOrderStatuses.includes(prodOrder.status);

    if (!isOrderValid) {
      throw new Error(`ORDER_NOT_READY_FOR_SERIALIZATION: Production Order ${prodOrder.order_number || prodOrder.id} status is '${prodOrder.status}'. Order must be in production or partially completed before serializing.`);
    }

    const batchLines: any[] = batchData.production_batch_lines || [];
    if (batchLines.length === 0) {
      throw new Error('BATCH_ALLOCATION_MISSING: This batch has no immutable order-line quantity allocations.');
    }
    const hasMissingModel = batchLines.some((line: any) => {
      const orderLine = Array.isArray(line.production_order_lines) ? line.production_order_lines[0] : line.production_order_lines;
      return !orderLine?.model_id;
    });
    if (hasMissingModel) throw new Error('BATCH_MODEL_MISSING: One or more allocated order lines do not have a model ID.');
    const actualQty = batchLines.reduce((sum: number, line: any) => sum + (Number(line.quantity) || 0), 0);
    if (!Number.isInteger(actualQty) || actualQty <= 0) throw new Error('BATCH_QUANTITY_INVALID: Allocated production quantity must be a positive integer.');

    // Execute authoritative generate_serials RPC with p_batch_id and p_qty
    const { data, error } = await getClient().rpc('generate_serials', {
      p_batch_id: cleanBatchId,
      p_qty: actualQty
    });

    if (error) {
      throw error;
    }

    return data || true;
  },

  async getHistory(serialId: string) {
    const { data, error } = await getClient()
      .from('serial_history')
      .select('*')
      .eq('serial_id', serialId)
      .order('event_date', { ascending: true });
    if (error) throw error;
    return data || [];
  },

  async updateStatus(_serialIds: string[], _status: string) {
    throw new Error('SERIAL_STATUS_CHANGE_BLOCKED: Direct browser updates to serial status are disabled. Use the approved domain RPC; printer success has not been physically validated yet.');
  }
};
