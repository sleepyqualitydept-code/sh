# سجل تطوير وتدقيق Sleepee v1.11.8

## نطاق هذه المرحلة
إغلاق فجوة بين توصية كمية الشراء الظاهرة في مراجعة MRP والكمية التي كانت تُحفظ فعليًا في PR.

## التغيير
- Migration مقترحة رقم 020 تستبدل `sleepee_v18_create_requisition` مع الحفاظ على توقيع RPC الذي تستخدمه الواجهة.
- يحسب الخادم كمية كل بند من صافي الاحتياج، ثم يطبق MOQ، ثم يقرب لأعلى لمضاعف عبوة الشراء.
- يتحقق الخادم من حالة تشغيل MRP، وصلاحية الدور، وتفعيل الخامة، وتطابق وحدة القياس.
- يقفل صف تشغيل MRP أثناء إنشاء PR ويمنع وجود PR نشط مكرر لنفس التشغيل.
- يربط كل بند PR بسطر الاحتياج الأصلي ويحفظ حدث تدقيق يوضح سياسة الحساب وعدد البنود.
- أضيف ملف preflight للقراءة فقط وملف تحقق بعد النشر واختبار عقد محلي.

## الملفات الجديدة
- `supabase/proposed-migrations/20261207_020_mrp_to_pr_quantity_alignment_REVIEW_ONLY.sql`
- `supabase/verification/20261207_020_mrp_to_pr_quantity_alignment_verify_REVIEW_ONLY.sql`
- `supabase/operations/20261207_020_mrp_to_pr_quantity_alignment_preflight_READ_ONLY.sql`
- `scripts/test-v1118-mrp-pr-alignment.mjs`

## نتائج الاختبار
- `npm run verify:all`: PASS 14/14.
- Migration pairing: PASS 20 migrations / 20 verification files.
- Source syntax transpilation: PASS، 61 ملف مصدر.
- ZIP integrity: يُسجل في بيان الإصدار النهائي.

## حدود التحقق
- Migration 020 مقترحة فقط وREVIEW_ONLY؛ لم تُنفذ على Supabase.
- لم يتم اختبار قفل الصفوف أو التزامن أو RLS أو RPC على Staging/Production.
- لم يتم تشغيل `npm ci` أو TypeScript typecheck أو Vite production build؛ لا توجد `node_modules` في بيئة العمل.
- هذا التعديل لا يحول توصيات MRP إلى أوامر شراء تلقائية؛ PR يظل Draft ويخضع لدورة الاعتماد الحالية.

## المتبقي ذو الأولوية
1. مراجعة سجل migrations الفعلي على Supabase ومقارنة schema قبل اعتماد 020.
2. تجربة MRP → PR على Staging مع حالات MOQ وعبوة الشراء وUOM غير المتطابقة ومحاولتي إنشاء متزامنتين.
3. اختبار PR → عروض الموردين → PO → GRN → فحص الجودة → ترحيل المقبول للمخزون.
4. اختبار الحجز والصرف والتحويل والجرد تحت التزامن.
5. اختبار ربط MRP بأوامر الإنتاج ومتابعة المراحل.
6. اعتماد BOM وRouting وأزمنة الأقسام والأبعاد من الهندسة.
7. اختبار RLS للأدوار السبعة والضمان والسيريالات والطابعة الفعلية.

## قرار الإصدار
`1.11.8-integration-candidate` ليس Production Ready ولا LIVE-VERIFIED. لا تطبق SQL على قاعدة حية اعتمادًا على نجاح الاختبارات المحلية وحده.
