# SLEEPEE — Master Continuation Blueprint

**المشروع:** Sleepee Manufacturing, Warranty & Customer Service Platform  
**المرجع المعماري الحاكم:** `docs/reference/Sleepee_Single_Source_Of_Truth_v1.0_Portable_Reference.md`  
**خط الأساس الحالي:** `2.4.0-industrial-erp-ui-redesign.1`  
**الحالة:** Design-complete source candidate / pending consolidated validation and live DB reconciliation; not Production-certified.

## 1. الهدف
تطوير Sleepee كمساحة ERP صناعية واحدة لإدارة الإنتاج وهندسة المنتج والتخطيط والتنفيذ ومراقبة الجودة والتسلسل والطباعة والضمان وخدمة العملاء والاستبدال والتقارير والإدارة. التركيز ليس على تكثير الشاشات، بل تقديم مراكز تشغيل ذات سياق واضح، مؤشرات فعلية، أدوات عمل، طوابير مهام واستثناءات، ومسارات مرتبطة بالصلاحيات.

## 2. تجميد المعمارية
- الواجهة: React + TypeScript + Vite.
- الخلفية الوحيدة: Supabase PostgreSQL + Auth + RLS + Storage + RPC + Realtime.
- ممنوع Firebase/Firestore/MongoDB/MySQL/SQLite/Airtable أو أي Backend بديل.
- ممنوع LocalStorage/IndexedDB كمخزن أعمال، وMock/In-Memory repositories ومصادر بيانات تشغيلية ثابتة.
- لا مفاتيح أسرار في واجهة المتصفح أو `VITE_*` باستثناء Supabase anon key المخصص للواجهة.
- لا تغيير أسماء العلامات والموديلات والفئات والأدوار وقواعد الأعمال المعتمدة.

## 3. قرارات غير قابلة للتجاوز
1. لا بيانات وهمية ولا إدخال خامات أو أبعاد أو BOM أو Routing أو زمن تشغيل بالافتراض.
2. لا تشغيل SQL قبل مقارنة القاعدة الحية وBackup قابل للتحقق وموافقة صريحة.
3. لا حذف وظيفة موجودة دون مراجعة الأثر والاعتماد.
4. وجود شاشة لا يعني اكتمال وظيفتها؛ يجب إثبات القراءة/الحفظ/RLS/workflow/E2E.
5. كل إصدار يطابق أرقام package/lock/metadata وواجهة التطبيق.
6. المشروع القديم للاسترشاد فقط ولا يُنقل منه LocalStorage أو Seed data.
7. سجلات الاختبارات توضح صراحة ما هو source-verified وما هو live-verified.

## 4. نطاق الأعمال الرسمي والتعارض
المرجع الأصلي يركز على Production Management وSerialization وPrinting وWarranty Management وWarranty Verification وCustomer Service 360 وReplacement Management وReports وAdministration.

الشفرة الحالية تشمل وحدات PR/PO/GRN وProcurement وWarehouse/Inventory وSupply Chain/MRP مرتبطة بتدفقات التصنيع. المرجع الأصلي يستبعد بعض فئات ERP هذه. لم تُحذف أو تُوسع في هذا الإصدار؛ يلزم قرار مالك المشروع قبل تغيير النطاق.

## 5. تصميم الإصدار الحالي 2.4.0
- App shell موحد مع شريط أوامر علوي، breadcrumbs، بحث شامل، إشعارات، ملف مستخدم، قائمة جانبية role-aware ومتجاوبة.
- Dashboard تشغيلي بإجراءات حسب الدور وسجل أحداث حقيقي.
- Factory Control Tower يعرض أحداث التنفيذ الفعلية حسب التاريخ/الأقسام، output جيد مسجل والعيوب وإعادة التشغيل، ومطابقة استهلاك المواد عبر RPC المتاح.
- Production Planning Workspace يعرض resource Gantt أسبوعيًا من فتحات Supabase المحفوظة، عبء ساعات الحجز الموزع حسب القسم، جاهزية الموارد، الماكينات المختارة وتفاصيلها، backlog، والتعارضات والاستثناءات.
- قواعد تصميم موحدة لوحدات الهندسة وBOM/Routing وسلسلة الإمداد وأوامر/دفعات الإنتاج والمعالج والتسلسل والطباعة وتصميم الملصقات والضمان وخدمة العملاء والاستبدال والتقارير والإدارة.
- دعم عربي RTL/إنجليزي LTR، ثيم فاتح/داكن وتصميم متجاوب.

