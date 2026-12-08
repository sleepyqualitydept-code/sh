# دليل تحديث Sleepee على المستودع الحالي وSupabase وGoogle AI Studio

## مكونات الحزمة الموحدة
- المشروع الحالي المبني على React + TypeScript + Vite + Supabase.
- مرجع SSoT الأصلي محفوظ دون تعديل.
- Migration 005: تأسيس بيانات الهندسة والتخطيط والمواد والمخازن والمشتريات والمحاكاة.
- Migration 006: محركات RPC الأولية لحساب MRP وترحيل GRN وفك حجز الخامات؛ تعتمد على 005.
- ملفات Verification منفصلة للمراحل 005 و006، ودليل Preflight/التراجع.
- مركز واجهة أولي لتخطيط المواد وسلسلة الإمداد، متصل ببيانات Supabase ولا يستخدم بيانات تجريبية.

**التصنيف الحالي:** مرشح تكامل وليس إصدار Production. فحص المصدر PASS، لكن npm ci انتهى بمهلة ولم يتم التحقق من typecheck/build أو قاعدة Supabase الحية. التفاصيل في `docs/quality/FINAL_RELEASE_STATUS_AR.md`.

## تحديث GitHub الحالي
1. خذ نسخة احتياطية من المستودع الحالي.
2. فك ZIP النهائي، ثم استبدل ملفات المشروع في المستودع الحالي نفسه مع الحفاظ على `.git` وعدم حذف إعدادات المستودع.
3. ارفع التعديلات إلى الفرع الحالي المستخدم مع Google AI Studio؛ لا تنشئ مستودعًا أو فرعًا منفصلًا.
4. لا ترفع `.env` أو مفاتيح Supabase أو `node_modules` أو `dist`.
5. انتظر GitHub Actions. يجب نجاح `npm ci` و`verify:release` و`test:labels` و`typecheck` و`build` قبل اعتبار المصدر صالحًا للمزامنة التشغيلية.

## مزامنة Google AI Studio الحالي
بعد نجاح CI، افتح مشروع AI Studio المرتبط بالمستودع الحالي، راجع حالة المزامنة، ثم اسحب التعديلات من GitHub. لا تنشئ مشروعًا جديدًا ولا تستخدم Import جديدًا. راجع قائمة الملفات المتغيرة قبل اعتماد المزامنة، ثم شغّل Preview وافحص Console وBuild.

## ملفات SQL — لا تنفذها على Production مباشرة
ملفات SQL المعنية:
- `supabase/proposed-migrations/20261207_005_supply_chain_planning_simulation_v1_8_REVIEW_ONLY.sql`
- `supabase/proposed-migrations/20261207_006_sleepee_operational_engines_v1_8_REVIEW_ONLY.sql`
- `supabase/verification/20261207_005_supply_chain_planning_simulation_verify_v1_8_REVIEW_ONLY.sql`
- `supabase/verification/20261207_006_sleepee_operational_engines_verify_v1_8_REVIEW_ONLY.sql`
- `supabase/operations/20261207_V18_PREFLIGHT_READ_ONLY.sql`
- `supabase/operations/20261207_006_ROLLBACK_FUNCTIONS_ONLY_REVIEW_ONLY.sql`
- `supabase/operations/V1_8_PREFLIGHT_AND_ROLLBACK_AR.md`

التنفيذ يكون كملفات SQL كاملة عبر Supabase SQL Editor، وليس أوامر CLI متفرقة أو ترقيعات يدوية. الترتيب الإلزامي:
1. على نسخة Staging مطابقة، افحص المخطط ونتائج Verification السابقة أولًا.
2. راجع Preflight في 005. إذا ظهرت كائنات 005 موجودة جزئيًا أو تعارضات، توقف ولا تعاود التنفيذ.
3. بعد موافقة مراجعة المخطط، نفّذ ملف 005 كاملًا على Staging.
4. شغّل Verification 005 وتحقق من RLS والسياسات وStorage.
5. نفّذ ملف 006 كاملًا فقط بعد نجاح 005.
6. شغّل Verification 006 واختبر MRP وGRN وفك الحجز بحالات حقيقية مضبوطة على Staging.
7. بعد نجاح الاختبارات ومراجعة النسخة الاحتياطية والموافقة الصريحة، تُحدد نافذة تنفيذ Production.

لا تعِد تشغيل migrations السابقة 001–004 أو أي ترحيلات سابقة أكد المالك تنفيذها. 005 و006 إضافتان جديدتان في هذه الحزمة وليستا إعادة تشغيل للمراحل القديمة.

## حدود لا تتجاوزها
- لا يوجد Seed خامات أو BOM أو Routing أو أزمنة أو طبقات؛ ملفات المصنع المصدرية غير مرفقة بالحزمة.
- لا يُنشأ PO تلقائيًا من اقتراح MRP.
- لا تُرحّل كمية GRN المرفوضة إلى المخزون.
- لا يُسجل Serial كمنتج مكتمل ولا طلب طباعة كطباعة ناجحة.
- لا تُعتمد الطباعة المادية أو صلاحيات قاعدة Supabase الحية قبل الاختبار الفعلي.
