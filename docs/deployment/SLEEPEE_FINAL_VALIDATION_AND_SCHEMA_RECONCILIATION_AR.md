# Sleepee — دورة التحقق النهائية وجرد قاعدة البيانات

## الغرض
هذا الإجراء مصمم لتشغيل فحوص المصدر دفعة واحدة بعد اكتمال إعادة التصميم. لا تشغّل الاختبارات القديمة واحدة واحدة ولا تنفذ SQL مقترحًا قبل استكمال هذا المسار.

## المرحلة 1 و2 — دورة قبول واحدة من أمر واحد
المتطلبات: Node.js `22.12+` وnpm `10+`. من جذر المشروع نفّذ الأمر التالي فقط:

```bash
npm run release:acceptance
```

يقوم الأمر بتثبيت الاعتماديات باستخدام `npm ci` وملف `package-lock.json` كما هو، ثم ينفذ بالتتابع TypeScript semantic typecheck وVite production build ومجموعة regression/contract كاملة. يتوقف عند أول فشل. لا تستخدم `npm install` لتغيير إصدارات الاعتماديات أثناء دورة القبول.

ينفذ الأمر بالتتابع بعد نجاح التثبيت:
1. `npm run typecheck` — فحص TypeScript الدلالي الكامل.
2. `npm run build` — إنشاء Vite Production build.
3. `npm run verify:all` — مجموعة الاختبارات التراجعية وعقود الوظائف والأمان والتخطيط والبيانات والمخطط.

النتائج تحفظ في:
- `artifacts/final-validation/01-typecheck.log`
- `artifacts/final-validation/02-build.log`
- `artifacts/final-validation/03-verify:all.log`
- `artifacts/final-validation/final-validation.json` و`acceptance-entry.json`

لا تعتبر فشل أمر سابق ناجحًا بسبب نجاح أمر لاحق. يجب أن تكون حالة الخطوات الثلاث PASS.

## المرحلة 3 — جرد Supabase الحي (قراءة فقط)

1. افتح SQL Editor في **مشروع Supabase المقصود لتشغيل Sleepee**، وتحقق من اسم المشروع قبل التنفيذ.
2. افتح الملف:
   `supabase/operations/release-freeze/SLEEPEE_RELEASE_SCHEMA_INVENTORY_READ_ONLY.sql`
3. نفّذ الاستعلام كما هو دون إضافة DDL أو DML.
4. يجب أن يعرض صفًا واحدًا وحقل JSON باسم `sleepee_schema_inventory`.
5. صدّر أو انسخ محتوى JSON كاملًا، بما يشمل تعريفات الدوال والسياسات والصلاحيات والقيود والفهارس والـtriggers والـviews وRealtime وStorage.
6. احتفظ باسم المشروع وتاريخ الجرد ونتيجة الاستعلام. لا ترسل مفاتيح anon أو service_role أو JWT أو كلمات مرور.

هذا الاستعلام يقرأ metadata من PostgreSQL catalogs فقط ويبدأ معاملة `READ ONLY`. لا يقرأ صفوف العملاء أو الإنتاج ولا ينفذ تغييرات دائمة.

## المرحلة 4 — تجهيز Migration موحدة مستهدفة
لا تبدأ إلا بعد تسليم نتيجة الجرد ووجود Backup قابل للتحقق واختبار Restore على Staging.

يجب مقارنة:
- الجداول والأعمدة وأنواعها وNULL/default/identity/generated.
- PK/FK/unique/check constraints والفهارس.
- RLS والسياسات وGRANT/ACL ومالكي الجداول والدوال.
- signatures وbodies و`SECURITY DEFINER` و`search_path` وvolatility/owners للدوال.
- views وtriggers وenums وStorage buckets وRealtime publications.
- سجل migrations الفعلي داخل Supabase إن توفر، لا أسماء الملفات الموجودة محليًا فقط.

الناتج المطلوب Migration واحدة مبنية على الفروقات الفعلية، مع preflight وpostflight verifier وrollback scoped plan، وتبقى غير منفذة حتى مراجعتها والموافقة الصريحة. ملفات 001–038 الحالية لا تُشغل تلقائيًا، و039 المحجوزة لا تشغّل إطلاقًا بصيغتها الحالية.

## مبدأ تجميد المخطط بعد ذلك
تعديلات React/CSS/RTL/التنقل والمكونات الرسومية لا تحتاج Migration ما دامت لا تغير عقود البيانات. أي إضافة عمود أو جدول أو RPC أو RLS أو Storage/Realtime تمر بإصدار schema منفصل ومراجعة، حتى لا تتحول تغييرات UI إلى سلسلة Migrations غير ضرورية.
