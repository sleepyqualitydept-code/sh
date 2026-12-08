# Sleepee v2.2.1 — Machine / Routing / Engineering Change Candidate

هذه نسخة مصدر كاملة مبنية على `SLEEPEE_v2.2.0_PHASE1_ENGINEERING_REVIEW_CANDIDATE`، وتضيف إدارة الماكينات والقدرات والورديات والتوقفات والبدائل، وربط الماكينة بمراحل Routing، ولقطات هندسية ثابتة، ودورة Engineering Change.

## التشغيل المحلي
1. فك الضغط.
2. استخدم Node.js 22 أو أحدث وnpm 10 أو أحدث.
3. انسخ `.env.example` إلى إعدادات بيئة محلية وأدخل `VITE_SUPABASE_URL` و`VITE_SUPABASE_ANON_KEY` من مشروع Supabase الصحيح. لا تضع الأسرار داخل الحزمة.
4. نفذ `npm ci`.
5. نفذ `npm run verify:all`.
6. نفذ `npm run typecheck` ثم `npm run build` بعد اكتمال تثبيت الاعتماديات.
7. راجع `PHASE1_STATUS_AR.md` و`docs/quality/SLEEPEE_V2_2_1_COMPLETE_AUDIT_AR.md` قبل أي نشر.

## قاعدة البيانات
- ملفات `supabase/proposed-migrations` و`supabase/verification` و`supabase/operations` للمراجعة فقط.
- Migration 037 تضيف machine-aware routing وEngineering Change ولقطات Production Version الثابتة.
- لا تنقل ملفات `REVIEW_ONLY` إلى مجلد نشر تلقائي ولا تطبقها على Production. ابدأ بنسخة Staging ونسخة احتياطية قابلة للاستعادة.

## الحالة
- 57/57 فحصًا محليًا ناجحًا.
- 73 ملف مصدر اجتاز فحص الصياغة.
- 37/37 Migration/Verification pairing.
- `npm ci` تعذر في بيئة الإنشاء بسبب `EAI_AGAIN` إلى npm registry؛ لذلك TypeScript وVite Build غير متحققين.
- Supabase live وRLS/Auth/Storage/Realtime والطباعة والأجهزة لم تختبر فعليًا.
- بيانات المصنع و393 قرار مراجعة ما زالت تحتاج اعتمادًا بشريًا؛ لم تُخترع أي قيم.

هذه Candidate للمراجعة وليست شهادة تشغيل إنتاجي.
