# تقرير نطاق التصميم — Sleepee 2.4.0 Industrial ERP UI Redesign

**الإصدار:** `2.4.0-industrial-erp-ui-redesign.1`  
**التاريخ:** 9 ديسمبر 2026  
**الحالة:** تصميم واجهات منجز على مستوى المصدر؛ ينتظر التحقق الشامل ومطابقة Supabase الحية.

## 1. ملخص
تم تنفيذ إعادة تصميم بصرية عابرة للوحدات، وليس تغييرًا وظيفيًا لقاعدة البيانات. الهدف أن يتعامل المستخدم مع Sleepee كمساحة ERP صناعية واحدة بدل صفحات CRUD منفصلة، مع بقاء React/TypeScript/Vite وSupabase فقط كما هي.

## 2. الملفات/المكونات ذات التغيير التصميمي
- `src/App.tsx`: إطار التطبيق، شريط الأوامر، breadcrumb، البحث والإشعارات، mobile menu، القائمة والمحتوى والفوتر، وتوحيد رقم الإصدار.
- `src/components/Sidebar.tsx`: تنقل workspaces منظم مع الحفاظ على فلترة الأدوار ودعم الهاتف.
- `src/components/DashboardView.tsx`: ترتيب لوحة المعلومات ومؤشرات التشغيل والإجراءات السريعة.
- `src/components/ProductionPlanningWorkspace.tsx`: عبء الأقسام، جاهزية الموارد، عرض Gantt أسبوعي، اختيار المورد وعرض تفاصيله، البحث والفلاتر والاستثناءات.
- `src/components/ProductionControlTower.tsx`: حركة الأقسام، أحداث أرض المصنع، عيوب وإعادة تشغيل وإنتاج جيد مسجل، ومطابقة المواد مع BOM.
- `src/components/ProductionView.tsx`, `ManufacturingEngineeringView.tsx`, `SupplyChainPlanningView.tsx`, `ProductionWizardView.tsx`: توحيد رؤوس الوحدات وتدرجها البصري.
- `WarrantyView.tsx`, `CustomerServiceView.tsx`, `ReplacementsView.tsx`, `PrintView.tsx`, `LabelDesignerView.tsx`, `ReportsView.tsx`, `AdminView.tsx`, `MasterDataView.tsx`, `SerializationView.tsx`: تطبيق قواعد التصميم الموحدة على بقية وحدات النظام.
- `src/index.css`: نظام ألوان ومسافات وبطاقات وجداول وحقول وإطارات وتجاوب ووضع داكن.

## 3. ما لم يتغير
- مخطط Supabase الحالي والعقود الموجودة.
- Auth وRLS وتعيين الأدوار وحدود صلاحيات كل workspace.
- قواعد الأعمال الخاصة بالإنتاج والتسلسل والضمان والاستبدال.
- سجلات BOM/Routing والمصادر الصناعية غير المحسومة.
- لا توجد كتابة جديدة إلى جدول الجدولة من واجهة Gantt؛ لا تزال القراءة فقط.

## 4. حواجز السلامة
- لا بيانات افتراضية أو بيانات تشغيل وهمية.
- لا تغيير schema لمجرد تعديل تصميم الشاشة.
- لا SQL تنفيذي في هذا الإصدار.
- لا يُعتبر ظهور العنصر في واجهة المستخدم دليلًا على أن المسار مدعوم حيًا أو أن RLS يسمح به.

## 5. ما الذي لم يُختبر بعد
لأن دورة الاختبارات طلبت أن تبدأ بعد اكتمال تصميم الواجهة، لم يتم تشغيل TypeScript typecheck أو Vite build أو مجموعة regression على هذا الإصدار بعد. أُضيف اختبار عقد تصميم جديد إلى `verify:all`، لكنه غير منفذ حتى الآن.

التحقق الشامل الموحد:

```bash
npm run release:acceptance
```

سيحفظ المخرجات في `artifacts/final-validation/`. يجب معالجة أي فشل قبل طلب اعتماد Production.

## 6. قاعدة البيانات وMigration
لم يتم الوصول إلى مشروع Supabase الحي من بيئة إعداد الحزمة. يجب تشغيل جرد القراءة فقط في `supabase/operations/release-freeze/SLEEPEE_RELEASE_SCHEMA_INVENTORY_READ_ONLY.sql` على المشروع المستهدف، ثم مقارنة النتيجة مع المقترحات 001–038 وسجل migration الفعلي وتعريفات الدوال والصلاحيات. يسبق أي Migration تنفيذ Backup/Restore مثبت ومراجعة Staging وموافقة المالك.

## 7. قرار الإصدار
التصميم الشامل على مستوى المصدر تم تجهيزه للتسليم كحزمة عمل واحدة. الإصدار ليس Production Certified ولا يتضمن Migration نهائية جاهزة للتنفيذ. الخطوات التالية هي دورة تحقق واحدة للمصدر، ثم جرد Supabase الحي، ثم إعداد Migration موحدة للفروقات الفعلية فقط.
