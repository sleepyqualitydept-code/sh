# Sleepee v2.0.5 — تقرير التدقيق الأمني والمنطقي

## نطاق التنفيذ
تم اعتماد حزمة v2.0.4 الموجودة في مساحة العمل كأساس، ثم استكمال دورة تسليم الخامات بإضافة ضبط عجز عهدة القسم. لم يتم استبدال ملف Single Source of Truth أو ترحيل بيانات هندسية غير معتمدة.

## التعديل الوظيفي
- إضافة `quantity_short_reported` إلى تذكرة تسليم الخامة لحفظ مجموع العجز المبلغ عنه.
- فرض قيد قاعدة بيانات يمنع أن يتجاوز مجموع الكمية المستلمة والعجز المبلغ عنه الكمية المصروفة للقسم.
- إضافة RPC `sleepee_v205_report_department_material_shortage`؛ يقفل التذكرة بـ `FOR UPDATE`، ويتحقق من الحالة والكمية المتبقية، ويرفض القيم غير المحدودة أو ذات الدقة الزائدة، ثم يسجل حدث `shortage_reported` في سجل العهدة ويكتب Audit Log.
- تحديث RPC الاستلام بحيث لا يقبل استلام كمية سبق تسجيلها كعجز.
- إضافة واجهة عربية/إنجليزية لعرض العجز وتسجيله بجانب إثبات الاستلام.
- العجز المسجل يمثل فرق عهدة فقط؛ لا ينشئ حركة مخزون موجبة/سالبة، ولا اعتماد خردة، ولا تسوية مالية. أي معالجة مخزنية أو إدارية لاحقة تحتاج إجراءً مستقلاً واعتماداً مناسباً.

## ملفات قاعدة البيانات
- `supabase/proposed-migrations/20261208_032_department_material_shortage_control_REVIEW_ONLY.sql`
- `supabase/operations/20261208_032_department_material_shortage_preflight_READ_ONLY.sql`
- `supabase/verification/20261208_032_department_material_shortage_verify_REVIEW_ONLY.sql`

Migration 032 تعتمد على Migration 031. كلاهما مقترحان `REVIEW_ONLY` ولم يطبقا على Supabase. لم ينفذ أي SQL على قاعدة حية. لا يوجد rollback يحذف العمود أو الأحداث؛ لأن ذلك سيؤدي إلى فقد تاريخ العجز. عند الحاجة للإيقاف، يكون ذلك بإجراء محافظ على البيانات وبعد مراجعة صلاحيات RPCs وسلوك الاستلام.

## نتائج التحقق المحلي
- `node scripts/test-v205-department-shortage.mjs`: PASS — 13 assertion.
- `node scripts/test-source-syntax.mjs`: PASS — 66 ملف مصدر، صفر أخطاء Syntax.
- `node scripts/test-migration-pairing.mjs`: PASS — 32 migration و32 verifier.
- `node scripts/verify-release.mjs`: PASS.
- `node scripts/verify-all.mjs`: PASS — 45/45 checks.
- ZIP integrity: يجب التحقق منها بعد إنشاء الحزمة النهائية.

## ما لم يتم التحقق منه
- `npm ci` انتهى بمهلة في البيئة الحالية.
- TypeScript typecheck وVite production build لم ينفذا بنجاح؛ لا توجد نتيجة بناء يمكن اعتمادها.
- لم يتم تشغيل Migration 032 على PostgreSQL أو Supabase Staging.
- RLS/Auth/Storage/Realtime والتزامن الفعلي لم تختبر على قاعدة حية.
- لم يحدث GitHub Push أو Google AI Studio Sync.

## التصنيف
`2.0.5-department-shortage-control-candidate` — مرشح تطوير متكامل محليًا، وليس إصدار Production معتمدًا.