**حد أساسي:** Gantt للقراءة فقط. لا يوجد drag-and-drop أو تعديل slot حتى بناء ومراجعة RPC ذري مع قفل وفحص conflict/capacity/shift/downtime وRLS والتدقيق. ساعات الحجز لا تعادل استغلال الطاقة.

## 6. دورة القبول الواحدة
الأمر الوحيد من جذر المشروع:

```bash
npm run release:acceptance
```

يشغل `npm ci` ثم TypeScript semantic typecheck ثم Vite production build ثم مجموعة regression/contract كاملة بالتتابع. يتوقف عند أول فشل ويكتب الأدلة داخل `artifacts/final-validation/`.

**لم تُنفذ هذه الدورة على إصدار 2.4.0 ضمن بيئة تجهيز الحزمة.** لا يتم وصف TypeScript أو Vite أو regression بأنها ناجحة حتى وجود سجل PASS لهذا الإصدار.

## 7. تجميد قاعدة البيانات ومبدأ Migration واحدة
- تغييرات الواجهة/التصميم/RTL/التنقل لا تحتاج Migration إذا لم تتغير عقود البيانات.
- التغييرات التي تمس الجداول/الأعمدة/FK/Indexes/RPC/Views/Triggers/RLS/Grants/Storage/Realtime تتطلب Migration ومراجعة مستقلة.
- استعلام `supabase/operations/release-freeze/SLEEPEE_RELEASE_SCHEMA_INVENTORY_READ_ONLY.sql` يخرج JSON من catalog metadata للقراءة فقط على قاعدة الهدف.
- بعد نجاح قبول المصدر، يُشغل الاستعلام على المشروع الصحيح ويُقارن مع المصدر وملفات SQL وسجل migration الفعلي.
- إعداد Migration موحدة تنفيذية متوقف حتى live inventory وBackup/Restore قابل للتحقق واختبار Staging. لا يمكن استنتاج حالة Supabase من الملفات المحلية وحدها.

## 8. حالة Migrations
- الملفات 001–038 داخل `supabase/proposed-migrations/` مقترحات review-only.
- ملفات verification المقابلة تثبت pairing فقط، لا النشر الحي.
- Patch 039 محجوز في `supabase/hold/` ويجب عدم تشغيله.
- لا توجد Migration نهائية موحدة داخل هذه الحزمة.

## 9. موانع وبيانات مصنع مفتوحة
- ملف تدقيق المصدر التاريخي أظهر عناصر BOM بدون mapping، وقرارات BOM/Routing مفتوحة، وأسماء خامات وأكواد/كميات تحتاج مراجعة هندسية.
- أعداد المصدر لا تعتبر اعتمادًا حديثًا؛ يجب إعادة تدقيق ملفات المصنع المصدّرة واعتماد كل قرار قبل إدخال بيانات تشغيل.
- لا تتوفر طاقة تشغيل اسمية معتمدة موحدة لكل آلة/وحدة قياس/منطقة زمنية. لا تعرضها الواجهة كنسبة utilization محسوبة.

## 10. ما قبل Production
1. نجاح `npm run release:acceptance`.
2. جرد Supabase الحي وتحديد المشروع المقصود بدقة.
3. مقارنة كل جدول/عمود/constraint/index/function signature/body/owner/ACL/RLS/policy/view/trigger/enum/storage/publication.
4. Backup قابل للتحقق واختبار Restore على Staging.
5. Migration واحدة للفروقات الحقيقية مع preflight وpostflight verifier وrollback محدود.
6. اختبار Auth/RLS/RPC/Storage/Realtime بأدوار حقيقية وE2E من تخطيط الإنتاج حتى التعبئة، والتسلسل والطباعة والضمان والاستبدال وخدمة العملاء.
7. اعتماد بيانات المصنع والطابعة الفعلية وقرارات النطاق.

## 11. شروط الإصدار
لا يُعلن Sleepee Production-ready إلا بعد نجاح كل بوابات المصدر وقاعدة البيانات والاختبار التشغيلي وBackup/Restore والطباعة الفعلية واعتماد بيانات المصنع. لا تعتبر واجهة مكتملة أو نجاح اختبار عقدي شهادة قبول للمصنع.
