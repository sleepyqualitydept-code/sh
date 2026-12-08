# سجل تدقيق Sleepee v1.12.3 — الهالك والمرتجعات

## نطاق التنفيذ
- إضافة `production_material_waste` لتصنيف كمية سبق صرفها على أنها هالك فعلي، مع سبب إلزامي وربط بالحجز وبند أمر الإنتاج ومرحلة Routing وموقع/Lot.
- لا ينشئ تسجيل الهالك حركة خصم مخزون جديدة؛ يربط سجل الهالك بحركة الصرف الأصلية حتى لا يتكرر الخصم.
- إضافة `production_material_returns` للمواد غير المستخدمة، مع حركة مخزون موجبة `return_in` مرتبطة بالحجز وبند الأمر ومرحلة Routing والموقع/Lot.
- سقف الهالك والمرتجع محسوب من الصرف المرحلي المسجل، مطروحًا منه الهالك السابق والمرتجعات السابقة لنفس المرحلة والموقع وLot.
- المرتجع يخفض كمية الصرف المحتسبة على الحجز ويزيد الكمية المحررة بالمقدار نفسه؛ سجل الصرف الأصلي وحركة `return_in` يبقيان في دفتر الحركات.
- الصلاحيات مقيدة بالأدوار التشغيلية في RPC، والجداول مفعّل عليها RLS مع قراءة محددة. لا توجد صلاحيات كتابة مباشرة للمستخدمين على جداول التسوية.

## الملفات
- `supabase/proposed-migrations/20261207_023_production_material_waste_returns_REVIEW_ONLY.sql`
- `supabase/verification/20261207_023_production_material_waste_returns_verify_REVIEW_ONLY.sql`
- `supabase/operations/20261207_023_production_material_waste_returns_preflight_READ_ONLY.sql`
- `scripts/test-v1123-waste-returns.mjs`
- تحديث `src/api/supplyChainApi.ts` و`src/components/InventoryOperationsPanel.tsx`.

## نتائج الفحص المحلي
- `npm run verify:all`: 19/19 PASS.
- `npm run verify:release`: PASS.
- فحص صياغة المصدر: 61 ملف TypeScript/TSX، صفر أخطاء صياغة.
- سلامة ZIP: يجب إعادة التحقق بعد إنشاء الحزمة النهائية.
- `npm ci` انتهت مهلته في بيئة التنفيذ؛ لذلك Typecheck وVite Build غير متحققين.

## القيود والمخاطر المفتوحة
- Migration 023 تعتمد على Migration 022 (أعمدة `production_order_line_id` و`routing_step_id`) وعلى المخطط الفعلي. لم تُطبق على Supabase.
- لا يوجد اختبار PostgreSQL حي أو اختبار تزامن أو RLS/Auth على Staging.
- ربط الهالك بحركة الصرف الأصلية يشير إلى أحدث حركة صرف مطابقة لنفس الحجز/المرحلة/الموقع/Lot؛ يجب اختبار تخصيص الهالك على عدة حركات صرف في Staging قبل الاعتماد التشغيلي.
- المرتجع يُضاف إلى المخزون بحركة موجبة؛ يجب اعتماد سياسة فحص الجودة/الحجر للمرتجعات حسب حالة الخامة قبل التفعيل.
- لا يتم افتراض توزيع BOM components على مراحل Routing. هذا يتطلب اعتمادًا هندسيًا منفصلًا.
- لا GitHub push ولا SQL حي ولا Google AI Studio sync تم تنفيذها.

## قرار الإصدار
مرشح تكامل للمراجعة فقط، وليس إصدارًا إنتاجيًا معتمدًا.
