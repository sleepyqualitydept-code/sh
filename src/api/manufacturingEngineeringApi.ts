import { supabase } from '../lib/supabase.ts';

const getClient = () => {
  if (!supabase) throw new Error('Supabase client is not initialized. Configure the existing project credentials first.');
  return supabase;
};

function explainMigrationError(error: any): never {
  const message = String(error?.message || error || 'Unknown database error');
  if (/relation .* does not exist|could not find the table|schema cache/i.test(message)) {
    throw new Error('MANUFACTURING_ENGINEERING_NOT_DEPLOYED: هندسة المنتج وBOM وRouting تحتاج إلى مراجعة وتطبيق ترحيل الإضافة بعد فحص قاعدة Supabase الحالية وموافقة المالك. لم يتم إنشاء أي بيانات محلية بديلة.');
  }
  throw error instanceof Error ? error : new Error(message);
}

export const manufacturingEngineeringApi = {
  async getActiveMachines() {
    const { data, error } = await getClient().from('factory_machines').select('id,machine_code,name_ar,name_en,department_code,production_line_type,status,source_reference,machine_capabilities(operation_code,is_active)').eq('status', 'active').order('department_code').order('machine_code');
    if (error) explainMigrationError(error);
    return data || [];
  },

  async getActiveMaterials() {
    const { data, error } = await getClient().from('raw_materials')
      .select('id,material_code,old_material_code,name_ar,name_en,base_uom,is_active')
      .eq('is_active', true).order('material_code').limit(2000);
    if (error) explainMigrationError(error);
    return data || [];
  },

  async getModelSpec(modelId: string) {
    const { data, error } = await getClient().from('model_engineering_specs').select('*').eq('model_id', modelId).maybeSingle();
    if (error) explainMigrationError(error);
    return data;
  },

  async saveModelSpec(payload: {
    model_id: string;
    construction_type: string | null;
    manufacturing_system: string | null;
    face_configuration: string | null;
    spring_wire_diameter_mm: number | null;
    notes: string | null;
    source_reference: string | null;
  }) {
    const { data, error } = await getClient().from('model_engineering_specs').upsert(payload, { onConflict: 'model_id' }).select('*').single();
    if (error) explainMigrationError(error);
    return data;
  },

  async getBomVersions(modelId: string) {
    const { data, error } = await getClient().from('product_bom_versions').select('*').eq('model_id', modelId).order('created_at', { ascending: false });
    if (error) explainMigrationError(error);
    return data || [];
  },

  async getBomComponents(versionId: string) {
    const { data, error } = await getClient().from('product_bom_components').select('*').eq('bom_version_id', versionId).order('sequence_no', { ascending: true });
    if (error) explainMigrationError(error);
    return data || [];
  },

  async createBomDraft(payload: { model_id: string; version_code: string; source_reference?: string | null; notes?: string | null }) {
    const { data, error } = await getClient().from('product_bom_versions').insert({
      model_id: payload.model_id,
      version_code: payload.version_code.trim(),
      status: 'draft',
      source_reference: payload.source_reference || null,
      notes: payload.notes || null
    }).select('*').single();
    if (error) explainMigrationError(error);
    return data;
  },

  async cloneBomToDraft(sourceVersionId: string, versionCode: string) {
    const client = getClient();
    const { data: source, error: sourceError } = await client.from('product_bom_versions').select('*').eq('id', sourceVersionId).single();
    if (sourceError) explainMigrationError(sourceError);
    if (!['draft', 'approved'].includes(source.status)) throw new Error('Only draft or approved BOM versions can be copied.');
    const { data: rows, error: rowsError } = await client.from('product_bom_components').select('sequence_no,component_type,component_code,component_name_ar,component_name_en,quantity,unit_of_measure,length_cm,width_cm,height_cm,face_scope,attachment_method,is_required,source_reference,source_description,notes,material_id').eq('bom_version_id', sourceVersionId).order('sequence_no');
    if (rowsError) explainMigrationError(rowsError);
    const { data: draft, error: draftError } = await client.from('product_bom_versions').insert({ model_id: source.model_id, version_code: versionCode.trim(), status: 'draft', source_reference: source.source_reference, notes: `Copied from ${source.version_code}. ${source.notes || ''}`.trim() }).select('*').single();
    if (draftError) explainMigrationError(draftError);
    try {
      if (rows?.length) {
        const { error } = await client.from('product_bom_components').insert(rows.map((row: any) => ({ ...row, bom_version_id: draft.id })));
        if (error) throw error;
      }
    } catch (error) {
      await client.from('product_bom_versions').delete().eq('id', draft.id);
      explainMigrationError(error);
    }
    return { version: draft, copiedCount: rows?.length || 0 };
  },

  async addBomComponent(payload: {
    bom_version_id: string; material_id: string | null; sequence_no: number; component_type: string | null; component_code: string | null;
    component_name_ar: string; component_name_en: string | null; quantity: number; unit_of_measure: string;
    length_cm: number | null; width_cm: number | null; height_cm: number | null; face_scope: string | null;
    attachment_method: string | null; is_required: boolean; source_reference: string | null; source_description: string | null; notes: string | null;
  }) {
    const { data, error } = await getClient().from('product_bom_components').insert(payload).select('*').single();
    if (error) explainMigrationError(error);
    return data;
  },

  async updateBomComponent(id: string, payload: {
    material_id: string | null; sequence_no: number; component_type: string | null; component_code: string | null;
    component_name_ar: string; component_name_en: string | null; quantity: number; unit_of_measure: string;
    length_cm: number | null; width_cm: number | null; height_cm: number | null; face_scope: string | null;
    attachment_method: string | null; is_required: boolean; source_reference: string | null; source_description: string | null; notes: string | null;
  }) {
    const { data, error } = await getClient().from('product_bom_components').update(payload).eq('id', id).select('*').single();
    if (error) explainMigrationError(error);
    return data;
  },

  async deleteBomComponent(id: string) {
    const { error } = await getClient().from('product_bom_components').delete().eq('id', id);
    if (error) explainMigrationError(error);
  },

  async getRoutingVersions(modelId: string) {
    const { data, error } = await getClient().from('manufacturing_routing_versions').select('*').eq('model_id', modelId).order('created_at', { ascending: false });
    if (error) explainMigrationError(error);
    return data || [];
  },

  async cloneRoutingToDraft(sourceVersionId: string, versionCode: string) {
    const client = getClient();
    const { data: source, error: sourceError } = await client.from('manufacturing_routing_versions').select('*').eq('id', sourceVersionId).single();
    if (sourceError) explainMigrationError(sourceError);
    if (!['draft', 'approved'].includes(source.status)) throw new Error('Only draft or approved Routing versions can be copied.');
    const { data: rows, error: rowsError } = await client.from('manufacturing_routing_steps').select('step_sequence,department_code,operation_name_ar,operation_name_en,machine_or_line,machine_id,operation_code,setup_minutes,production_line_type,estimated_minutes,measured_minutes,repeat_group,is_optional,source_reference,notes').eq('routing_version_id', sourceVersionId).order('step_sequence');
    if (rowsError) explainMigrationError(rowsError);
    const { data: draft, error: draftError } = await client.from('manufacturing_routing_versions').insert({ model_id: source.model_id, version_code: versionCode.trim(), status: 'draft', manufacturing_system: source.manufacturing_system, forming_line: source.forming_line, source_total_minutes: source.source_total_minutes, source_output_quantity: source.source_output_quantity, source_time_scope: source.source_time_scope, source_reference: source.source_reference, notes: `Copied from ${source.version_code}. ${source.notes || ''}`.trim() }).select('*').single();
    if (draftError) explainMigrationError(draftError);
    try {
      if (rows?.length) {
        const { error } = await client.from('manufacturing_routing_steps').insert(rows.map((row: any) => ({ ...row, routing_version_id: draft.id })));
        if (error) throw error;
      }
    } catch (error) {
      await client.from('manufacturing_routing_versions').delete().eq('id', draft.id);
      explainMigrationError(error);
    }
    return { version: draft, copiedCount: rows?.length || 0 };
  },

  async getDesignVersions(modelId: string) {
    const { data, error } = await getClient().from('product_design_versions').select('*').eq('model_id', modelId).order('created_at', { ascending: false });
    if (error) explainMigrationError(error);
    return data || [];
  },

  async getProductionVersions(modelId: string) {
    const { data, error } = await getClient().from('production_versions')
      .select('id,model_id,version_code,bom_version_id,routing_version_id,design_version_id,production_line_type,status,is_default,effective_from,effective_to,approval_notes,retirement_notes,approved_at,created_at,product_bom_versions(version_code),manufacturing_routing_versions(version_code),product_design_versions(design_code)')
      .eq('model_id', modelId).order('created_at', { ascending: false });
    if (error) explainMigrationError(error);
    return data || [];
  },

  async transitionBomRouting(entityType: 'bom'|'routing', versionId: string, action: 'approve'|'retire', effectiveFrom: string|null, effectiveTo: string|null, notes: string|null) {
    const { data, error } = await getClient().rpc('sleepee_v23_transition_bom_routing', {
      p_entity_type: entityType, p_version_id: versionId, p_action: action,
      p_effective_from: effectiveFrom, p_effective_to: effectiveTo, p_notes: notes
    });
    if (error) explainMigrationError(error);
    return data as string;
  },

  async transitionDesignVersion(versionId: string, action: 'submit'|'approve'|'retire', effectiveFrom: string|null, effectiveTo: string|null, notes: string|null) {
    const { data, error } = await getClient().rpc('sleepee_v23_transition_design_version', {
      p_version_id: versionId, p_action: action, p_effective_from: effectiveFrom,
      p_effective_to: effectiveTo, p_notes: notes
    });
    if (error) explainMigrationError(error);
    return data as string;
  },

  async createProductionVersion(payload: { model_id:string; version_code:string; bom_version_id:string; routing_version_id:string; design_version_id:string|null; production_line_type:'manual'|'automatic' }) {
    const { data, error } = await getClient().rpc('sleepee_v23_create_production_version', {
      p_model_id:payload.model_id, p_version_code:payload.version_code, p_bom_version_id:payload.bom_version_id,
      p_routing_version_id:payload.routing_version_id, p_design_version_id:payload.design_version_id,
      p_production_line_type:payload.production_line_type
    });
    if (error) explainMigrationError(error);
    return data as string;
  },

  async updateProductionVersionDraft(id: string, payload: { version_code: string; bom_version_id: string; routing_version_id: string; design_version_id: string | null; production_line_type: 'manual'|'automatic' }) {
    const normalizedCode = payload.version_code.trim();
    if (!normalizedCode || !payload.bom_version_id || !payload.routing_version_id) {
      throw new Error('Production Version requires a code, approved BOM, and approved Routing.');
    }
    const { data, error } = await getClient().rpc('sleepee_v36_update_production_version_draft', {
      p_version_id: id, p_version_code: normalizedCode, p_bom_version_id: payload.bom_version_id,
      p_routing_version_id: payload.routing_version_id, p_design_version_id: payload.design_version_id,
      p_production_line_type: payload.production_line_type
    });
    if (error) explainMigrationError(error);
    return data as string;
  },

  async transitionProductionVersion(versionId:string, action:'submit'|'approve'|'retire'|'set_default', effectiveFrom:string|null, effectiveTo:string|null, isDefault:boolean, notes:string|null) {
    const { data, error } = await getClient().rpc('sleepee_v23_transition_production_version', {
      p_version_id:versionId, p_action:action, p_effective_from:effectiveFrom,
      p_effective_to:effectiveTo, p_is_default:isDefault, p_notes:notes
    });
    if (error) explainMigrationError(error);
    return data as string;
  },

  async getDesignLayers(versionId: string) {
    const { data, error } = await getClient().from('product_design_layers').select('*').eq('design_version_id', versionId).order('display_order', { ascending: true });
    if (error) explainMigrationError(error);
    return data || [];
  },

  async createDesignDraft(payload: { model_id: string; design_code: string; view_mode: '2d'|'3d'|'hybrid'; canvas_width_mm: number|null; canvas_length_mm: number|null; canvas_height_mm: number|null; source_reference: string|null; notes: string|null }) {
    const { data, error } = await getClient().from('product_design_versions').insert({ ...payload, status: 'draft' }).select('*').single();
    if (error) explainMigrationError(error);
    return data;
  },

  async addDesignLayer(payload: { design_version_id: string; layer_code: string|null; layer_name_ar: string; layer_name_en: string|null; layer_type: string; display_order: number; face_scope: string|null; thickness_mm: number|null; material_id: string|null; source_reference: string|null; notes: string|null; layer_payload?: Record<string, any> }) {
    const { data, error } = await getClient().from('product_design_layers').insert(payload).select('*').single();
    if (error) explainMigrationError(error);
    return data;
  },

  async updateDesignLayer(id: string, payload: { layer_code: string|null; layer_name_ar: string; layer_name_en: string|null; layer_type: string; display_order: number; face_scope: string|null; thickness_mm: number|null; material_id: string|null; source_reference: string|null; notes: string|null; layer_payload?: Record<string, any> }) {
    const { data, error } = await getClient().from('product_design_layers').update(payload).eq('id', id).select('*').single();
    if (error) explainMigrationError(error);
    return data;
  },

  async deleteDesignLayer(id: string) {
    const { error } = await getClient().from('product_design_layers').delete().eq('id', id);
    if (error) explainMigrationError(error);
  },

  async uploadDesignAsset(designVersionId: string, file: File, assetType: 'fabric'|'quilting'|'logo'|'layer_photo'|'reference_drawing'|'render_2d'|'render_3d'|'other') {
    const client = getClient();
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const storagePath = `${designVersionId}/${crypto.randomUUID()}-${safeName}`;
    const { error: uploadError } = await client.storage.from('product-designs').upload(storagePath, file, { contentType: file.type || 'application/octet-stream', upsert: false });
    if (uploadError) explainMigrationError(uploadError);
    const { data, error } = await client.from('product_design_assets').insert({ design_version_id: designVersionId, asset_type: assetType, storage_bucket: 'product-designs', storage_path: storagePath, file_name: file.name, mime_type: file.type || null, file_size_bytes: file.size }).select('*').single();
    if (error) explainMigrationError(error);
    return data;
  },

  async getRoutingSteps(versionId: string) {
    const { data, error } = await getClient().from('manufacturing_routing_steps').select('*').eq('routing_version_id', versionId).order('step_sequence', { ascending: true });
    if (error) explainMigrationError(error);
    return data || [];
  },

  async createRoutingDraft(payload: {
    model_id: string; version_code: string; manufacturing_system: string | null; forming_line: string | null;
    source_total_minutes: number | null; source_output_quantity: number | null; source_time_scope: string | null;
    source_reference: string | null; notes: string | null;
  }) {
    const { data, error } = await getClient().from('manufacturing_routing_versions').insert({ ...payload, version_code: payload.version_code.trim(), status: 'draft' }).select('*').single();
    if (error) explainMigrationError(error);
    return data;
  },

  async addRoutingStep(payload: {
    routing_version_id: string; step_sequence: number; department_code: string; operation_name_ar: string;
    operation_name_en: string | null; machine_or_line: string | null; machine_id: string | null; operation_code: string | null; setup_minutes: number | null; production_line_type: string | null; estimated_minutes: number | null;
    measured_minutes: number | null; repeat_group: string | null; is_optional: boolean; source_reference: string | null; notes: string | null;
  }) {
    const { data, error } = await getClient().from('manufacturing_routing_steps').insert(payload).select('*').single();
    if (error) explainMigrationError(error);
    return data;
  },

  async updateRoutingStep(id: string, payload: {
    step_sequence: number; department_code: string; operation_name_ar: string;
    operation_name_en: string | null; machine_or_line: string | null; machine_id: string | null; operation_code: string | null; setup_minutes: number | null; production_line_type: string | null; estimated_minutes: number | null;
    measured_minutes: number | null; repeat_group: string | null; is_optional: boolean; source_reference: string | null; notes: string | null;
  }) {
    const { data, error } = await getClient().from('manufacturing_routing_steps').update(payload).eq('id', id).select('*').single();
    if (error) explainMigrationError(error);
    return data;
  },

  async deleteRoutingStep(id: string) {
    const { error } = await getClient().from('manufacturing_routing_steps').delete().eq('id', id);
    if (error) explainMigrationError(error);
  },

  async getSourceQualitySummary() {
    const { data, error } = await getClient().rpc('sleepee_v21_get_source_quality_summary');
    if (error) explainMigrationError(error);
    return data || null;
  },

  async getBomMappingCandidates(payload: { search?: string; limit?: number; offset?: number }) {
    const { data, error } = await getClient().rpc('sleepee_v110_get_bom_mapping_candidates', {
      p_search: payload.search?.trim() || null,
      p_limit: payload.limit ?? 25,
      p_offset: payload.offset ?? 0
    });
    if (error) explainMigrationError(error);
    return Array.isArray(data) ? data : [];
  },

  async getSourceQualityRows(payload: {
    dataset: 'raw_materials' | 'bom_components' | 'operating_times' | 'model_review' | 'construction_sections';
    filter: string;
    search?: string;
    limit?: number;
    offset?: number;
  }) {
    const { data, error } = await getClient().rpc('sleepee_v21_get_source_quality_rows', {
      p_dataset: payload.dataset,
      p_filter: payload.filter,
      p_search: payload.search?.trim() || null,
      p_limit: payload.limit ?? 25,
      p_offset: payload.offset ?? 0
    });
    if (error) explainMigrationError(error);
    return Array.isArray(data) ? data : [];
  }
};
