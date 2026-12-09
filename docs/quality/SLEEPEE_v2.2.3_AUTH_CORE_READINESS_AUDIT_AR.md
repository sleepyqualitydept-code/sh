# تقرير تدقيق Sleepee v2.2.3 — Auth / Core Table Readiness

**خط الأساس:** `2.2.2-security-hardening-candidate`  
**الإصدار:** `2.2.3-auth-core-readiness.1`  
**التصنيف:** SOURCE CANDIDATE / NOT PRODUCTION CERTIFIED

## 1. النطاق

المعالجة تستهدف عيب ترتيب Auth/Core Table Check الموثق في حزمة الاستمرارية بتاريخ 2026-12-09. تمت مراجعة المصدر الفعلي بدل اعتبار تقارير الأدوات السابقة دليلًا على أن التغييرات موجودة. في خط الأساس `AuthContext.tsx` كان الفحص الصحي يسبق `getSession()`.

## 2. الإصلاحات المصدرية

- `src/context/AuthContext.tsx`: استعادة الجلسة أولًا، ثم قراءة `profiles` و`user_roles`، ثم فحص الجداول الستة للأدوار المعينة. تُزال حالة DB Health عند تسجيل الخروج. الحساب غير المعيّن لا يجري فحصًا يخلط رفض RLS مع غياب الجداول.
- `src/services/databaseHealthCheck.ts`: لا تبدأ فحوص الجداول إلا بعد وجود جلسة ذات access token.
- `src/utils/coreTableHealth.js`: فحوص متوازية لا تعيد صفوف بيانات، مع تصنيف واضح لأخطاء الوصول.
- `src/App.tsx`: شاشة فشل الوصول لا تسبق شاشة الدخول للمستخدم غير المسجل؛ تظهر فقط عند وجود جلسة وفشل فحص النواة، وتوفر تسجيل الخروج. تُمسح بيانات مساحة العمل في الذاكرة عند تغير المستخدم.
- `src/components/DatabaseNotDeployedScreen.tsx` و`DatabaseStatusView.tsx`: عرض معنى الفشل بدل إظهار كل الحالات كأن الجدول مفقود.
- `src/components/MasterDataView.tsx`: إزالة الإشارة إلى ملف Seed غير موجود، ومنع اعتبار غياب Master Data دعوة لإنشاء بيانات غير معتمدة.
- `src/components/PublicPortalView.tsx`: إضافة مسار رجوع إلى تطبيق الإدارة؛ لا يتجاوز Auth لأن الصفحة الرئيسية تعيد تطبيق بوابة الدخول والصلاحيات.
- `vite.config.ts`, `src/vite-env.d.ts`, `src/App.tsx`: الإصدار المعروض مشتق من `package.json`.
- `scripts/test-core-table-check-auth.mjs` و`test-version-consistency.mjs`: عقود تحقق مركزة.
- `supabase/hold/`: عزل 039 الديناميكي بامتداد غير تنفيذي مع سبب الحجز.

## 3. نتائج الفحوص المحلية التي أُعيد تشغيلها

| الفحص | النتيجة | ماذا يثبت |
|---|---|---|
| `node scripts/verify-all.mjs` | **61/61 PASS** | مجموعة الاختبارات المحلية والعقود الموجودة في المشروع |
| `node scripts/test-source-syntax.mjs` | **PASS** — 73 ملفًا، 0 syntax errors | قدرة TypeScript 5.8.3 العالمي على تحليل/ترجمة ملفات المصدر syntactically فقط |
| `node scripts/verify-release.mjs` | **PASS** | حواجز المصدر وعقود الإصدار كما هي معرفة في السكربت |
| `node scripts/test-migration-pairing.mjs` | **PASS** — 38 migration / 38 verifier | تطابق أرقام 001–038 مع ملفات التحقق المحلية |
| `node scripts/test-core-table-check-auth.mjs` | **PASS** — 23 assertions | محاكاة محلية لتصنيف الاستجابات وعقود ترتيب Auth؛ لا يتصل بـSupabase |
| `node scripts/test-version-consistency.mjs` | **PASS** — 6 assertions | تطابق package/lock/metadata وحقن الإصدار |
| `node scripts/test-public-portal-navigation.mjs` | **PASS** — 5 assertions |
| `npm run typecheck` | **NOT VERIFIED** | لم تتوفر اعتماديات npm؛ compiler العام اشتكى من غياب `vite/client` |
| `npm run build` | **NOT VERIFIED** | اعتماديات Vite لم تكن مثبتة |
| `npm audit` | **NOT RUN** | يتطلب تنزيل/توفر حزم الاعتماديات وبيانات تدقيق حديثة |

سجلات الفحوص الأصلية محفوظة داخل `continuity/evidence/`.

## 4. مصفوفة Auth / Database

