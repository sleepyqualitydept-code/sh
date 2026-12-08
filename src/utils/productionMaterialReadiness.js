const n = (v) => Number.isFinite(Number(v)) ? Number(v) : 0;
const active = new Set(['reserved', 'partially_issued']);

/** Read-only per-order-line BOM coverage. Inventory availability is already net of all active reservations. */
export function reviewProductionMaterialReadiness({ productionOrders = [], bomComponents = [], inventory = [], reservations = [] } = {}) {
  const rows = [];
  for (const order of productionOrders || []) {
    for (const line of order.production_order_lines || []) {
      const version = Array.isArray(line.production_versions) ? line.production_versions[0] : line.production_versions;
      const bomId = version?.bom_version_id;
      const components = bomId ? bomComponents.filter((c) => c.bom_version_id === bomId && c.is_required !== false) : [];
      const materialRows = [];
      let blocked = !bomId || components.length === 0;
      const grouped = new Map();
      for (const c of components) {
        const key = c.material_id || `unmapped:${c.id || c.component_code || c.component_name_ar || grouped.size}`;
        const current = grouped.get(key) || { materialId: c.material_id || null, components: [], required: 0 };
        current.components.push(c);
        current.required += Math.max(0, n(c.quantity) * n(line.quantity) * (1 + n(c.scrap_percent) / 100));
        grouped.set(key, current);
      }
      for (const group of grouped.values()) {
        const c = group.components[0];
        const materialId = group.materialId;
        const required = group.required;
        const matchingInventory = inventory.filter((x) => x.material_id === materialId);
        const free = matchingInventory.reduce((s, x) => s + Math.max(0, n(x.available_quantity)), 0);
        const lineReservations = reservations.filter((r) => r.material_id === materialId && r.production_order_line_id === line.id && active.has(String(r.status || '').toLowerCase()));
        const reserved = lineReservations.reduce((s, r) => s + Math.max(0, n(r.quantity_reserved) - n(r.quantity_issued) - n(r.quantity_released)), 0);
        const missingMapping = !materialId || group.components.some((part) => part.raw_materials?.is_active === false);
        const uncovered = Math.max(0, required - reserved - free);
        if (missingMapping || uncovered > 0) blocked = true;
        materialRows.push({ materialId, materialCode: c.raw_materials?.material_code || c.component_code || 'UNMAPPED', materialName: c.raw_materials?.name_ar || c.component_name_ar || '', uom: c.raw_materials?.base_uom || c.unit_of_measure || '', required, lineReserved: reserved, freeAcrossWarehouses: free, uncovered, warehouseCount: matchingInventory.length, sourceComponentCount: group.components.length, missingMapping, status: missingMapping ? 'mapping_blocked' : uncovered > 0 ? 'shortage' : reserved >= required ? 'reserved' : 'available_unreserved' });
      }
      rows.push({ orderId: order.id, orderNumber: order.order_number, orderStatus: order.status, lineId: line.id, modelName: line.models?.name_ar || line.models?.name_en || '', quantity: n(line.quantity), bomVersionId: bomId || null, componentCount: components.length, materials: materialRows, status: !bomId || !components.length ? 'bom_unavailable' : blocked ? 'material_blocked' : 'material_covered' });
    }
  }
  return { rows, summary: { orderLineCount: rows.length, coveredCount: rows.filter((r) => r.status === 'material_covered').length, blockedCount: rows.filter((r) => r.status !== 'material_covered').length, missingBomCount: rows.filter((r) => r.status === 'bom_unavailable').length, materialShortageCount: rows.reduce((s, r) => s + r.materials.filter((m) => m.status === 'shortage').length, 0), unmappedCount: rows.reduce((s, r) => s + r.materials.filter((m) => m.missingMapping).length, 0) }, boundaries: ['read_only_no_reservation_or_issue_created', 'inventory_available_quantity_already_nets_all_active_reservations', 'free_stock_is_aggregate_across_warehouses_not_pickable_location_or_lot_proof', 'existing_order_line_reservations_only_are_attributed_exactly', 'unlinked_reservations_are_not_assigned_to_order_line'] };
}
