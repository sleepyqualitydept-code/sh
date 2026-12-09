# تدقيق إصدار Sleepee 2.3.0-industrial-planning-candidate.2

**التصنيف:** Source Candidate / غير معتمد Production.

## التغيير الذي تمت إضافته
تم إنشاء واجهة تخطيط إنتاج مرئية موجهة للموارد الصناعية. تعرض جدول Gantt أسبوعيًا حسب الماكينة، فتحات الجدولة المخزنة، حالات الجدولة، ساعات الماكينات المحجوزة، أنماط الورديات والتوقفات المسجلة، قائمة الخطة غير المجدولة، كشف التداخل الزمني بين الفتحات غير المكتملة، وسجل للاستثناءات يتضمن الفتحات المحجوبة والماكينات غير النشطة. لا توجد سجلات تخطيط افتراضية.

## البنية البرمجية الجديدة
- `src/api/productionPlanningBoardApi.ts`: قراءة مستقلة ذات Pagination لخطط الإنتاج وخطوطها والماكينات وفتحات الجدولة والورديات والتوقفات.
- `src/components/ProductionPlanningWorkspace.tsx`: واجهة RTL/English لتخطيط الموارد مع Gantt وBacklog وفلاتر.
- `src/components/ProductionView.tsx`: تحويل صفحة `/production/planning` إلى واجهة التخطيط الجديدة.
- `src/index.css`: design tokens وGantt layout متجاوب.
- `scripts/test-production-planning-workspace.mjs`: اختبار 28 assertion لعقود القراءة والتصميم وحدود الكتابة.
- `scripts/test-production-schedule-audit.mjs`: 8 assertions على منطق التعارض الحقيقي، واستبعاد الفتحات المكتملة والملغاة.

## نتائج التحقق الفعلية في حاوية التجهيز
- `npm run verify:all`: 64/64 PASS.
- `node scripts/test-production-planning-workspace.mjs`: 28 assertions PASS.
- `node scripts/test-source-syntax.mjs`: 76 ملفًا، 0 syntax errors، باستخدام TypeScript 5.8.3 العام مع `--noCheck`. هذا فحص صياغة وليس فحص أنواع دلالي.
- `npm run verify:release`: PASS.
- `npm run test:migration-pairing`: 38/38 PASS.
- `npm run audit:source-staging`: `STRUCTURE_VALID_SOURCE_APPROVAL_BLOCKED`، أي بنية الملفات سليمة لكن قرارات بيانات المصنع لم تعتمد بعد.

## فحوص لم تثبت
- `npm run typecheck`: فشل التشغيل المحلي بسبب عدم وجود `vite/client` بعد تعذر إكمال `npm ci`. لا نستنتج من ذلك وجود أخطاء نوعية في جميع ملفات المصدر، ولا ندعي نجاح TypeScript build.
- `npm run build`: لم يعمل لأن executable `vite` غير موجود محليًا بعد تعذر تثبيت الاعتماديات.
- لم يتم تشغيل التطبيق في المتصفح أو تصوير واجهة فعلية؛ لذلك لا يوجد اعتماد بصري/E2E.
- لم يتم الاتصال بـSupabase live؛ لا توجد شهادة Auth/RLS/Storage/Realtime.

## حدود تخطيط الإنتاج
- Gantt يعرض صفوف `production_schedule_slots` فقط.
- لا يحسب الطاقة الفعلية من الوردية أو التوقفات أو معدلات القدرة. ساعات الماكينات هي مدة الفتحات المخزنة وليست ساعات فعلية للحضور.
- القائمة غير المجدولة تعني فقط أن plan line لا ترتبط بأي slot محفوظ؛ لا تحسب الكمية المتبقية عبر العمليات لتجنب جمع كميات المراحل المختلفة مرتين.
- التعديل/السحب/الإفلات غير متاح؛ لا يوجد في المصدر عقد write RPC ذري ومدقق لإعادة الجدولة.

## بوابات Production المتبقية
1. اكتمال `npm ci` من lockfile على بيئة CI، ثم typecheck وVite production build ناجحان.
2. جرد schema حي من Supabase المستهدف ومطابقته مع ملفات SQL، مع Backup/Restore مثبت.
3. تحديد migrations المطلوبة فعليًا وإنتاج حزمة تنفيذ واحدة مبنية على الفرق، ثم staging rehearsal وVerifier وRollback.
4. RPC ذري للجدولة وفحص machine capability وshift/downtime/overlap/capacity/RLS/audit.
5. اعتماد مصادر BOM/Routing/المواد/المقاسات/الأبعاد/زمن التشغيل.
6. Browser E2E لجميع الأدوار، بما في ذلك الإنتاج والجودة والتسلسل والطباعة والضمان والاستبدال وخدمة العملاء.
7. اختبار الطابعة الفعلية ونسخ احتياطي واستعادة.

**القرار:** هذا التحديث يحسن شاشة التخطيط ويجعلها مرئية ومصدرية، لكنه ليس إصدار Production ولا يبرر تشغيل SQL.
