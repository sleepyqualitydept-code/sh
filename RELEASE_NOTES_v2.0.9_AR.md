# Sleepee v2.0.9 — تدقيق جاهزية الإصدار

## ما تغير
- توحيد رقم الإصدار في package.json وpackage-lock.json وmetadata.json وRelease Manifest.
- إصلاح عنوان صفحة البدء الذي كان يشير إلى v2.0.7 رغم أن الحزمة تحمل v2.0.8.
- إضافة تقرير تدقيق شامل يفرق بين نتائج الاختبارات المحلية والبوابات التي لا يمكن إثباتها دون بيئة Staging/Production.
- إضافة سجل صريح للثغرات والفجوات المتبقية ومعايير إغلاقها.
- لم تُغيّر بيانات المصنع أو تُنشأ موافقات هندسية افتراضية.

## الأدلة
- `npm run verify:all`: 47/47 PASS.
- `node scripts/verify-release.mjs`: PASS.
- `node scripts/test-migration-pairing.mjs`: 33/33 PASS.
- `node scripts/test-source-syntax.mjs`: 66 ملفًا، 0 أخطاء Syntax.
- `npm ci`: انتهى بمهلة في بيئة التدقيق.
- TypeScript وVite Build: غير متحققين؛ نسخة node_modules المستخرجة غير مكتملة وتفتقد vite/client.

## حالة الإصدار
Candidate فقط. لا يعلن هذا الإصدار جاهزية الإنتاج أو نجاح Supabase الحي أو تكامل الأجهزة.
