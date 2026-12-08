import { validateProductionPlanOrderReadiness } from '../utils/productionPlanOrderValidation.js';
import { validateGoodsReceiptInput, validatePurchaseOrderInput, validateReceiptInspection } from '../utils/procurementValidation.js';
import { validateInventoryCount, validateInventoryReservation, validateInventoryTransfer, validateReservedIssue, validateReservationRelease } from '../utils/inventoryValidation.js';
import { supabase } from '../lib/supabase.ts';
import { fetchAllSupabasePages } from '../utils/supabasePagination.js';

const getClient = () => { if (!supabase) throw new Error('Supabase client is not initialized.'); return supabase; };
const ensure = (error: any) => { if (error) throw new Error(error.message || 'Supply-chain request failed'); };
const paged = async (queryFactory: () => any) => ({ data: await fetchAllSupabasePages(queryFactory), error: null });
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const isUuid = (value: unknown): value is string => typeof value === 'string' && UUID_PATTERN.test(value);
const isDbQuantity = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 99999999999.99999 && Math.abs(value * 100000 - Math.round(value * 100000)) < 1e-6;
const requireTicketId = (value: unknown) => { if (!isUuid(value)) throw new Error('MATERIAL_PICK_TICKET_ID_INVALID'); return value; };

export const supplyChainApi = {
  async getOverview() {
    const client = getClient();
    const [plans, inventory, runs, orders, machines, materials, warehouses, locations, lots, reservations, planLines, productionOrders, routingSteps, scheduleSlots, inventoryTransactions] = await Promise.all([
      client.from('production_plans').select('id,plan_number,plan_name,status,horizon_start,horizon_end,created_at').order('created_at', { ascending: false }).limit(30),
      paged(() => client.from('vw_inventory_position').select('*').order('material_code').order('warehouse_id').order('material_id')), 
      client.from('material_plan_runs').select('id,run_number,plan_id,status,as_of_date,calculated_at,warnings,created_at').order('created_at', { ascending: false }).limit(20),
      client.from('purchase_orders').select('id,purchase_order_number,status,expected_delivery_date,supplier_id,created_at').order('created_at', { ascending: false }).limit(30),
      paged(() => client.from('factory_machines').select('id,machine_code,name_ar,department_code,status').order('department_code').order('id')), 
      paged(() => client.from('raw_materials').select('id,material_code,name_ar,base_uom,minimum_order_qty,purchase_pack_qty,lead_time_days').eq('is_active',true).order('material_code').order('id')),
      paged(() => client.from('warehouses').select('id,warehouse_code,name_ar').eq('is_active',true).order('warehouse_code').order('id')), 
      paged(() => client.from('warehouse_locations').select('id,warehouse_id,location_code,name_ar,location_type').eq('is_active',true).order('location_code').order('id')), 
      paged(() => client.from('inventory_lots').select('id,material_id,lot_number,quality_status').order('created_at',{ascending:false}).order('id')),
      paged(() => client.from('inventory_reservations').select('id,material_id,warehouse_id,plan_line_id,production_order_id,production_order_line_id,quantity_reserved,quantity_issued,quantity_released,status,notes,raw_materials(material_code,name_ar,base_uom),warehouses(warehouse_code,name_ar)').in('status',['reserved','partially_issued','issued']).order('reserved_at',{ascending:false}).order('id')),
      paged(() => client.from('production_plan_lines').select('id,plan_id,line_no,model_id,production_version_id,planned_quantity,status,planned_start,planned_finish,models(name_ar,name_en),production_versions(status,version_code,routing_version_id),production_plans(plan_number)').order('line_no').order('id')),
      paged(() => client.from('production_orders').select('id,order_number,status,production_order_lines(id,quantity,model_id,production_version_id,models(name_ar,name_en),production_versions(version_code,routing_version_id,bom_version_id))').in('status',['approved','in_production','partially_completed']).is('deleted_at',null).order('created_at',{ascending:false}).order('id')),
      paged(() => client.from('manufacturing_routing_steps').select('id,routing_version_id,step_sequence,department_code,operation_name_ar,operation_name_en,is_optional').eq('is_optional',false).order('step_sequence').order('id')),
      paged(() => client.from('production_schedule_slots').select('id,plan_line_id,machine_id,slot_sequence,scheduled_start,scheduled_end,scheduled_quantity,capacity_unit,status,production_order_id,actual_start,actual_end,actual_quantity,factory_machines(machine_code,name_ar,department_code),production_plan_lines(line_no,planned_quantity,status,production_plans(plan_number,plan_name))').in('status',['scheduled','released','in_progress','blocked']).order('scheduled_start').order('id')),
      paged(() => client.from('inventory_transactions').select('id,material_id,warehouse_id,location_id,lot_id,transaction_type,quantity_delta,base_uom,occurred_at').order('occurred_at',{ascending:false}).order('id',{ascending:false}))
    ]);
    [plans, inventory, runs, orders, machines, materials, warehouses, locations, lots, reservations, planLines, productionOrders, routingSteps, scheduleSlots, inventoryTransactions].forEach((r) => ensure(r.error));
    const bomIds = [...new Set((productionOrders.data || []).flatMap((o:any) => (o.production_order_lines || []).map((l:any) => Array.isArray(l.production_versions) ? l.production_versions[0]?.bom_version_id : l.production_versions?.bom_version_id).filter(Boolean)))];
    const bomComponents = bomIds.length ? await fetchAllSupabasePages(() => client.from('product_bom_components').select('id,bom_version_id,material_id,component_code,component_name_ar,quantity,scrap_percent,is_required,unit_of_measure,raw_materials(material_code,name_ar,base_uom,is_active)').in('bom_version_id', bomIds).order('bom_version_id').order('id')) : [];
    return { bomComponents, plans: plans.data || [], inventory: inventory.data || [], runs: runs.data || [], purchaseOrders: orders.data || [], machines: machines.data || [], materials: materials.data || [], warehouses: warehouses.data || [], locations: locations.data || [], lots: lots.data || [], reservations: reservations.data || [], planLines: planLines.data || [], productionOrders: productionOrders.data || [], routingSteps: routingSteps.data || [], scheduleSlots: scheduleSlots.data || [], inventoryTransactions: inventoryTransactions.data || [] };
  },
  async getProductionMaterialReconciliation(productionOrderId:string) { if(!productionOrderId) throw new Error('PRODUCTION_ORDER_ID_REQUIRED'); const {data,error}=await getClient().rpc('sleepee_v29_get_production_material_reconciliation',{p_production_order_id:productionOrderId}); ensure(error); return data||[]; },
  async getMaterialPickTickets(offset = 0, pageSize = 200) {
    if (!Number.isInteger(offset) || offset < 0 || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 200) {
      throw new Error('MATERIAL_PICK_TICKET_PAGE_INVALID');
    }
    const client = getClient();
    const { data, error } = await client.from('material_pick_tickets')
      .select('id,ticket_number,reservation_id,production_order_id,production_order_line_id,warehouse_id,material_id,routing_step_id,department_code,quantity_requested,quantity_picked,quantity_dispatched,quantity_received,quantity_short_reported,status,reason,created_at')
      .order('created_at', { ascending: false }).order('id', { ascending: false }).range(offset, offset + pageSize);
    ensure(error);
    const rows = Array.isArray(data) ? data : [];
    return { rows: rows.slice(0, pageSize), hasMore: rows.length > pageSize };
  },
  async createMaterialPickTicket(payload: { reservation_id: string; quantity: number; location_id?: string | null; lot_id?: string | null; routing_step_id: string; reason: string }) {
    const reason = typeof payload?.reason === 'string' ? payload.reason.trim() : '';
    if (!isUuid(payload?.reservation_id) || !isUuid(payload?.routing_step_id) ||
      (payload.location_id != null && !isUuid(payload.location_id)) || (payload.lot_id != null && !isUuid(payload.lot_id)) ||
      !isDbQuantity(payload?.quantity) || reason.length < 3 || reason.length > 500) {
      throw new Error('PICK_TICKET_INPUT_INVALID');
    }
    const { data, error } = await getClient().rpc('sleepee_v202_create_material_pick_ticket', {
      p_reservation_id: payload.reservation_id, p_quantity: payload.quantity,
      p_location_id: payload.location_id || null, p_lot_id: payload.lot_id || null,
      p_routing_step_id: payload.routing_step_id, p_reason: reason,
    });
    ensure(error);
    if (!data) throw new Error('PICK_TICKET_CREATE_FAILED');
    return data as string;
  },
  async confirmMaterialPick(ticketId: string, quantity: number, notes: string) {
    const cleanNotes = typeof notes === 'string' ? notes.trim() : '';
    requireTicketId(ticketId);
    if (!isDbQuantity(quantity) || cleanNotes.length < 3 || cleanNotes.length > 500) throw new Error('PICK_CONFIRM_INPUT_INVALID');
    const { data, error } = await getClient().rpc('sleepee_v202_confirm_material_pick', { p_ticket_id: ticketId, p_quantity: quantity, p_notes: cleanNotes });
    ensure(error);
    if (!data) throw new Error('PICK_CONFIRM_FAILED');
    return data as string;
  },
  async dispatchMaterialToDepartment(ticketId: string, notes: string) {
    const cleanNotes = typeof notes === 'string' ? notes.trim() : '';
    requireTicketId(ticketId);
    if (cleanNotes.length > 500) throw new Error('MATERIAL_DISPATCH_INPUT_INVALID');
    const { data, error } = await getClient().rpc('sleepee_v202_dispatch_material_to_department', { p_ticket_id: ticketId, p_notes: cleanNotes || 'Warehouse dispatch' });
    ensure(error);
    if (!data) throw new Error('MATERIAL_DISPATCH_FAILED');
    return data as string;
  },
  async receiveMaterialAtDepartment(ticketId: string, quantity: number, notes: string) {
    const cleanNotes = typeof notes === 'string' ? notes.trim() : '';
    requireTicketId(ticketId);
    if (!isDbQuantity(quantity) || cleanNotes.length < 3 || cleanNotes.length > 500) throw new Error('DEPARTMENT_RECEIPT_INPUT_INVALID');
    const { data, error } = await getClient().rpc('sleepee_v202_receive_material_at_department', { p_ticket_id: ticketId, p_quantity: quantity, p_notes: cleanNotes });
    ensure(error);
    if (!data) throw new Error('DEPARTMENT_RECEIPT_FAILED');
    return data as string;
  },
  async reportDepartmentMaterialShortage(ticketId: string, quantity: number, notes: string) {
    const cleanNotes = typeof notes === 'string' ? notes.trim() : '';
    requireTicketId(ticketId);
    if (!isDbQuantity(quantity) || cleanNotes.length < 3 || cleanNotes.length > 500) throw new Error('DEPARTMENT_SHORTAGE_INPUT_INVALID');
    const { data, error } = await getClient().rpc('sleepee_v205_report_department_material_shortage', {
      p_ticket_id: ticketId, p_quantity: quantity, p_notes: cleanNotes,
    });
    ensure(error);
    if (!data) throw new Error('DEPARTMENT_SHORTAGE_REPORT_FAILED');
    return data as string;
  },
  async cancelDraftMaterialPickTicket(ticketId: string, reason: string) {
    const cleanReason = typeof reason === 'string' ? reason.trim() : '';
    requireTicketId(ticketId);
    if (cleanReason.length < 3 || cleanReason.length > 500) throw new Error('PICK_TICKET_CANCEL_INPUT_INVALID');
    const { data, error } = await getClient().rpc('sleepee_v204_cancel_draft_material_pick_ticket', { p_ticket_id: ticketId, p_reason: cleanReason });
    ensure(error);
    if (!data) throw new Error('PICK_TICKET_CANCEL_FAILED');
    return data as string;
  },
  async getRequirements(runId: string) {
    if (!runId) throw new Error('MRP_RUN_ID_REQUIRED');
    return fetchAllSupabasePages(() => getClient().from('material_plan_requirements').select('*').eq('run_id', runId).order('net_requirement', { ascending: false }).order('id'));
  },
  async getMrpSupplyTrace(requirementIds: string[]) {
    if (!requirementIds.length) return { requisitionLines: [], purchaseOrderLines: [], receiptLines: [] };
    const client = getClient();
    const requisitionLines = await fetchAllSupabasePages(() => client.from('purchase_requisition_lines').select('id,mrp_requirement_id,requested_quantity,base_uom,requisition_id,purchase_requisitions(status)').in('mrp_requirement_id', requirementIds).order('id'));
    const prIds = requisitionLines.map((x:any) => x.id);
    if (!prIds.length) return { requisitionLines, purchaseOrderLines: [], receiptLines: [] };
    const purchaseOrderLines = await fetchAllSupabasePages(() => client.from('purchase_order_lines').select('id,requisition_line_id,ordered_quantity,received_quantity,rejected_quantity,expected_delivery_date,purchase_orders(status,expected_delivery_date)').in('requisition_line_id', prIds).order('id'));
    const poIds = purchaseOrderLines.map((x:any) => x.id);
    if (!poIds.length) return { requisitionLines, purchaseOrderLines, receiptLines: [] };
    const receiptLines = await fetchAllSupabasePages(() => client.from('goods_receipt_lines').select('id,purchase_order_line_id,received_quantity,accepted_quantity,rejected_quantity,goods_receipts(status,receipt_number,received_at)').in('purchase_order_line_id', poIds).order('id'));
    return { requisitionLines, purchaseOrderLines, receiptLines };
  },
  async getRawMaterialMaster() {
    return fetchAllSupabasePages(() => getClient().from('raw_materials').select('id,material_code,old_material_code,name_ar,name_en,material_group,base_uom,description,source_reference,safety_stock,reorder_point,minimum_order_qty,purchase_pack_qty,lead_time_days,is_active,notes,created_at,updated_at').order('material_code').order('id'));
  },
  async saveRawMaterial(payload: {
    id?: string | null; material_code: string; old_material_code?: string | null; name_ar: string; name_en?: string | null;
    material_group?: string | null; base_uom: string; description?: string | null; source_reference?: string | null;
    safety_stock?: number; reorder_point?: number; minimum_order_qty?: number | null; purchase_pack_qty?: number | null;
    lead_time_days?: number | null; is_active?: boolean; notes?: string | null;
  }) {
    const { data, error } = await getClient().rpc('sleepee_v22_save_raw_material', {
      p_material_id: payload.id || null,
      p_material_code: payload.material_code,
      p_old_material_code: payload.old_material_code || null,
      p_name_ar: payload.name_ar,
      p_name_en: payload.name_en || null,
      p_material_group: payload.material_group || null,
      p_base_uom: payload.base_uom,
      p_description: payload.description || null,
      p_source_reference: payload.source_reference || null,
      p_safety_stock: payload.safety_stock ?? 0,
      p_reorder_point: payload.reorder_point ?? 0,
      p_minimum_order_qty: payload.minimum_order_qty ?? null,
      p_purchase_pack_qty: payload.purchase_pack_qty ?? null,
      p_lead_time_days: payload.lead_time_days ?? null,
      p_is_active: payload.is_active ?? true,
      p_notes: payload.notes || null
    });
    ensure(error); return data as string;
  },
  async runMrp(planId: string) {
    const runNumber = `MRP-${new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14)}`;
    const { data, error } = await getClient().rpc('sleepee_v18_run_mrp', { p_plan_id: planId, p_run_number: runNumber, p_as_of_date: new Date().toISOString().slice(0, 10) });
    ensure(error); return data as string;
  },
  async reserveInventory(payload: { material_id:string; warehouse_id:string; quantity:number; plan_line_id?:string|null; production_order_id?:string|null; reason:string }) { validateInventoryReservation(payload); const {data,error}=await getClient().rpc('sleepee_v20_reserve_inventory',{p_material_id:payload.material_id,p_warehouse_id:payload.warehouse_id,p_quantity:payload.quantity,p_plan_line_id:payload.plan_line_id||null,p_production_order_id:payload.production_order_id||null,p_reason:payload.reason}); ensure(error); return data as string; },
  async reserveOrderLineBom(payload:{production_order_line_id:string;warehouse_id:string;reason:string}) { if(!payload.production_order_line_id||!payload.warehouse_id||payload.reason.trim().length<3||payload.reason.trim().length>500) throw new Error('BOM_RESERVATION_INPUT_INVALID'); const {data,error}=await getClient().rpc('sleepee_v26_reserve_order_line_bom',{p_production_order_line_id:payload.production_order_line_id,p_warehouse_id:payload.warehouse_id,p_reason:payload.reason.trim()}); ensure(error); return data as {status:string;new_reservation_count:number;reservations:any[]}; },
  async issueReservedMaterial(payload: { reservation_id:string; quantity:number; reason:string; location_id?:string|null; lot_id?:string|null }) { validateReservedIssue(payload); const {data,error}=await getClient().rpc('sleepee_v20_issue_reserved_material',{p_reservation_id:payload.reservation_id,p_quantity:payload.quantity,p_reason:payload.reason,p_location_id:payload.location_id||null,p_lot_id:payload.lot_id||null}); ensure(error); return data as string; },
  async issueReservedMaterialAtRoutingStep(payload:{reservation_id:string;quantity:number;reason:string;routing_step_id:string;location_id?:string|null;lot_id?:string|null}) { validateReservedIssue(payload); if(!payload.routing_step_id) throw new Error('ROUTING_STEP_REQUIRED'); const {data,error}=await getClient().rpc('sleepee_v27_issue_reserved_material_at_step',{p_reservation_id:payload.reservation_id,p_quantity:payload.quantity,p_reason:payload.reason,p_routing_step_id:payload.routing_step_id,p_location_id:payload.location_id||null,p_lot_id:payload.lot_id||null}); ensure(error); return data as string; },
  async recordProductionMaterialWaste(payload:{reservation_id:string;quantity:number;reason:string;routing_step_id:string;location_id?:string|null;lot_id?:string|null}) { validateReservedIssue(payload); if(!payload.routing_step_id) throw new Error('ROUTING_STEP_REQUIRED'); const {data,error}=await getClient().rpc('sleepee_v28_record_production_material_waste',{p_reservation_id:payload.reservation_id,p_quantity:payload.quantity,p_reason:payload.reason,p_routing_step_id:payload.routing_step_id,p_location_id:payload.location_id||null,p_lot_id:payload.lot_id||null}); ensure(error); return data as string; },
  async returnUnusedProductionMaterial(payload:{reservation_id:string;quantity:number;reason:string;routing_step_id:string;location_id?:string|null;lot_id?:string|null}) { validateReservedIssue(payload); if(!payload.routing_step_id) throw new Error('ROUTING_STEP_REQUIRED'); const {data,error}=await getClient().rpc('sleepee_v28_return_unused_production_material',{p_reservation_id:payload.reservation_id,p_quantity:payload.quantity,p_reason:payload.reason,p_routing_step_id:payload.routing_step_id,p_location_id:payload.location_id||null,p_lot_id:payload.lot_id||null}); ensure(error); return data as string; },
  async transferInventory(payload: { material_id:string; source_warehouse_id:string; destination_warehouse_id:string; quantity:number; source_location_id:string; destination_location_id:string; lot_id?:string|null; reference?:string; reason:string }) { validateInventoryTransfer(payload); const {data,error}=await getClient().rpc('sleepee_v20_transfer_inventory',{p_material_id:payload.material_id,p_source_warehouse_id:payload.source_warehouse_id,p_destination_warehouse_id:payload.destination_warehouse_id,p_quantity:payload.quantity,p_source_location_id:payload.source_location_id,p_destination_location_id:payload.destination_location_id,p_lot_id:payload.lot_id||null,p_reference:payload.reference||null,p_reason:payload.reason}); ensure(error); return data as string; },
  async recordInventoryCount(payload: { material_id:string; warehouse_id:string; counted_quantity:number; reason:string }) { validateInventoryCount(payload); const {data,error}=await getClient().rpc('sleepee_v20_record_inventory_count',{p_material_id:payload.material_id,p_warehouse_id:payload.warehouse_id,p_counted_quantity:payload.counted_quantity,p_reason:payload.reason}); ensure(error); return data as string; },
  async recordInventoryBucketCount(payload: { material_id:string; warehouse_id:string; location_id?:string|null; lot_id?:string|null; counted_quantity:number; reason:string }) { validateInventoryCount(payload, { bucket: true }); const {data,error}=await getClient().rpc('sleepee_v24_record_inventory_bucket_count',{p_material_id:payload.material_id,p_warehouse_id:payload.warehouse_id,p_location_id:payload.location_id||null,p_lot_id:payload.lot_id||null,p_counted_quantity:payload.counted_quantity,p_reason:payload.reason}); ensure(error); return data as string; },
  async releaseInventoryReservation(id:string,quantity:number,reason:string) { validateReservationRelease(id,quantity,reason); const {data,error}=await getClient().rpc('sleepee_v18_release_inventory_reservation',{p_reservation_id:id,p_quantity:quantity,p_reason:reason}); ensure(error); return data; }
};

