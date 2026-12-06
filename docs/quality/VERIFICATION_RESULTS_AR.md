# نتائج التحقق — v1.7.0-rc.1

## الفحوص المنفذة في إعداد هذه الحزمة

| الفحص | النتيجة |
|---|---|
| سلامة أرشيف المصدر السابق | PASS؛ أمكن قراءة وفك ضغط الملفات |
| `node scripts/test-label-geometry.mjs` | PASS؛ 9 مقاسات صحيحة، 99 عنصرًا مولدًا، و5 مقاسات غير صحيحة مرفوضة |
| `node scripts/verify-release.mjs` | BLOCKED؛ يتطلب `package-lock.json` وهو غير موجود |
| إنشاء lockfile | BLOCKED؛ انتهت محاولة npm بسبب تعذر الوصول إلى npm registry |
| `npm ci` | NOT RUN؛ لا يوجد lockfile صالح |
| `npm run typecheck` / `npm run lint` | NOT VERIFIED؛ لم تثبت بيئة الاعتماديات |
| `npm run build` | NOT VERIFIED |
| PostgreSQL / RLS / RPC end-to-end | NOT RUN |
| طباعة Zebra ZD220 الفعلية | NOT RUN |

## حدود الإثبات

نجاح اختبار هندسة الملصقات لا يثبت نجاح التطبيق كاملًا. لا يجوز وصف البناء أو فحص TypeScript أو migrations أو صلاحيات الأدوار بأنها ناجحة.

ملفات SQL في `supabase/proposed-migrations/` مراجعة فقط، ولم تُنفذ على Supabase. فحوص قاعدة البيانات التي أرسلها مالك المشروع سابقًا أشارت إلى عدم وجود مخطط التطبيق داخل `public` وقت الفحص؛ يجب إعادة الفحص قبل أي تغيير مستقبلي.

## شروط إغلاق مانع الإصدار

1. في بيئة إنترنت متصلة: `npm install --package-lock-only` ثم مراجعة `package-lock.json` الناتج والتأكد من تطابقه مع `package.json`.
2. تشغيل `npm ci` من نسخة نظيفة.
3. تشغيل `npm run verify:release` و`npm run test:labels` و`npm run typecheck` و`npm run build` وتسجيل النتائج الفعلية.
4. اختبار SQL على Supabase Sandbox مستقل، مع اختبار RLS لكل دور وحالات الرفض.
5. اختبار الطباعة الفعلية على الطابعة المستهدفة.

**قرار الإصدار:** RC1 حزمة مراجعة قابلة للرفع للفحص، وليست جاهزة للنشر أو التشغيل الإنتاجي.
