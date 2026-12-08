# Sleepee — دليل المشروع الموحد

**الإصدار الحالي:** 1.9.0-integration-candidate. **الحالة:** مرشح تكامل للمراجعة، غير معتمد للإنتاج وغير متحقق على Supabase حي.

## ابدأ من هنا
1. `README_START_HERE_AR.md` — خطوات فتح الحزمة وتشغيلها محليًا.
2. `FINAL_PACKAGE_README_AR.md` — ما يحتويه الإصدار وحدود الاعتماد.
3. `UPLOAD_GUIDE_AR.md` — استبدال ملفات المشروع داخل المستودع الحالي والمزامنة من طرف المالك؛ لا ينشئ فرعًا أو مستودعًا جديدًا.
4. `docs/quality/V1_9_0_VERIFICATION_RESULTS_AR.md` — نتائج الاختبارات الفعلية وحدودها.
5. `docs/quality/V1_9_0_SCOPE_AND_REMAINING_REGISTER_AR.md` — سجل البنود المتبقية والقرارات المطلوبة.

## المرجعية
- `docs/reference/Sleepee_Single_Source_Of_Truth_v1.0_Portable_Reference.md` هي المرجعية التجارية الحاكمة ومحفوظة دون تعديل.
- بيانات المصنع الأصلية محفوظة في `supabase/seeds/source_import_staging/` ولا تُرحّل إلى جداول التشغيل قبل مطابقتها واعتمادها.
- ملفات `supabase/proposed-migrations/` مقترحات `REVIEW_ONLY`؛ لا تُنفذ على Production مباشرة.

## تشغيل محلي
```powershell
npm.cmd ci
npm.cmd run verify:release
npm.cmd run test:labels
npm.cmd run test:source-syntax
npm.cmd run test:operational-guardrails
npm.cmd run typecheck
npm.cmd run build
npm.cmd run dev
```

انسخ `.env.example` إلى `.env.local` وأدخل مفاتيح Supabase في بيئة التطوير فقط. لا ترفع `.env.local`.

## ضوابط أساسية
- React + TypeScript + Vite + Supabase فقط؛ لا Firebase/Firestore.
- `models` هو كيان المنتج وفق المرجعية؛ لا تنشئ جدول منتجات مكررًا.
- لا تخمين لأكواد الخامات أو أبعاد الموديلات أو كميات BOM أو أزمنة الأقسام.
- لا تعرض بيانات العملاء الشخصية من بوابة التحقق العامة أو ملفات التصدير.
- لا تسجل الطباعة ناجحة دون تأكيد فعلي من الطابعة.
- لا تعتبر أي Migration منشورة من مجرد وجودها في الحزمة.
