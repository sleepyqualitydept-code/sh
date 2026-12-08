const arr = (value) => Array.isArray(value) ? value : [];
const count = (value) => arr(value).length;
const sum = (rows, key) => arr(rows).reduce((total, row) => total + (Number.isFinite(Number(row?.[key])) ? Number(row[key]) : 0), 0);

/**
 * Builds an evidence-based, read-only readiness matrix from the live snapshots
 * already loaded by the application. Missing evidence is never treated as PASS.
 */
export function assessFactoryOperationalReadiness(input = {}) {
  const plans = arr(input.plans);
  const planLines = arr(input.planLines);
  const mrpRuns = arr(input.mrpRuns);
  const requirements = arr(input.requirements);
  const productionOrders = arr(input.productionOrders);
  const batches = arr(input.batches);
  const routingSteps = arr(input.routingSteps);
  const machines = arr(input.machines);
  const scheduleSlots = arr(input.scheduleSlots);
  const materials = arr(input.materials);
  const inventory = arr(input.inventory);
  const warehouses = arr(input.warehouses);
  const locations = arr(input.locations);
  const lots = arr(input.lots);
  const reservations = arr(input.reservations);
  const transactions = arr(input.inventoryTransactions);
  const bomComponents = arr(input.bomComponents);
  const supplyTraceAvailable = input.supplyTraceAvailable === true;
  const external = input.external || {};

  const checks = [];
  const add = (bundle, key, labelAr, labelEn, status, detailAr, detailEn, evidence = null) => checks.push({ bundle, key, labelAr, labelEn, status, detailAr, detailEn, evidence });
  const activePlans = plans.filter((p) => ['approved', 'scheduled', 'in_progress', 'partially_completed'].includes(String(p.status || '').toLowerCase()));
  add('planning', 'plans', 'خطط إنتاج مسجلة', 'Production plans registered', plans.length ? 'pass' : 'blocked', `${plans.length} خطة مسجلة`, `${plans.length} plans registered`, plans.length);
  add('planning', 'plan_lines', 'بنود الخطط', 'Plan lines', planLines.length ? 'pass' : 'blocked', `${planLines.length} بند خطة`, `${planLines.length} plan lines`, planLines.length);
  add('planning', 'mrp', 'تشغيل MRP', 'MRP runs', mrpRuns.length ? 'pass' : 'blocked', `${mrpRuns.length} تشغيل MRP محفوظ`, `${mrpRuns.length} saved MRP runs`, mrpRuns.length);
  const unmapped = requirements.filter((r) => !['mapped', 'MAPPED'].includes(String(r.mapping_status || ''))).length;
  add('planning', 'mapping', 'ربط خامات احتياجات MRP', 'MRP material mapping', requirements.length ? (unmapped ? 'blocked' : 'pass') : 'unknown', requirements.length ? `${unmapped} احتياج غير مربوط من ${requirements.length}` : 'لا توجد لقطة احتياجات محملة', requirements.length ? `${unmapped} unmapped requirements of ${requirements.length}` : 'No requirement snapshot loaded', { total: requirements.length, unmapped });
  add('planning', 'supply_trace', 'تتبع التوريد حتى الاستلام', 'Supply trace through receipt', supplyTraceAvailable ? 'pass' : 'unknown', supplyTraceAvailable ? 'بيانات تتبع التوريد متاحة' : 'لم يتم تحميل تتبع PR/PO/GRN لهذه المراجعة', supplyTraceAvailable ? 'Supply trace data available' : 'PR/PO/GRN trace not loaded for this review');
  add('planning', 'capacity', 'بيانات الماكينات والجدولة', 'Machine and schedule data', machines.length && scheduleSlots.length ? 'pass' : 'blocked', `${machines.length} ماكينة و${scheduleSlots.length} خانة جدولة`, `${machines.length} machines and ${scheduleSlots.length} schedule slots`, { machines: machines.length, slots: scheduleSlots.length });

  add('manufacturing', 'orders', 'أوامر الإنتاج', 'Production orders', productionOrders.length ? 'pass' : 'blocked', `${productionOrders.length} أمر إنتاج`, `${productionOrders.length} production orders`, productionOrders.length);
  add('manufacturing', 'batches', 'دفعات التشغيل', batches.length ? 'pass' : 'blocked', `${batches.length} دفعة تشغيل`, `${batches.length} production batches`, batches.length);
  add('manufacturing', 'routing', 'خطوات مسارات التصنيع', routingSteps.length ? 'pass' : 'blocked', `${routingSteps.length} خطوة Routing`, `${routingSteps.length} routing steps`, routingSteps.length);
  add('manufacturing', 'execution', 'أحداث تنفيذ فعلية', external.executionEventsVerified === true ? 'pass' : 'unknown', external.executionEventsVerified === true ? 'تم التحقق من أحداث التنفيذ' : 'لم يتم إثبات اكتمال التنفيذ الفعلي لكل الأقسام والورديات', external.executionEventsVerified === true ? 'Execution events verified' : 'End-to-end execution across departments and shifts is not verified');
  add('manufacturing', 'downtime', 'التوقفات والإنتاجية مقابل المخطط', external.downtimeAndProductivityVerified === true ? 'pass' : 'unknown', external.downtimeAndProductivityVerified === true ? 'تم التحقق من التوقفات والإنتاجية' : 'يلزم اختبار التوقفات وساعات العمل والطاقة والإنتاجية الفعلية', external.downtimeAndProductivityVerified === true ? 'Downtime and productivity verified' : 'Downtime, labor hours, capacity and actual productivity require verification');

  add('warehouse', 'warehouse_master', 'المخازن والمواقع والدفعات', 'Warehouses, locations and lots', warehouses.length && locations.length && lots.length ? 'pass' : 'blocked', `${warehouses.length} مخزن · ${locations.length} موقع · ${lots.length} دفعة`, `${warehouses.length} warehouses · ${locations.length} locations · ${lots.length} lots`, { warehouses: warehouses.length, locations: locations.length, lots: lots.length });
  add('warehouse', 'stock_ledger', 'أرصدة وحركات المخزون', 'Inventory balances and transactions', inventory.length && transactions.length ? 'pass' : 'blocked', `${inventory.length} رصيد و${transactions.length} حركة`, `${inventory.length} inventory positions and ${transactions.length} transactions`, { positions: inventory.length, transactions: transactions.length });
  add('warehouse', 'reservations', 'حجوزات الخامات', 'Material reservations', reservations.length ? 'pass' : 'unknown', `${reservations.length} سجل حجز محمل`, `${reservations.length} reservation records loaded`, reservations.length);
  add('warehouse', 'picking_delivery', 'الالتقاط والتسليم للأقسام', 'Picking and department delivery', external.pickingAndDeliveryVerified === true ? 'pass' : 'blocked', external.pickingAndDeliveryVerified === true ? 'تم التحقق من الالتقاط والتسليم' : 'دورة الالتقاط والتسليم الذرية غير مثبتة في بيئة تشغيل', external.pickingAndDeliveryVerified === true ? 'Picking and department delivery verified' : 'Atomic picking and department delivery are not proven in a live environment');
  add('warehouse', 'finished_goods', 'استلام المنتج التام', 'Finished goods receipt', external.finishedGoodsModelApproved === true ? 'pass' : 'blocked', external.finishedGoodsModelApproved === true ? 'نموذج المنتج التام معتمد' : 'نموذج كيان ومخزن المنتج التام لم يعتمد بعد', external.finishedGoodsModelApproved === true ? 'Finished-goods model approved' : 'Finished-goods entity and warehouse model is not approved');
  add('warehouse', 'count_reconciliation', 'الجرد والتسويات', 'Inventory count and adjustments', external.inventoryCountVerified === true ? 'pass' : 'unknown', external.inventoryCountVerified === true ? 'تم التحقق من الجرد والتسوية' : 'يلزم اختبار الجرد والتسويات مقابل دفتر الحركة على Staging', external.inventoryCountVerified === true ? 'Counts and adjustments verified' : 'Inventory counts and adjustments require staging verification');

  add('engineering', 'bom', 'مكونات BOM', 'BOM components', bomComponents.length ? 'pass' : 'blocked', `${bomComponents.length} مكون BOM محمل`, `${bomComponents.length} BOM components loaded`, bomComponents.length);
  add('engineering', 'material_master', 'دليل الخامات', 'Material master', materials.length ? 'pass' : 'blocked', `${materials.length} خامة محملة`, `${materials.length} materials loaded`, materials.length);
  add('engineering', 'source_approval', 'اعتماد بيانات BOM وRouting المصدرية', 'Engineering source data approval', external.engineeringSourceApproved === true ? 'pass' : 'blocked', external.engineeringSourceApproved === true ? 'تم اعتماد البيانات المصدرية' : 'لا تعتبر سجلات BOM وRouting غير المحسومة معتمدة تلقائيًا', external.engineeringSourceApproved === true ? 'Engineering source data approved' : 'Unresolved BOM and routing source records are not implicitly approved');
  add('engineering', 'costing', 'التكلفة الفعلية والانحرافات', 'Actual costing and variances', external.actualCostingVerified === true ? 'pass' : 'unknown', external.actualCostingVerified === true ? 'تم التحقق من التكلفة الفعلية' : 'نموذج التكلفة الفعلية يحتاج ربطًا واختبارًا مع الاستهلاك والإنتاج', external.actualCostingVerified === true ? 'Actual costing verified' : 'Actual costing needs linkage and validation against consumption and output');

  add('operations', 'customer_service', 'دورة خدمة العملاء', 'Customer service lifecycle', external.customerServiceE2EVerified === true ? 'pass' : 'unknown', external.customerServiceE2EVerified === true ? 'دورة خدمة العملاء متحققة' : 'يلزم اختبار دورة العميل والحالة والإغلاق', external.customerServiceE2EVerified === true ? 'Customer-service lifecycle verified' : 'Customer, case and closure lifecycle requires end-to-end verification');
  add('operations', 'warranty', 'دورة الضمان', 'Warranty lifecycle', external.warrantyE2EVerified === true ? 'pass' : 'unknown', external.warrantyE2EVerified === true ? 'دورة الضمان متحققة' : 'يلزم اختبار المطالبة والفحص والاستبدال والتعويض والإغلاق', external.warrantyE2EVerified === true ? 'Warranty lifecycle verified' : 'Claim, inspection, replacement, compensation and closure require end-to-end verification');
  add('operations', 'printing', 'الطباعة والقوالب', 'Printing and templates', external.printingVerified === true ? 'pass' : 'unknown', external.printingVerified === true ? 'الطباعة والقوالب متحققة' : 'يلزم اختبار القوالب والطباعة الفعلية والباركود', external.printingVerified === true ? 'Printing and templates verified' : 'Templates, physical printing and barcode output require verification');
  add('operations', 'management_reports', 'تقارير الإدارة', 'Management reporting', external.managementReportsVerified === true ? 'pass' : 'unknown', external.managementReportsVerified === true ? 'تقارير الإدارة متحققة' : 'يلزم مطابقة المؤشرات والتقارير مع البيانات التشغيلية', external.managementReportsVerified === true ? 'Management reporting verified' : 'KPIs and reports require reconciliation with operational data');
  add('operations', 'database_release', 'اعتماد قاعدة البيانات', 'Database release verification', external.supabaseStagingVerified === true ? 'pass' : 'blocked', external.supabaseStagingVerified === true ? 'Supabase Staging متحقق' : 'لم يتم إثبات تطبيق migrations واختبار RLS على Supabase Staging', external.supabaseStagingVerified === true ? 'Supabase staging verified' : 'Migrations and RLS have not been proven on Supabase staging');
  add('operations', 'build', 'بناء نسخة الإنتاج', 'Production build', external.productionBuildVerified === true ? 'pass' : 'blocked', external.productionBuildVerified === true ? 'فحص TypeScript وVite ناجح' : 'يلزم نجاح TypeScript وVite Production Build', external.productionBuildVerified === true ? 'TypeScript and Vite production build passed' : 'TypeScript and Vite production build must pass');

  const bundles = [
    { id: 'planning', titleAr: 'Planning & Supply Chain', titleEn: 'Planning & Supply Chain' },
    { id: 'manufacturing', titleAr: 'Manufacturing Execution', titleEn: 'Manufacturing Execution' },
    { id: 'warehouse', titleAr: 'Warehouse & Inventory Execution', titleEn: 'Warehouse & Inventory Execution' },
    { id: 'engineering', titleAr: 'Engineering & Quality', titleEn: 'Engineering & Quality' },
    { id: 'operations', titleAr: 'Operational Center & Customer Service', titleEn: 'Operational Center & Customer Service' }
  ].map((bundle) => {
    const rows = checks.filter((check) => check.bundle === bundle.id);
    const blocked = rows.filter((row) => row.status === 'blocked').length;
    const unknown = rows.filter((row) => row.status === 'unknown').length;
    const passed = rows.filter((row) => row.status === 'pass').length;
    return { ...bundle, rows, blocked, unknown, passed, status: blocked ? 'blocked' : unknown ? 'review' : 'pass' };
  });
  const totals = { checks: checks.length, passed: checks.filter((r) => r.status === 'pass').length, blocked: checks.filter((r) => r.status === 'blocked').length, unknown: checks.filter((r) => r.status === 'unknown').length };
  const overall = totals.blocked ? 'blocked' : totals.unknown ? 'review' : 'pass';
  return { overall, totals, bundles, checks, evidence: { activePlans: activePlans.length, requirementCount: requirements.length, positiveInventoryPositions: inventory.filter((row) => Number(row.quantity_on_hand ?? row.on_hand_quantity ?? 0) > 0).length, totalInventoryQuantity: sum(inventory, 'quantity_on_hand') || sum(inventory, 'on_hand_quantity') } };
}
