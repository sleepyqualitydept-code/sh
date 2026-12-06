/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { supabase } from '../lib/supabase.ts';
import { labelTemplatesApi, LabelTemplate, TemplateSnapshot } from './labelTemplatesApi.ts';
import { serialNumbersApi } from './serialNumbersApi.ts';
import { batchesApi } from './batchesApi.ts';

const getClient = () => {
  if (!supabase) throw new Error('Supabase client is not initialized.');
  return supabase;
};

export type PrintJobStatus = 'pending' | 'processing' | 'printed' | 'failed' | 'cancelled' | 'paused';

export interface PrintJobMetadata {
  job_number: string;
  batch_id: string;
  printer: string;
  status: PrintJobStatus;
  total_labels: number;
  printed_labels: number;
  failed_labels: number;
  error_message?: string;
  is_reprint?: boolean;
  reprint_reason?: string;
  target_serial_id?: string;
  template_snapshot?: TemplateSnapshot;
}

export interface PrintJob {
  id: string;
  job_number: string;
  batch_id: string;
  template_id: string;
  printer_name: string;
  copies: number;
  status: PrintJobStatus;
  total_labels: number;
  printed_labels: number;
  failed_labels: number;
  error_message?: string;
  is_reprint?: boolean;
  reprint_reason?: string;
  target_serial_id?: string;
  template_snapshot?: TemplateSnapshot;
  created_by?: string | null;
  created_at: string;
  // Joined relations
  label_templates?: LabelTemplate | null;
  production_batches?: any;
}

// Helpers to serialize and deserialize PostgreSQL metadata
function parsePrinterPayload(rawMetadata: unknown, rawPrinterName: unknown, fallbackId: string): PrintJobMetadata {
  let parsed: any = null;
  if (rawMetadata && typeof rawMetadata === 'object' && !Array.isArray(rawMetadata)) {
    parsed = rawMetadata;
  } else if (typeof rawMetadata === 'string' && rawMetadata.trim()) {
    try { parsed = JSON.parse(rawMetadata); } catch { parsed = null; }
  }
  // Backward compatibility for older rows where job metadata was serialized into printer_name.
  if (!parsed && typeof rawPrinterName === 'string' && rawPrinterName.trim().startsWith('{')) {
    try { parsed = JSON.parse(rawPrinterName); } catch { parsed = null; }
  }
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    return {
      job_number: parsed.job_number || `JOB-${new Date().getFullYear()}-${fallbackId.slice(0, 8).toUpperCase()}`,
      batch_id: parsed.batch_id || '',
      printer: parsed.printer || (typeof rawPrinterName === 'string' ? rawPrinterName : '') || 'Zebra ZD220 Direct Thermal',
      status: parsed.status || 'pending',
      total_labels: Number(parsed.total_labels) || 0,
      printed_labels: Number(parsed.printed_labels) || 0,
      failed_labels: Number(parsed.failed_labels) || 0,
      error_message: parsed.error_message || undefined,
      is_reprint: !!parsed.is_reprint,
      reprint_reason: parsed.reprint_reason || undefined,
      target_serial_id: parsed.target_serial_id || undefined,
      template_snapshot: parsed.template_snapshot && typeof parsed.template_snapshot === 'object' ? parsed.template_snapshot : undefined
    };
  }
  return {
    job_number: `JOB-${new Date().getFullYear()}-${fallbackId.slice(0, 8).toUpperCase()}`,
    batch_id: '',
    printer: typeof rawPrinterName === 'string' && rawPrinterName.trim() ? rawPrinterName : 'Zebra ZD220 Direct Thermal',
    status: 'pending',
    total_labels: 0,
    printed_labels: 0,
    failed_labels: 0
  };
}

