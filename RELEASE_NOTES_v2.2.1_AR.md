# Sleepee v2.2.1 — Machine / Routing / Engineering Change Candidate

## الإضافات
- شاشة Machine Master لإدارة سجل الماكينات حسب القسم والخط والحالة، مع مرجع مصدر إلزامي قبل التفعيل.
- إدارة قدرات الماكينة وأكواد العمليات ومعدلات الطاقة ومراجعها وتواريخ سريانها.
- تسجيل الورديات وفترات التوقف لكل ماكينة.
- ربط Routing Step بماكينة مسجلة وقدرة تشغيل محددة.
- إدارة الماكينات البديلة والأولوية والبديل المفضل، مع قيد بديل مفضل واحد لكل خطوة.
- حواجز PostgreSQL لتوافق القسم والخط والقدرة ومرجع المصدر عند حفظ خطوة Routing واعتمادها، وإزالة defaults التي قد تخمّن بيانات المصنع.
- Production Version engineering snapshot ثابت يشمل BOM والخامات وRouting والماكينات والقدرات ومعدلات الطاقة والورديات والتوقفات والبدائل وCAD layers.
- بصمة fingerprint للّقطة ووراثتها إلى Production Order Line، مع وسم واضح للقطات القديمة قبل v2.2.1.
- Engineering Change workflow مع سجل أحداث append-only وصلاحيات انتقالات محكومة عبر RPC.
- Migration 037 مع verification وpreflight وخطة تراجع غير مدمرة.
- تحديث مصفوفة المراحل والتوثيق وسجل الاستمرارية.

## نتائج محلية
- verify:all: 57/57 PASS.
- verify:release: PASS.
- source syntax: 73 files / 0 errors.
- migration pairing: 37/37 PASS.
- v2.2.1 engineering controls: 49 assertions PASS.

## حدود معروفة
- npm ci لم يكتمل بسبب تعذر registry (`EAI_AGAIN`)، لذلك TypeScript وVite Build غير متحققين.
- Migration 037 وجميع migrations الأخرى REVIEW_ONLY ولم تطبق على Supabase.
- RLS/Auth/Storage/Realtime والاختبارات الحية والطباعة الفعلية غير متحققة.
- 393 قرار مراجعة لبيانات المصنع لم تُحسم؛ لا توجد معدلات ماكينة أو أزمنة أو ورديات فعلية مزروعة بالتخمين.
- هذه Candidate وليست Production Ready.
