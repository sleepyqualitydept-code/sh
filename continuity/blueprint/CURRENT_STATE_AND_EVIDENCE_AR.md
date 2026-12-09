# الوضع الحالي والأدلة — 2026-12-09

## A. مصدر البرنامج
- النسخة الحالية: `2.2.3-auth-core-readiness.1`.
- تم الحفاظ على المشروع الحالي المبني على React + TypeScript + Vite + Supabase.
- التعديلات الجديدة موضحة في `RELEASE_NOTES_v2.2.3_AUTH_CORE_READINESS_AR.md` وتقرير التدقيق.
- المشروع القديم موجود في حزمة الاستمرارية كمرجع تصميم فقط.

## B. نتائج الفحوص المحلية
- `node scripts/verify-all.mjs`: 61/61 PASS.
- `node scripts/test-source-syntax.mjs`: 73 مصدرًا، 0 syntax errors، باستخدام TypeScript 5.8.3 العالمي.
- `node scripts/verify-release.mjs`: PASS.
- `node scripts/test-migration-pairing.mjs`: 38 migration و38 verifier، IDs 001–038، PASS.
- `node scripts/test-core-table-check-auth.mjs`: 23 assertions PASS.
- `node scripts/test-version-consistency.mjs`: 6 assertions PASS.
- `npm run typecheck`: غير مثبت؛ الاعتماديات غير موجودة وcompiler العام أظهر غياب `vite/client`.
- `npm run build`: لم ينفذ لعدم توفر Vite/dependencies.

السجلات محفوظة داخل `continuity/evidence/`.

## C. قاعدة البيانات الحية
لا توجد جلسة اتصال فعلية بالمشروع الحالي ضمن عملية إعداد هذه النسخة. نتائج Supabase التاريخية التي قدمها المستخدم محفوظة في الحزمة السابقة تحت `05_EVIDENCE/`، لكنها لا تعتبر جردًا حيًا بتاريخ هذه النسخة.

النتائج السابقة التي زود بها المستخدم حول الجداول الستة والسياسات والصلاحيات وأرقام الجرد محفوظة كأدلة تاريخية فقط. يجب إعادة التحقق قبل بناء Migration.

## D. حالة SQL
- `supabase/proposed-migrations/`: ملفات 001–038 review-only.
- `supabase/verification/`: 38 verifier مطابقًا للأرقام 001–038.
- `supabase/operations/SLEEPEE_v2.2.2_SUPABASE_PREFLIGHT_READ_ONLY.sql`: استعلام فحص للقراءة فقط.
- `supabase/hold/20261209_039_dynamic_security_fix_UNRECONCILED.sql.review-only`: Patch 039 محجوز وغير قابل للتنفيذ الافتراضي.
- لا يوجد migration نهائي موحد ولا تنفيذ SQL ضمن الحزمة.

## E. نقاط مفتوحة
1. TypeScript typecheck وVite build بعد `npm ci`.
2. Live Supabase Auth/RLS/Storage/Realtime وE2E.
3. مطابقة Migrations 001–039 مع القاعدة الفعلية.
4. Backup/restore drill.
5. اعتماد خامات وأكواد BOM والأبعاد والمقاسات والـRouting وأزمنة الأقسام/الماكينات من سجلات المصنع.
6. حسم تعارض نطاق وحدات Procurement/Warehouse/Supply Chain مع SSoT.
7. سياسة الاستبدال ونقل الضمان حيث لم تعتمد قواعدها.
8. الطابعة الفعلية وBrowser Print واختبار قوالب الملصقات.
9. البحث العام ببيانات العميل غير متاح في API؛ يحتاج RPC محدودًا وضوابط إساءة قبل عرضه.

## F. ما لم يحدث
- لم يتم تنفيذ أي SQL على Supabase.
- لم يتم إنشاء Backup حي أو اختبار استعادته.
- لم يتم اختبار build/typecheck في البيئة التي أُعدت منها الحزمة.
- لم يتم اختبار Auth/RLS/Storage/Realtime على مشروع حي.
- لم يتم اختبار الطابعة المادية أو E2E.
- لم تتم مزامنة GitHub أو Google AI Studio من هذه البيئة.