export const printJobsApi = {
  async getAll(): Promise<PrintJob[]> {
    const { data, error } = await getClient()
      .from('print_jobs')
      .select(`
        *,
        label_templates (*)
      `)
      .order('created_at', { ascending: false });

    if (error) throw error;
    if (!data) return [];

    // Map database records and enrich with batch details
    const jobs: PrintJob[] = [];
    for (const row of data) {
      const meta = parsePrinterPayload(row.job_metadata, row.printer_name, row.id);
      
      let batchData: any = null;
      if (meta.batch_id) {
        try {
          batchData = await batchesApi.getById(meta.batch_id);
        } catch {
          // ignore batch lookup failure
        }
      }

      jobs.push({
        id: row.id,
        job_number: meta.job_number,
        batch_id: meta.batch_id,
        template_id: row.template_id,
        printer_name: meta.printer,
        copies: row.copies || 1,
        status: meta.status,
        total_labels: meta.total_labels,
        printed_labels: meta.printed_labels,
        failed_labels: meta.failed_labels,
        error_message: meta.error_message,
        is_reprint: meta.is_reprint,
        reprint_reason: meta.reprint_reason,
        target_serial_id: meta.target_serial_id,
        template_snapshot: meta.template_snapshot,
        created_by: row.created_by,
        created_at: row.created_at,
        label_templates: row.label_templates,
        production_batches: batchData
      });
    }

    return jobs;
  },

  async getById(id: string): Promise<PrintJob | null> {
    const { data, error } = await getClient()
      .from('print_jobs')
      .select(`
        *,
        label_templates (*)
      `)
      .eq('id', id)
      .maybeSingle();

    if (error) throw error;
    if (!data) return null;

    const meta = parsePrinterPayload(data.job_metadata, data.printer_name, data.id);
    let batchData: any = null;
    if (meta.batch_id) {
      try {
        batchData = await batchesApi.getById(meta.batch_id);
      } catch {
        // ignore
      }
    }

    return {
      id: data.id,
      job_number: meta.job_number,
      batch_id: meta.batch_id,
      template_id: data.template_id,
      printer_name: meta.printer,
      copies: data.copies || 1,
      status: meta.status,
      total_labels: meta.total_labels,
      printed_labels: meta.printed_labels,
      failed_labels: meta.failed_labels,
      error_message: meta.error_message,
      is_reprint: meta.is_reprint,
      reprint_reason: meta.reprint_reason,
      target_serial_id: meta.target_serial_id,
      template_snapshot: meta.template_snapshot,
      created_by: data.created_by,
      created_at: data.created_at,
      label_templates: data.label_templates,
      production_batches: batchData
    };
  },

  async createJob(params: {
    batchId: string;
    templateId: string;
    targetSerialId?: string;
    templateSnapshotOverride?: TemplateSnapshot;
    printerName?: string;
    copies?: number;
    userId?: string;
    isReprint?: boolean;
    reprintReason?: string;
  }): Promise<PrintJob> {
    const { 
      batchId, 
      templateId,
      targetSerialId,
      templateSnapshotOverride,
      printerName = 'Zebra ZD220 Direct Thermal', 
      copies = 1, 
      userId,
      isReprint = false,
      reprintReason
    } = params;

    if (!batchId || batchId.trim() === '') {
      throw new Error('PRINT_VALIDATION_ERROR: A valid production batch ID is required.');
    }

    // 1. Verify batch exists and status is serialized or printed
    const batch = await batchesApi.getById(batchId);
    if (!batch) {
      throw new Error('PRINT_VALIDATION_ERROR: Production batch not found in database.');
    }

    if (batch.status !== 'serialized' && batch.status !== 'printed') {
      throw new Error(`PRINT_VALIDATION_ERROR: Batch ${batch.batch_number || batchId} status is '${batch.status}'. Only SERIALIZED or PRINTED batches are eligible for printing.`);
    }

    // 2. Fetch serials for batch and reject if zero serials exist.
    const serials = await serialNumbersApi.search({ batchId });
    if (!serials || serials.length === 0) {
      throw new Error(`PRINT_VALIDATION_ERROR: Cannot create print job for batch ${batch.batch_number || batchId}. No serial numbers exist for this batch.`);
    }
    const targetSerial = targetSerialId ? serials.find((serial: any) => serial.id === targetSerialId) : null;
    if (targetSerialId && !targetSerial) {
      throw new Error('PRINT_VALIDATION_ERROR: The selected reprint serial does not belong to the chosen batch.');
    }
    const selectedSerials = targetSerialId ? [targetSerial!] : serials;

    // 3. Resolve the model's category so the chosen template cannot silently cross product categories.
    let resolvedCategoryId: string | null = null;
    const categorySerial: any = targetSerial || serials[0];
    const batchModelId = categorySerial?.model_id || categorySerial?.modelId || categorySerial?.models?.id || null;
    const prodOrder = Array.isArray((batch as any).production_orders)
      ? (batch as any).production_orders[0]
      : (batch as any).production_orders;
    const lines: any[] = Array.isArray(prodOrder?.production_order_lines)
      ? prodOrder.production_order_lines
      : (prodOrder?.production_order_lines ? [prodOrder.production_order_lines] : []);
    const matchedLine = batchModelId
      ? lines.find((line: any) => line.model_id === batchModelId)
      : (lines.length > 0 ? lines[0] : null);

    if (matchedLine?.category_id) {
      resolvedCategoryId = matchedLine.category_id;
    } else if (matchedLine?.models?.category_id) {
      resolvedCategoryId = matchedLine.models.category_id;
    } else if (matchedLine?.models?.categories?.id) {
      resolvedCategoryId = matchedLine.models.categories.id;
    }

    if (!resolvedCategoryId && batch.production_order_id) {
      let lineQuery = getClient()
        .from('production_order_lines')
        .select('id, category_id, model_id, models:models!production_order_lines_model_id_fkey (id, category_id)')
        .eq('production_order_id', batch.production_order_id);
      if (batchModelId) lineQuery = lineQuery.eq('model_id', batchModelId);
      const { data: directLine, error: lineError } = await lineQuery.limit(1).maybeSingle();
      if (lineError) throw new Error(`PRINT_VALIDATION_ERROR: Could not resolve production category: ${lineError.message}`);
      if (directLine) resolvedCategoryId = directLine.category_id || (directLine.models as any)?.category_id || null;
    }

    if (!resolvedCategoryId && batchModelId) {
      const { data: modelData, error: modelError } = await getClient()
        .from('models')
        .select('id, category_id')
        .eq('id', batchModelId)
        .maybeSingle();
      if (modelError) throw new Error(`PRINT_VALIDATION_ERROR: Could not resolve model category: ${modelError.message}`);
      if (modelData?.category_id) resolvedCategoryId = modelData.category_id;
    }

    if (!resolvedCategoryId) {
      throw new Error(`PRINT_VALIDATION_ERROR: Product category could not be resolved for batch ${batch.batch_number || batchId}. Assign the batch's model to an approved category before printing.`);
    }
    if (!templateId || !templateId.trim()) {
      throw new Error('PRINT_VALIDATION_ERROR: Choose an active, published label template before creating a print job. Automatic 100x100 fallback is disabled.');
    }

    // 4. Load the exact chosen template. No size/category fallback is allowed.
    const { data: tData, error: templateQueryError } = await getClient()
      .from('label_templates')
      .select('*, categories (id, name_ar, name_en)')
      .eq('id', templateId)
      .maybeSingle();
    if (templateQueryError) throw new Error(`PRINT_VALIDATION_ERROR: Could not load selected label template: ${templateQueryError.message}`);
    if (!tData) throw new Error('PRINT_VALIDATION_ERROR: Selected label template not found in database.');
    const parsedTemplateJson = typeof tData.template_json === 'string' ? JSON.parse(tData.template_json) : tData.template_json;
    const template: LabelTemplate = { ...tData, template_json: parsedTemplateJson };
    const isCurrentTemplatePublished = template.is_active && template.template_json?.status === 'published';
    if (!isCurrentTemplatePublished && !templateSnapshotOverride) {
      throw new Error('PRINT_VALIDATION_ERROR: The selected label template is not active and published.');
    }
    if (template.category_id !== resolvedCategoryId) {
      throw new Error(`PRINT_VALIDATION_ERROR: The selected template belongs to a different category than the batch. Choose a template for category ${resolvedCategoryId}.`);
    }

    const jobTemplateSnapshot: TemplateSnapshot = templateSnapshotOverride || {
      name: template.name,
      category_id: template.category_id,
      label_width: template.label_width,
      label_height: template.label_height,
      description: template.template_json.description || '',
      elements: JSON.parse(JSON.stringify(template.template_json.elements)),
      version: template.template_json.version || '1.0'
    };
    if (jobTemplateSnapshot.category_id !== resolvedCategoryId) {
      throw new Error('PRINT_VALIDATION_ERROR: The saved template snapshot category does not match the batch category.');
    }
    const snapshotForValidation: LabelTemplate = {
      ...template,
      name: jobTemplateSnapshot.name,
      category_id: jobTemplateSnapshot.category_id,
      label_width: jobTemplateSnapshot.label_width,
      label_height: jobTemplateSnapshot.label_height,
      is_active: true,
      template_json: {
        ...template.template_json,
        status: 'published',
        version: jobTemplateSnapshot.version,
        description: jobTemplateSnapshot.description,
        elements: jobTemplateSnapshot.elements
      }
    };
    const templateValidation = labelTemplatesApi.validateTemplate(snapshotForValidation);
    if (!templateValidation.valid) {
      throw new Error(`PRINT_VALIDATION_ERROR: The selected template snapshot is invalid: ${templateValidation.errors.join(' ')}`);
    }

    const safeCopies = Number.isInteger(copies) && copies > 0 ? Math.min(copies, 10) : 1;
    const totalLabelsCount = selectedSerials.length * safeCopies;
    const year = new Date().getFullYear();
    const randomHex = Math.random().toString(36).substring(2, 8).toUpperCase();
    const generatedJobNumber = `JOB-${year}-${randomHex}`;

    // Metadata payload stored persistently in PostgreSQL
    const metaPayload: PrintJobMetadata = {
      job_number: generatedJobNumber,
      batch_id: batchId,
      printer: printerName,
      status: 'pending', // Explicitly PENDING initially
      total_labels: totalLabelsCount,
      printed_labels: 0,
      failed_labels: 0,
      is_reprint: isReprint,
      reprint_reason: reprintReason,
      target_serial_id: targetSerialId,
      template_snapshot: JSON.parse(JSON.stringify(jobTemplateSnapshot))
    };

    const { data: inserted, error: insertErr } = await getClient()
      .from('print_jobs')
      .insert([{
        template_id: template.id,
        printer_name: printerName,
        job_metadata: metaPayload,
        copies: safeCopies,
        created_by: userId || null
      }])
      .select(`
        *,
        label_templates (*)
      `);

    if (insertErr || !inserted?.[0]) {
      throw new Error(insertErr?.message || 'Failed to persist print job in PostgreSQL database.');
    }

    const row = inserted[0];
    return {
      id: row.id,
      job_number: generatedJobNumber,
      batch_id: batchId,
      template_id: template.id,
      printer_name: printerName,
      copies: safeCopies,
      status: 'pending',
      total_labels: totalLabelsCount,
      printed_labels: 0,
      failed_labels: 0,
      is_reprint: isReprint,
      reprint_reason: reprintReason,
      target_serial_id: targetSerialId,
      template_snapshot: metaPayload.template_snapshot,
      created_by: row.created_by,
      created_at: row.created_at,
      label_templates: template,
      production_batches: batch
    };
  },

  async updateJobStatus(jobId: string, status: PrintJobStatus): Promise<void> {
    if (status === 'printed') {
      throw new Error('PRINT_STATUS_BLOCKED: Only a physically validated print adapter may record a printed result.');
    }
    const { error } = await getClient().rpc('update_print_job_status_v1', {
      p_job_id: jobId,
      p_status: status,
      p_error_message: null
    });
    if (error) throw error;
  },

  async startPrint(jobId: string): Promise<void> {
    const job = await this.getById(jobId);
    if (!job) throw new Error('PRINT_JOB_NOT_FOUND: Print job does not exist.');
    if (job.status === 'cancelled') {
      throw new Error('PRINT_JOB_CANCELLED: Cancelled print jobs cannot be started.');
    }
    if (job.status === 'printed') {
      throw new Error('PRINT_JOB_ALREADY_COMPLETED: This print job has already completed printing.');
    }

    // Transition from pending/paused/failed -> processing in PostgreSQL
    await this.updateJobStatus(jobId, 'processing');
  },

  async pauseJob(jobId: string): Promise<void> {
    const job = await this.getById(jobId);
    if (!job) throw new Error('PRINT_JOB_NOT_FOUND: Print job does not exist.');
    if (job.status !== 'processing') {
      throw new Error('INVALID_JOB_STATE: Only actively processing jobs can be paused.');
    }
    await this.updateJobStatus(jobId, 'paused');
  },

  async resumeJob(jobId: string): Promise<void> {
    const job = await this.getById(jobId);
    if (!job) throw new Error('PRINT_JOB_NOT_FOUND: Print job does not exist.');
    if (job.status !== 'paused') {
      throw new Error('INVALID_JOB_STATE: Only paused jobs can be resumed.');
    }
    await this.updateJobStatus(jobId, 'processing');
  },

  async cancelJob(jobId: string): Promise<void> {
    const job = await this.getById(jobId);
    if (!job) throw new Error('PRINT_JOB_NOT_FOUND: Print job does not exist.');
    if (job.status === 'printed') {
      throw new Error('INVALID_JOB_STATE: Completed print jobs cannot be cancelled.');
    }
    await this.updateJobStatus(jobId, 'cancelled');
  },

  /**
   * Fail-closed printer execution boundary.
   * A real Browser Print renderer/dispatch adapter and physical acceptance tests are still required.
   *
   * REQUIRED STATE RULE:
   * - If printer is OFFLINE before physical execution begins:
   *   Status remains PENDING. Do NOT convert PENDING -> FAILED.
   *   Do NOT mark batch printed. Do NOT mark serial printed. Do NOT create print history.
   * - If printer is ONLINE and execution begins:
   *   Job transitions PENDING -> PROCESSING.
   *   If actual printing execution fails after reaching PROCESSING:
   *   Job transitions PROCESSING -> FAILED and records actual failure reason.
   *   If printing completes:
   *   Job transitions PROCESSING -> PRINTED, batch -> printed, serials -> printed.
   */
  async executePrint(jobId: string, options?: { userId?: string }): Promise<{
    success: boolean;
    isOffline?: boolean;
    printedCount: number;
    error?: string;
  }> {
    const job = await this.getById(jobId);
    if (!job) throw new Error('PRINT_JOB_NOT_FOUND: Print job does not exist.');
    if (job.status === 'cancelled') throw new Error('PRINT_JOB_CANCELLED: Cannot execute a cancelled print job.');
    if (job.status === 'printed') throw new Error('PRINT_JOB_ALREADY_COMPLETED: This print job has already completed printing.');

    // Fail closed until a genuine Zebra Browser Print dispatch and approved template-to-ZPL
    // renderer have been bundled and physically validated. A boolean UI flag is not hardware proof.
    // This path intentionally does not touch job, batch, serial, or print-history records.
    const browserPrintAvailable = typeof window !== 'undefined' && Boolean((window as any).BrowserPrint);
    return {
      success: false,
      isOffline: true,
      printedCount: 0,
      error: browserPrintAvailable
        ? 'BROWSER_PRINT_RENDERER_NOT_READY: Browser Print is detectable, but approved template rendering and physical acceptance testing are still required. No database state was changed.'
        : 'BROWSER_PRINT_NOT_CONFIGURED: The genuine Zebra Browser Print SDK is not available in this candidate. The job was not executed; no Printed status or print history was recorded.'
    };
  }
};