export const procurementApi = {
  async createPlan(payload:any) { const {data,error}=await getClient().from('production_plans').insert(payload).select('id').single(); ensure(error); if (!data?.id) throw new Error('DATABASE_INSERT_RETURNED_NO_ID'); return data.id as string; },
  async addPlanLine(payload:any) { const {data,error}=await getClient().from('production_plan_lines').insert(payload).select('id').single(); ensure(error); if (!data?.id) throw new Error('DATABASE_INSERT_RETURNED_NO_ID'); return data.id as string; },
  async updatePlanLine(id:string,payload:any) { const {error}=await getClient().from('production_plan_lines').update(payload).eq('id',id); ensure(error); },
  async transitionPlanLineStatus(id:string,status:'on_hold'|'cancelled'|'approved',reason:string) { const {error}=await getClient().rpc('sleepee_v25_transition_plan_line_status',{p_plan_line_id:id,p_status:status,p_reason:reason}); ensure(error); },
  async releasePlan(planId:string) { const {error}=await getClient().rpc('sleepee_v18_release_production_plan',{p_plan_id:planId}); ensure(error); },
  async getPlanLines(planId:string) { const {data,error}=await getClient().from('production_plan_lines').select('id,line_no,model_id,production_version_id,planned_quantity,priority,planned_start,planned_finish,status,width_cm,length_cm,height_cm,models(name_ar,name_en),production_versions(version_code),production_order_lines(id,production_order_id,production_orders(order_number,status))').eq('plan_id',planId).order('line_no'); ensure(error); return data||[]; },
  async createProductionOrderFromPlan(planId:string) {
    if (!planId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(planId)) throw new Error('PLAN_ORDER_VALIDATION_ERROR: A valid production plan ID is required.');
    const client = getClient();
    const [planResult, linesResult] = await Promise.all([
      client.from('production_plans').select('id,status,plan_number').eq('id',planId).maybeSingle(),
      client.from('production_plan_lines').select('id,line_no,status,production_version_id,product_type_id,category_id,brand_id,model_id,width_cm,length_cm,height_cm,planned_quantity,production_versions(status,version_code)').eq('plan_id',planId).order('line_no')
    ]);
    ensure(planResult.error); ensure(linesResult.error);
    const readiness = validateProductionPlanOrderReadiness(planResult.data, linesResult.data || []);
    if (!readiness.ready) throw new Error(`PLAN_ORDER_BLOCKED: ${readiness.blockers.join(', ')}`);
    // The RPC repeats these checks under row locks; this preflight only provides immediate feedback.
    const {data,error} = await client.rpc('sleepee_v18_create_order_from_plan',{p_plan_id:planId});
    ensure(error);
    if (!data) throw new Error('PLAN_ORDER_CREATE_FAILED: Database did not return a production order ID.');
    return data as string;
  },
  async getWorkbench() {
    const client = getClient();
    const queries = await Promise.all([
      client.from('purchase_requisitions').select('id,requisition_number,status,required_by,source_mrp_run_id,created_at,purchase_requisition_lines(id,material_id,requested_quantity,base_uom,raw_materials(material_code,name_ar))').order('created_at',{ascending:false}).limit(50),
      client.from('purchase_orders').select('id,purchase_order_number,status,supplier_id,expected_delivery_date,created_at,suppliers(supplier_name),purchase_order_lines(id,material_id,ordered_quantity,received_quantity,rejected_quantity,order_uom,raw_materials(material_code,name_ar))').order('created_at',{ascending:false}).limit(50),
      client.from('goods_receipts').select('id,receipt_number,status,purchase_order_id,warehouse_id,received_at,goods_receipt_lines(id,purchase_order_line_id,material_id,received_quantity,accepted_quantity,rejected_quantity,base_uom,raw_materials(material_code,name_ar))').order('received_at',{ascending:false}).limit(50),
      client.from('suppliers').select('id,supplier_code,supplier_name,quality_status,is_active,default_currency').eq('is_active',true).eq('quality_status','approved').order('supplier_name'),
      client.from('warehouses').select('id,warehouse_code,name_ar').eq('is_active',true).order('warehouse_code'),
      client.from('raw_materials').select('id,material_code,name_ar,base_uom,minimum_order_qty,purchase_pack_qty,lead_time_days').eq('is_active',true).order('material_code').limit(1000),
      client.from('planning_scenarios').select('id,scenario_code,scenario_name,status,horizon_start,horizon_end,result_snapshot,created_at').order('created_at',{ascending:false}).limit(50),
      client.from('purchase_supplier_quotes').select('id,requisition_id,supplier_id,quote_reference,currency_code,valid_until,lead_time_days,status,submitted_at,suppliers(supplier_name),purchase_supplier_quote_lines(id,requisition_line_id,quoted_quantity,unit_price,currency_code,notes)').order('submitted_at',{ascending:false}).limit(100),
      client.from('models').select('id,name_ar,name_en,brand_id,category_id').order('name_ar').limit(1000),
      client.from('product_types').select('id,name_ar,name_en').order('name_ar'),
      client.from('production_versions').select('id,model_id,version_code,status').eq('status','approved').order('version_code'),
      client.from('mattress_sizes').select('id,width_cm,length_cm').order('width_cm'),
      client.from('production_plans').select('id,plan_number,plan_name,status,horizon_start,horizon_end,created_at').order('created_at',{ascending:false}).limit(100)
    ]);
    queries.forEach((q:any)=>ensure(q.error));
    return { requisitions:queries[0].data||[], purchaseOrders:queries[1].data||[], receipts:queries[2].data||[], suppliers:queries[3].data||[], warehouses:queries[4].data||[], materials:queries[5].data||[], scenarios:queries[6].data||[], quotes:queries[7].data||[], models:queries[8].data||[], productTypes:queries[9].data||[], productionVersions:queries[10].data||[], mattressSizes:queries[11].data||[], plans:queries[12].data||[] };
  },
  async submitSupplierQuote(requisitionId:string,supplierId:string,reference:string,currency:string,validUntil:string,leadTimeDays:number,lines:any[]) { const {data,error}=await getClient().rpc('sleepee_v18_submit_supplier_quote',{p_requisition_id:requisitionId,p_supplier_id:supplierId,p_quote_reference:reference,p_currency:currency,p_valid_until:validUntil||null,p_lead_time_days:leadTimeDays||null,p_lines:lines}); ensure(error); return data as string; },
  async createRequisition(runId:string, number:string, requiredBy:string, reason:string) {
    const {data,error}=await getClient().rpc('sleepee_v18_create_requisition',{p_run_id:runId,p_requisition_number:number,p_required_by:requiredBy||null,p_reason:reason||null}); ensure(error); return data as string;
  },
  async submitRequisition(id:string) { const {error}=await getClient().rpc('sleepee_v18_submit_requisition',{p_requisition_id:id}); ensure(error); },
  async approveRequisition(id:string) { const {error}=await getClient().rpc('sleepee_v18_approve_requisition',{p_requisition_id:id}); ensure(error); },
  async createPurchaseOrder(requisitionId:string,supplierId:string,quoteId:string,number:string,delivery:string,currency:string) {
    validatePurchaseOrderInput({ requisitionId, supplierId, quoteId, number, currency });
    const {data,error}=await getClient().rpc('sleepee_v18_create_purchase_order',{p_requisition_id:requisitionId,p_supplier_id:supplierId,p_quote_id:quoteId,p_po_number:number,p_expected_delivery:delivery||null,p_currency:currency||null}); ensure(error); return data as string;
  },
  async approvePurchaseOrder(id:string) { const {error}=await getClient().rpc('sleepee_v18_approve_purchase_order',{p_po_id:id}); ensure(error); },
  async createReceipt(poId:string,warehouseId:string,number:string,lines:any[]) {
    validateGoodsReceiptInput({ poId, warehouseId, number, lines });
    const {data,error}=await getClient().rpc('sleepee_v18_create_goods_receipt',{p_po_id:poId,p_warehouse_id:warehouseId,p_receipt_number:number,p_lines:lines}); ensure(error); return data as string;
  },
  async inspectReceipt(id:string,inspections:any[]) { validateReceiptInspection(id, inspections); const {error}=await getClient().rpc('sleepee_v18_inspect_goods_receipt',{p_receipt_id:id,p_inspections:inspections}); ensure(error); },
  async postReceipt(id:string) { const {data,error}=await getClient().rpc('sleepee_v18_post_goods_receipt',{p_receipt_id:id}); ensure(error); return data; },
  async createScenario(payload:any) { const {data,error}=await getClient().from('planning_scenarios').insert(payload).select('id').single(); ensure(error); if (!data?.id) throw new Error('DATABASE_INSERT_RETURNED_NO_ID'); return data.id as string; },
  async addScenarioLine(scenarioId:string, payload:any) { const {data,error}=await getClient().rpc('sleepee_v19_add_scenario_line',{p_scenario_id:scenarioId,p_line:payload}); ensure(error); return data as string; },
  async getScenarioLines(scenarioId:string) { const {data,error}=await getClient().from('planning_scenario_lines').select('id,line_no,model_id,production_version_id,product_type_id,mattress_size_id,planned_quantity,priority,due_date,target_unit_price,currency_code,notes,assumptions,models(name_ar,name_en),production_versions(version_code),mattress_sizes(width_cm,length_cm),product_types(name_ar,name_en)').eq('scenario_id',scenarioId).order('line_no'); ensure(error); return data||[]; },
  async saveScenarioLineCostModel(lineId:string, costModel:any) { const {data,error}=await getClient().rpc('sleepee_v110_save_scenario_line_cost_model',{p_scenario_line_id:lineId,p_cost_model:costModel}); ensure(error); return data; },
  async analyzeScenarioMachineOptions(scenarioId:string) { const {data,error}=await getClient().rpc('sleepee_v19_analyze_scenario_machine_options',{p_scenario_id:scenarioId}); ensure(error); return data; },
  async runScenario(id:string) { const {data,error}=await getClient().rpc('sleepee_v18_run_capacity_simulation',{p_scenario_id:id}); ensure(error); return data; },
  async promoteScenario(id:string,planNumber:string,planName:string) { const {data,error}=await getClient().rpc('sleepee_v18_promote_scenario_to_plan',{p_scenario_id:id,p_plan_number:planNumber,p_plan_name:planName}); ensure(error); return data as string; }
};