| البند | النتيجة | الدليل |
|---|---|---|
| Session restoration قبل فحص الجداول | PASS — source contract | `src/context/AuthContext.tsx`, `src/services/databaseHealthCheck.ts` |
| منع فحص الجداول المحمية قبل Auth | PASS — source contract | `databaseHealthCheck.ts` |
| عدم خلط RLS denied مع not found | PASS — local contract + source | `src/utils/coreTableHealth.js` |
| عدم إجراء فحص الجداول الستة لحساب بلا دور | PASS — source contract | `AuthContext.tsx` |
| استعادة الوصول عبر sign-out من شاشة DB | PASS — source contract | `App.tsx`, `DatabaseNotDeployedScreen.tsx` |
| مسح بيانات مساحة العمل عند تغير المستخدم | PASS — source contract | `App.tsx` |
| تطابق الإصدار | PASS — source contract | `package.json`, `vite.config.ts`, `App.tsx`, `metadata.json`, `package-lock.json` |
| Live Supabase Auth/RLS | NOT VERIFIED | لا توجد جلسة اتصال أو مشروع Staging حي في بيئة الحزمة |
| Storage/Realtime | NOT VERIFIED | لم يتم الاتصال بالمشروع الحي |
| Full TypeScript typecheck/build | NOT VERIFIED | الاعتماديات غير مثبتة |
| E2E | NOT VERIFIED | لا توجد بيئة Staging ومستخدمون فعليون للاختبار |

## 5. قاعدة البيانات وMigrations

- ملفات `001–038` في `supabase/proposed-migrations/` تبقى `REVIEW_ONLY`. نجاح pairing يعني أن ملفات التحقق مرقمة وموجودة، ولا يعني أن أي ملف طُبق على Supabase.
- `039` منفصل في `supabase/hold/20261209_039_dynamic_security_fix_UNRECONCILED.sql.review-only`. سبب الحجز: يعيد كتابة تعريفات دوال `SECURITY DEFINER` باستخدام Regex عام يشمل دوال `public`؛ هذا النطاق واسع وقد يغير دوال غير مقصودة. لا يُشغّل على Production ولا ينقل إلى `supabase/migrations/`.
- ملف preflight في `supabase/operations/` للقراءة فقط، وليس تصريحًا للتعديل.
- لا توجد أدلة حيّة كافية لتصنيف كل Migration حسب ما هو مطبق أو جزئي أو متعارض في المشروع الفعلي.
- لا تحتوي هذه الحزمة على Migration نهائية موحدة؛ إنشاء مثل هذه الحزمة قبل جرد القاعدة الحية سيكون تخمينًا وقد يعيد إنشاء أو تعديل عناصر موجودة.

## 6. بيانات المصنع ونطاق العمل

- بيانات الخامات/BOM/Routing/الأبعاد وأزمنة الأقسام والماكينات لا تُخترع.
- يظل Seed التشغيلي المشار إليه في فحوص الجودة محجوبًا حتى اعتماد الأسماء العربية وأكواد BOM والبيانات الهندسية من المصدر.
- توجد ملاحظة تعارض نطاق: المشروع البرمجي الحالي يحتوي بالفعل على وحدات Procurement/PR/PO/GRN وWarehouse/Inventory/Supply Chain، بينما المرجع الرسمي يستبعد Purchasing وWarehouse ERP. لم يتم حذف هذه الوظائف في هذا الإصدار لتجنب حذف واسع دون اعتماد؛ التفاصيل في `SLEEPEE_SOURCE_SCOPE_COMPLIANCE_AR.md`.

## 7. فجوة بوابة الضمان العامة

- واجهة المصدر الحالية تسمح بالبحث برقم السيريال، والمسح بالكاميرا، ورفع صورة رمز، والإدخال الصوتي.
- زر العودة إلى التطبيق أُضيف، مع بقاء بوابة الضمان العامة خارج `AuthProvider`.
- البحث العام ببيانات العميل (الاسم/الهاتف) غير موجود في API الحالية؛ المصدر العام يستدعي `public_verify_warranty(serial)` فقط. لم تتم إضافة قراءة مباشرة من جدول `customers` حتى لا تُكشف بيانات شخصية. يلزم تصميم RPC محدد يعيد بيانات المنتج والضمان فقط، مع مطابقة آمنة وضوابط rate limiting ومراجعة أمنية، قبل تفعيل هذا المسار.

## 8. الحكم النهائي

**PARTIALLY VERIFIED SOURCE CANDIDATE.** تم إصلاح مسار Auth/Core check على مستوى المصدر واجتياز مجموعة الفحوص المحلية المتاحة. لا يصح وصف الإصدار بأنه Production-ready أو Full Business Acceptance؛ لا يزال typecheck/build والاتصال الحي واختبارات E2E والطباعة والنسخ الاحتياطي ومطابقة Migrations مع القاعدة الحية غير مثبتة.
