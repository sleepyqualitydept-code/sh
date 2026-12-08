# المرحلة الثانية — مراجعة Supabase وStaging

**خط الأساس:** SLEEPEE v2.2.1 Candidate  
**النطاق الحالي:** مراجعة ثابتة لحزمة SQL وتجهيز فحص قاعدة Staging للقراءة فقط.  
**قاعدة الإنتاج:** لم يتم الاتصال بها أو تعديلها.

## النتائج المنفذة داخل بيئة العمل

| الفحص | النتيجة | الدليل/الحدود |
|---|---|---|
| ملفات Migration | 37 ملفًا | `supabase/proposed-migrations` |
| ملفات Verification | 37 ملفًا | `supabase/verification` |
| مطابقة الأرقام Migration/Verification | PASS 37/37 | `node scripts/test-migration-pairing.mjs` |
| Release structure/contracts | PASS | `node scripts/verify-release.mjs` |
| الاختبارات المحلية | PASS 57/57 | `node scripts/verify-all.mjs` |
| Preflight SQL منفصل | 27 ملفًا | التغطية ليست ملفًا منفصلًا لكل Migration؛ راجع مصفوفة الملفات |
| PostgreSQL parser/execution | NOT RUN | لا يوجد `psql` أو خادم PostgreSQL متاح في بيئة التدقيق |
| Supabase Staging connection | BLOCKED | لا توجد بيانات مشروع Staging أو جلسة مصرح بها في هذه المحادثة |
| RLS/Auth/Storage/Realtime live tests | NOT RUN | تتطلب Staging فعليًا ومستخدمين/أدوار اختبار |

## ملاحظات المراجعة

1. كل ملفات SQL المقترحة تحمل وسم `REVIEW_ONLY`؛ وجودها في الأرشيف لا يعني تطبيقها.
2. توجد ملفات تحقق مقابلة لكل Migration من 001 إلى 037، لكن ملفات Preflight المستقلة عددها 25 ملف SQL وليست موجودة لكل Migration. بعض ملفات التأسيس تعتمد على تحقق سابق/مراجعة بنية، ولذلك لا يجوز الادعاء بأن لكل Migration بوابة Preflight مستقلة.
3. ظهرت أوامر `DROP POLICY IF EXISTS` في بعض migrations. هذه ليست إسقاط جداول، لكنها تغيّر سياسات قائمة ويجب مقارنة تعريف السياسة الحالية قبل التطبيق.
4. ظهرت عمليات `DELETE` داخل أجسام بعض RPCs في migrations. يجب مراجعة سياق المعاملة وشروط التفويض والأقفال قبل اعتمادها؛ لا تُعامل هذه الأسطر كأوامر تنظيف مستقلة.
5. Migration 037 تحتوي فحصًا مسبقًا لوجود الجداول الأساسية وبعض الكائنات، ثم تغييرات على defaults وconstraints وtriggers ولقطات هندسية. يلزم اختبارها على PostgreSQL مطابق لإصدار Supabase قبل أي نشر.
6. لا يمكن إثبات سلامة SQL أو سلوك RLS بمجرد نجاح فحوص Node المحلية أو مطابقة أسماء الملفات.

## ملف الجرد الآمن

`supabase/operations/PHASE2_STAGING_INVENTORY_READ_ONLY.sql`

هذا الملف ينفذ استعلامات كتالوج للقراءة فقط عن إصدار PostgreSQL، الامتدادات، الجداول والأعمدة، RLS policies، الدوال، triggers، Storage buckets، Realtime publications وسجل migrations. لا ينفذ DDL أو DML.

**ملاحظة:** إذا لم يوجد جدول `supabase_migrations.schema_migrations` في المشروع، فإن الاستعلام الأخير سيُظهر خطأ relation غير موجود؛ عندها يُتجاوز هذا الاستعلام فقط وتُرسل بقية النتائج. لا تنشئ الجدول يدويًا.

## بوابة السماح بالتطبيق

لا يُسمح بتطبيق أي Migration حتى تتحقق جميع الشروط التالية:

- مشروع Staging منفصل عن Production ومحدد بوضوح.
- نسخة احتياطية قابلة للاستعادة.
- جرد schema الحالي ومقارنته بالافتراضات التي تستخدمها migrations.
- مراجعة SQL على PostgreSQL فعلي، بما فيها Migration 037.
- تشغيل preflight المتاح ومراجعة verifier المقابل.
- تطبيق Migration واحدة في كل مرة، ثم التحقق منها قبل الانتقال للي تليها.
- عدم وجود اختلاف غير مفسر أو فشل في RLS/Auth/Storage/Realtime.

## الحالة

`PHASE 2 — STATIC PACKAGE REVIEW COMPLETE / LIVE STAGING EXECUTION BLOCKED`

لم تُطبق أي Migration. لم يحدث أي اتصال أو تعديل بقاعدة Supabase الحية أو الإنتاجية.
