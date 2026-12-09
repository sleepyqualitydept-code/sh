# تقرير مراجعة إصدار Sleepee 2.2.3-auth-core-readiness.2

**الحالة:** SOURCE CANDIDATE / NOT PRODUCTION CERTIFIED

## ملخص تنفيذي
هذا الإصدار يعالج عيوب بوابة التحقق التي ظهرت في GitHub Actions على commit الإصدار السابق، ويصلح شارة الإصدار المرئية، ويفصل منطق هندسة الملصقات عن Supabase، ويوثق قاعدة تجميد مخطط قاعدة البيانات. لا يغير مخطط Supabase أو قواعد الأعمال أو بيانات المصنع.

## نتيجة مراجعة GitHub Actions للإصدار السابق
الـcommit السابق `ed2bff339f95ae3458df7cd41415701ee1857057` شغّل `npm ci` و`npm audit` بنجاح، ثم فشل `verify:all` بنتيجة 59/61. كان الفشل في `scripts/test-label-geometry.mjs` و`scripts/test-source-syntax.mjs` لأنهما استخدما `ts.ScriptTarget` من Compiler API غير المتوفر في TypeScript 7. نتيجة ذلك تخطى workflow القديم TypeScript typecheck وVite build.

## إصلاحات الإصدار الحالي
1. `src/utils/labelGeometry.ts`: نقل قواعد هندسة الملصقات النقية بعيدًا عن Supabase API.
2. `scripts/test-label-geometry.mjs`: اختبار مستقل باستخدام Node TypeScript type stripping.
3. `scripts/test-source-syntax.mjs`: استخدام TypeScript CLI بخيار `--noCheck` وفحص صياغة فقط.
4. `src/components/Sidebar.tsx`: استبدال النص الثابت `v2.1.5 RC` برقم الإصدار المركزي المحقون من Vite.
5. `scripts/test-operational-guardrails.mjs` و`test-version-consistency.mjs`: تحديث اختبارات شارة الإصدار.
6. `.github/workflows/quality.yml`: استمرار خطوات source audit وtypecheck وVite build بعد أي فشل سابق، شرط نجاح تثبيت الاعتماديات.
7. إضافة `SLEEPEE_DATABASE_SCHEMA_FREEZE_AND_SINGLE_MIGRATION_AR.md` واستعلام جرد PostgreSQL read-only.

## نتائج الاختبارات المعاد تشغيلها محليًا
| الاختبار | النتيجة | حدود الإثبات |
|---|---|---|
| `node scripts/verify-all.mjs` | 62/62 PASS | Regression/contract tests محلية؛ ليست E2E |
| `node scripts/test-source-syntax.mjs` | 74 ملفًا / 0 Syntax Errors | TypeScript 5.8.3 عالمي مع `--noCheck`؛ لا يثبت semantic types |
| `npm run test:labels` | PASS | هندسة الملصقات النقية دون Supabase |
| `node scripts/verify-release.mjs` | PASS | Release/source assertions |
| `node scripts/test-migration-pairing.mjs` | 38/38 PASS | وجود ملفات verify المقابلة لـ001–038 فقط |
| `node scripts/test-core-table-check-auth.mjs` | 23 assertions PASS | اختبارات محلية دون اتصال حي |
| `node scripts/test-version-consistency.mjs` | 8 assertions PASS | package/lock/metadata/Vite/App/Sidebar/manifest |
| `node scripts/test-release-schema-inventory-read-only.mjs` | 10 assertions PASS | يثبت أن استعلام الجرد محصور في معاملة READ ONLY ويشمل public/storage |
| `npm run audit:source-staging` | STRUCTURE_VALID_SOURCE_APPROVAL_BLOCKED | يفحص ملفات المصدر ولا يعتمد بيانات المصنع |

## TypeScript typecheck وVite build
تم تنفيذ الأوامر في بيئة الإعداد الحالية: `npm run typecheck` فشل برسالة غياب `vite/client` لأن اعتماديات المشروع غير مثبتة في هذه البيئة، و`npm run build` فشل لأن أمر `vite` غير موجود. لذلك لا يجوز تسجيل TypeScript semantic typecheck أو Vite production build على أنهما ناجحان.

GitHub Actions للـcommit السابق نجح في `npm ci`، لكنه تخطى typecheck/build بعد توقف `verify:all`. تم تعديل workflow ليجريهما بشكل مستقل بعد نجاح التثبيت. ما زال يلزم تشغيل workflow على هذا الإصدار بعد رفعه للتحقق الفعلي من الخطوتين.

## نتائج مراجعة بيانات المصنع
آخر فحص لمصادر Staging في هذه الحزمة أظهر:
- 251 خامة في المصدر، منها 7 أوصاف عربية غير محسومة.
- 1,260 صف BOM؛ 301 صف لا يملك ربط SAP فريدًا، و4 صفوف بكميات سالبة تحتاج قرارًا هندسيًا.
- 41 صف مراجعة موديل؛ 37 حالة BOM و40 حالة Routing ما زالت مفتوحة.
- 43 صف زمن تشغيل؛ صفان غير مسندين لموديل ولا يجوز توزيعهما افتراضيًا.
- الكود القديم `RM-1210-1` مكرر.
- 23 مواصفة طبقات و272 وصف قسم إنشاء تحتاج اعتماد مصدرها قبل تحويلها إلى Master Data.

لا تُستورد هذه البيانات إلى الجداول التشغيلية قبل تسوية هذه القرارات.

## Migration واحدة وتجميد Schema
تعديلات الشكل لا تحتاج Migration إذا بقيت الجداول والأعمدة والعلاقات وRPC وRLS وStorage وRealtime كما هي. أضيفت سياسة مكتوبة توضح هذا الحد الفاصل.

لا توجد Migration تنفيذية موحدة في هذه الحزمة لأن الحالة الحية لقاعدة Supabase غير متاحة. ملفات 001–038 مقترحات Review Only، و039 محجوز بسبب إعادة كتابة ديناميكية عامة لدوال SECURITY DEFINER. يوجد الآن استعلام JSON للقراءة فقط يجرد الجداول والأعمدة والقيود والفهارس والسياسات والمشغلات والدوال والتواقيع والمالكين وACLs والـViews والأنواع والـExtensions وRealtime وStorage buckets. يجب تشغيله على المشروع المستهدف ثم إعداد ترقية واحدة من الفرق الفعلي، واختبارها في Staging بعد Backup/Restore.

## عناصر خارج التحقق
- اتصال Supabase الحي وRLS/Auth/Storage/Realtime.
- Staging E2E بمستخدمين حقيقيين وأدوار مختلفة.
- Backup/Restore.
- Browser Print والطابعة Zebra الفعلية.
- موافقات بيانات BOM/Routing والخامات والأبعاد والأزمنة.
- حسم تعارض النطاق بين SSoT وبعض وحدات Supply Chain/Procurement/Warehouse الحالية.
- قرارات سياسة الاستبدال والتعويض ونقل الضمان وبعض تفاصيل بوابة العميل العامة.

## الحكم
تم إصلاح عيبين مؤكدين في اختبارات CI وشارة الإصدار، ونجحت 62/62 اختبارات محلية في هذه البيئة. لكن TypeScript typecheck وVite build لم يثبتا، ولم تُختبر قاعدة Supabase الحية. لذلك هذه نسخة مرشحة للمراجعة وإعادة التحقق، وليست نسخة متكاملة معتمدة أو Production-ready.
