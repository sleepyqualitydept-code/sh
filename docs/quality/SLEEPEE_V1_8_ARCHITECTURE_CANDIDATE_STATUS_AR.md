# حالة حزمة Sleepee v1.8 — Architecture Integration Candidate

## أساس المصدر

- Repository: `sleepyqualitydept-code/v1.7`
- Branch: `main`
- Base commit: `e0e733854ac07c4d8062666720251cbd106bfc72`
- Package baseline: `1.7.0-rc.2` candidate snapshot.
- تم دمج ملفي مصدر Phase 008 لتعديل وحذف مكونات BOM وخطوات Routing في Draft.
- SSoT الأصلي محفوظ دون تعديل.

## ما تم داخل الحزمة

- هيكل مشروع كامل يحتوي على React/TypeScript/Vite/Supabase APIs والملفات المرجعية.
- ملف Target Operating Model وData Model وسجل تغييرات موحد.
- Migration 005 additive/review-only مقترحة لطبقة Machine Master وProduction Versions وProduction Planning وMRP وWarehousing وProcurement وPlanning Simulation وCost Rates وCAD assets.
- استعلام تحقق للـMigration.
- دليل رفع آمن إلى GitHub ثم Pull إلى Google AI Studio، ثم اختبار Supabase.

## ما لم يتم تنفيذه

- لم يتم رفع أو Commit أي ملف إلى GitHub من هذه الحزمة.
- لم يتم تشغيل Migration 005 على Supabase.
- لم يتم إنشاء شاشات MRP والمخازن والمشتريات والمحاكاة النهائية بعد.
- لم يتم بناء محرك MRP أو حساب finite-capacity schedule أو محرك تكلفة فعلي.
- لم يتم اختبار Zebra على جهاز حقيقي.
- لم يتم اعتماد BOM/Routing الموجودين بالفعل؛ ما زال Draft حتى اعتماد كل نسخة من المالك/الهندسة.

## حالات SQL السابقة

المستخدم عرض نتائج ناجحة للمراحل 001–004، تعيين Administrator، Seed البيانات الأساسية، كتالوج 50 موديلًا، وPhase 007. هذا التقرير يسجل نتائج الصور المعروضة فقط، وليس اتصالًا مباشرًا حاليًا بقاعدة Supabase.

## معايير استكمال Release

1. تحديث واجهات المراكز وتدفقات CRUD/approvals.
2. اعتماد RLS واختبار الأدوار.
3. تشغيل Migration 005 على staging والتحقق.
4. اختبارات المعاملات والـRPC والـViews والـMRP والجدولة والتكلفة.
5. اختبارات UI لكل تدفق مع بيانات اختبار موثقة.
6. نجاح CI كامل على commit المراد تسليمه.
7. تحقق فعلي من الطباعة والضمان العام.

**لا تستخدم وصف Production Ready لهذه الحزمة.**
