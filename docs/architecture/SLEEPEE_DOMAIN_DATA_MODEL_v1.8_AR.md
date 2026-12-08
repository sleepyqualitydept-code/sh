# نموذج البيانات المستهدف — Sleepee v1.8

## مبادئ النموذج

1. **Model هو المنتج**؛ لا جدول Products مكرر.
2. BOM يصف المواد والكميات والأبعاد لكل موديل/نسخة.
3. Routing يصف العملية والماكينة والبدائل والترتيب وLine Type.
4. Production Version تجمع الإصدارات المعتمدة وتربطها بالموديل.
5. Production Plan منفصل عن Production Order؛ الأمر الفعلي يُنشأ من سطر خطة معتمد.
6. سجل المخزون دفتر حركات Append-only، والأرصدة Views/Projections لا تُعدل مباشرة.
7. MRP يأخذ Snapshot من الخطة وBOM والمخزون والحجوزات والاستلامات.
8. Simulator يكتب Scenario ونتائجه فقط؛ لا يغير أوامر الإنتاج/المخزون.

## العلاقات الرئيسية

```text
Category ─┐
Brand ────┼── Model ── Model Engineering Specs
          │     ├── Product Design Version ── Design Layers ── Design Assets
          │     ├── BOM Version ── BOM Components ── Raw Material Master
          │     ├── Routing Version ── Routing Steps ── Machine Master
          │     │                                  └── Alternative Machines
          │     └── Production Version (BOM + Routing + Design + Manual/Automatic)
          │
Production Plan ── Plan Lines ── Production Version
       │                          ├── Machine Schedule Slots
       │                          ├── MRP Run ── Material Requirements
       │                          └── Production Orders ── Batches ── Serials/Print
       │
MRP Requirements ── Purchase Requisition ── Purchase Order ── Goods Receipt
                                                           └── Inventory Ledger
Warehouses ── Locations ── Lots ── Inventory Transactions ── Balance Views

Planning Scenario ── Scenario Lines ── Resource Loads + Cost Estimates
       └── promote only as Draft Production Plan after review
```

## الكيانات الجديدة المقترحة في Migration 005

### Material Master
- `raw_materials`: كود الخامة، وصف عربي/إنجليزي، المجموعة، وحدة الأساس، أكواد قديمة، مصدر، Safety/Min Stock.
- `raw_material_alternatives`: روابط بدائل مع حالة اعتماد وسبب.
- `supplier_materials`: ربط الخامة بالمورد وكوده وMOQ وLead Time.

### Machine Master / Capacity
- `factory_machines`: تعريف الماكينات والقسم والحالة.
- `machine_capabilities`: العمليات التي تسمح بها الماكينة والقيود.
- `machine_capacity_rates`: معدل الإنتاج ووحدته وزمن الدورة والإعداد وفترة السريان.
- `machine_calendar_shifts`: الورديات وساعات العمل الأسبوعية.
- `machine_downtime_windows`: الصيانة والتوقفات.
- `routing_step_machine_options`: ماكينة مفضلة وبدائل مرتبة لكل خطوة Routing.

### Product Engineering
- `product_design_versions`, `product_design_layers`, `product_design_assets`.
- توسعة `model_engineering_specs` بالأبعاد الاسمية.
- توسعة `product_bom_components` بربط المادة وهالك ونوع اكتمال الأبعاد.
- توسعة `manufacturing_routing_steps` بربط الماكينة.
- `production_versions` لربط BOM/Routing/Design ونوع الخط.

### Planning / MRP
- `production_plans`, `production_plan_lines`, `production_schedule_slots`.
- `material_plan_runs`, `material_plan_requirements`.
- ربط اختياري من `production_order_lines` إلى `production_plan_lines` و`production_versions` مع Snapshot JSONB.

### Warehousing / Procurement
- `warehouses`, `warehouse_locations`, `inventory_lots`, `inventory_transactions`, `inventory_reservations`.
- `suppliers`, `purchase_requisitions`, `purchase_orders`, `goods_receipts` وتفاصيل كل منها.
- الرصيد المتاح يُحسب من الحركات والحجوزات والاستلامات المتوقعة، ولا يُخزّن كرقم قابل للتعديل اليدوي.

### Costing / Simulation
- `material_cost_rates`, `machine_cost_rates`, `labor_cost_rates` بأسعار ذات Effective Dates وعملة ومصدر.
- `planning_scenarios`, `planning_scenario_lines`, `planning_scenario_machine_loads`, `planning_scenario_costs`.

## قواعد البيانات والقيود

- لا يوجد سعر افتراضي أو تحويل وحدة غير موثق.
- جميع المقادير ترتبط بوحدة أساس؛ التحويل يتم من جدول conversion معتمَد في مرحلة لاحقة.
- لا يُحسب MRP لمكوّن BOM غير مرتبط بخامة؛ يظهر كـUnmapped Material.
- لا تُستخدم خامة بديلة إلا إذا كانت العلاقة معتمدة ومسموحًا بها للمنتج/النسخة.
- لا يعتمد Production Version إذا لم تكن BOM وRouting المرجعيتان Approved ومتطابقتين مع نفس model_id.
- لا يُربط أمر إنتاج بProduction Version لموديل آخر.
- تعديل البيانات الهندسية المعتمدة يتم بنسخة جديدة، لا UPDATE على نسخة مستخدمة.
- Inventory Transactions لا تُعدل ولا تُحذف؛ التصحيح بقيد عكسي.
- Scenario لا يُنشئ Production Order مباشرة.

## الصلاحيات

الأدوار السبعة الحالية كما في `docs/security/ROLE_PERMISSION_MATRIX_AR.md` هي المرجع. لا ينشأ دور Warehouse Manager أو Purchaser تلقائيًا. حتى اعتماد أدوار جديدة، إدارة المخازن والمشتريات والتخطيط الهندسي تكون لـAdministrator وProduction Manager. يمكن منح أدوار التشغيل قراءة محددة للماكينات والأرصدة حسب اختبار RLS لاحق.

## ما لا تنفذه Migration 005 وحدها

إنشاء الجداول لا ينشئ واجهات أو محرك MRP أو محرك finite-capacity scheduling أو تكامل ERP. Migration 005 تؤسس طبقة البيانات والروابط والحماية فقط. محركات الحساب وواجهات التشغيل تُنفذ على دفعات مستقلة، مع اختبارات API/RPC قبل السماح بتشغيلها.
