# سجل تطوير Sleepee v1.12.2

## نطاق الإصدار
ربط صرف الخامات المحجوزة ببند أمر الإنتاج ومرحلة Routing المعتمدة، مع حفظ مرجع المرحلة وبند الأمر داخل حركة دفتر المخزون غير القابل للتعديل.

## ما تم تنفيذه
- إضافة `production_order_line_id` و`routing_step_id` إلى سجل حركات المخزون كحقول تتبع إضافية.
- إضافة RPC `sleepee_v27_issue_reserved_material_at_step` للصرف المرحلي.
- اشتراط حجز BOM مرتبط ببند أمر إنتاج؛ الحجوزات اليدوية/القديمة غير المرتبطة ببند لا تستخدم هذا المسار.
- التحقق من أن مرحلة التشغيل تتبع Routing Version الخاص بإصدار الإنتاج المعتمد، وأن المرحلة ليست اختيارية.
- الاحتفاظ بفحوص الكمية المتبقية، المخزن، الموقع، Lot المقبول، الرصيد، الحجوزات الأخرى، وسجل التدقيق.
- إضافة اختيار مرحلة Routing في واجهة تنفيذ المخزون عند الصرف من حجز مرتبط ببند أمر.
- الإبقاء على RPC الصرف السابق للحجوزات العامة/القديمة دون تغيير توقيعه.

## الملفات
- `supabase/proposed-migrations/20261207_022_routing_stage_material_issue_REVIEW_ONLY.sql`
- `supabase/verification/20261207_022_routing_stage_material_issue_verify_REVIEW_ONLY.sql`
- `supabase/operations/20261207_022_routing_stage_material_issue_preflight_READ_ONLY.sql`
- `src/api/supplyChainApi.ts`
- `src/components/InventoryOperationsPanel.tsx`
- `scripts/test-v1122-routing-stage-issue.mjs`

## حدود الإصدار
- لا توجد بعد قواعد توزيع مكونات BOM على مراحل Routing؛ هذا الإصدار يسجل المرحلة التي تم الصرف عندها فقط ولا يفترض أن كل مادة تخص مرحلة بعينها.
- لا يوجد تسجيل مستقل للهالك الفعلي أو إرجاع الخامات غير المستخدمة في هذا الإصدار.
- لم تطبق Migration 022؛ ما زالت REVIEW_ONLY.
- لم يتم اختبار PostgreSQL/Supabase الحي أو RLS أو التزامن أو Typecheck/Build.
- لا يتم اعتماد Routing أو BOM أو أزمنة تشغيل غير مراجعة هندسيًا.

الإصدار مرشح تكامل فقط.
