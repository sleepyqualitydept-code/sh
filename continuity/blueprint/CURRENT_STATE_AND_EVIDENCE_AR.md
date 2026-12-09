# الوضع الحالي والأدلة — 2026-12-09

## A. مصدر البرنامج
- الإصدار الحالي: `2.4.0-industrial-erp-ui-redesign.1`.
- التقنية ثابتة: React + TypeScript + Vite + Supabase فقط.
- تم تنفيذ إعادة تصميم شاملة بصريًا عبر مساحات العمل، مع Shell موحد ولوحة تشغيل ومركز مراقبة المصنع ومركز تخطيط موارد صناعي، وقواعد تصميم موحدة لبقية الوحدات.
- الصفحة التخطيطية تعرض موارد الماكينات والأقسام وفتحات الجدولة المحفوظة فعليًا في Supabase، وتعرض queue والاستثناءات وتفاصيل الماكينة. ما زالت Read-only عمدًا.
- الإطار يدعم RTL/LTR والوضع الفاتح/الداكن والتنقل المتجاوب، ويحافظ على إخفاء المسارات بحسب أدوار المستخدم.

## B. نطاق التعديل في الإصدار 2.4.0
- App shell وSidebar وDashboard.
- Production Planning Workspace: Gantt، بيانات الأقسام والماكينات والورديات والتوقفات، وقت الحجز، البحث والفلترة، queue والاستثناءات.
- Factory Control Tower: أحداث التنفيذ اليومية المسجلة، حركة الأقسام، العيوب وإعادة التشغيل والإنتاج الجيد المسجل، ومطابقة المواد عبر RPC المتاح.
- تحسين القواعد البصرية لبقية الوحدات دون تغيير منطق الأعمال أو عقود Supabase.
- إضافة اختبار UI contract وإدخاله ضمن `verify:all`.
- إضافة أمر قبول موحد: `npm run release:acceptance`.

## C. دورة القبول الموحدة — لم تُنفذ على v2.4.0 بعد
الأمر الوحيد بعد تجهيز بيئة Node/npm:

```bash
npm run release:acceptance
```

ينفذ `npm ci` ثم TypeScript semantic typecheck ثم Vite production build ثم مجموعة regression/contract بالكامل. يتوقف عند أول فشل. الأدلة في `artifacts/final-validation/`.

**الحالة لهذه النسخة:** NOT RUN. لا توجد نتيجة نجاح TypeScript أو Vite أو regression يمكن نسبتها إلى حزمة 2.4.0 حتى تنفيذ الأمر.

ملفات الأدلة التاريخية داخل `continuity/evidence/` تخص إصدارات أقدم ومحاولات سابقة، وليست تقرير قبول هذا الإصدار.

## D. حالة قاعدة البيانات الحية
لا توجد جلسة اتصال مباشرة بمشروع Supabase المستهدف ضمن تجهيز هذه الحزمة. لا يُستخدم أي جرد تاريخي كبديل للجرد الحالي.

## E. حالة SQL
- `supabase/proposed-migrations/`: الملفات 001–038 review-only.
- `supabase/verification/`: ملفات تحقق مقابلة؛ pairing لا يثبت تطبيق migrations على Supabase.
- `supabase/hold/20261209_039_dynamic_security_fix_UNRECONCILED.sql.review-only`: محجوز وغير قابل للتشغيل.
- `supabase/operations/release-freeze/SLEEPEE_RELEASE_SCHEMA_INVENTORY_READ_ONLY.sql`: جرد catalog للقراءة فقط وإرجاع JSON واحد.
- لا توجد Migration موحدة نهائية حتى الآن.

## F. تسلسل الإغلاق
1. المستخدم يشغّل `npm run release:acceptance` بعد فك الحزمة في بيئة Node 22.12+ وnpm 10+.
2. إصلاح أول فشل وإعادة تشغيل دورة القبول حتى PASS كامل.
3. تشغيل استعلام الجرد للقراءة فقط على مشروع Supabase المستهدف وتصدير JSON كامل.
4. مقارنة الجرد الحي مع تعريفات المصدر وملفات 001–038 وسجل migrations الموجود فعليًا.
5. توفير Backup قابل للتحقق واختبار Restore وStaging rehearsal.
6. إعداد Migration واحدة مستهدفة للفروقات الحقيقية فقط، مع preflight/postflight verifier/rollback، وتظل غير منفذة حتى المراجعة والموافقة.
7. اختبار Auth/RLS/RPC/Storage/Realtime وE2E وتشغيل دورة مصنع ممثلة.

## G. حدود وظيفية مفتوحة يجب أن تظل ظاهرة
- Gantt لا يسجل أو يعدل الجدولة؛ يحتاج atomic RPC مع قفل/فحص التعارض والسعة والوردية والتوقف والصلاحيات والتدقيق.
- توزيع ساعات الجدولة ليس utilization؛ لا توجد بيانات طاقة معتمدة موحدة لكل ماكينة/وحدة قياس/زمن مصنع.
- بيانات BOM/Routing والخامات تحتوي قرارات اعتماد غير محسومة. لا يجوز تحويلها إلى master data تشغيلية بالتخمين.
- سياسات الاستبدال ونقل الضمان وبعض حدود البحث العام والطباعة الفعلية تحتاج قبولًا حيًا.
- تعارض النطاق بين SSoT ووحدات Procurement/Warehouse/Supply Chain التاريخية ما زال يحتاج قرار مالك؛ لا تحذفها ولا توسعها تلقائيًا.

## H. ما لم يحدث
- لم يتم تنفيذ SQL أو Migration على Supabase.
- لم يتم إنشاء Backup حي أو اختبار استعادته.
- لم يتم تشغيل `npm run release:acceptance` لهذه النسخة.
- لم يتم اختبار Auth/RLS/Storage/Realtime على مشروع حي أو E2E على Staging.
- لم يتم اختبار الطابعة المادية أو Browser Print.
- لم تتم مزامنة هذا الإصدار إلى GitHub أو Google AI Studio من بيئة إعداد الحزمة.
