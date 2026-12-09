# سجل القرارات وحدود النطاق — Sleepee 2026-12-09

## تحديث الإصدار 2.4.0 — Industrial ERP Workspace Redesign
- تسليم إعادة تصميم بصري عبر وحدات Sleepee، مع Shell موحد وSidebar منظم حسب الدور وBreadcrumb والبحث والإشعارات وقائمة المستخدم.
- تحسين لوحة Dashboard ومركز Factory Control Tower باستخدام سجلات الأحداث الفعلية.
- إعادة تقديم تخطيط الإنتاج كلوحة موارد/أقسام/ماكينات مع Gantt أسبوعي، عبء ساعات الحجز، تفاصيل المورد، backlog والاستثناءات.
- توحيد القواعد البصرية لبقية workspaces ودعم RTL/LTR والفاتح/الداكن والموبايل.
- إضافة اختبارات عقد UI إلى المجموعة الشاملة.
- إضافة `npm run release:acceptance` ليشغّل npm ci ثم TypeScript ثم Vite ثم regression suite بالتسلسل ويتوقف عند أول فشل.
- لا تغيير مقصود في مخطط Supabase أو عقود Auth/RLS/RPC/Storage/Realtime.

## قرارات ثابتة
- المرجع الحاكم: `Sleepee_Single_Source_Of_Truth_v1.0_Portable_Reference.md`.
- التقنية: React + TypeScript + Vite وSupabase فقط.
- الاحتفاظ بالمشروع الحالي أساسًا للتطوير؛ المشروع القديم مرجع واجهات فقط.
- لا بيانات وهمية أو Seed تشغيلية غير معتمدة.
- لا تخمين لخامات أو dimensions أو BOM أو Routing أو runtime.
- لا SQL قبل live inventory وBackup/Restore ومراجعة وموافقة صريحة.
- لا حذف وظائف قائمة قبل تحليل التبعيات والأثر.
- الشاشة ليست دليل اكتمال؛ يجب إثبات القراءة والحفظ وRLS/workflow/E2E.
- UI-only changes لا تحتاج Migration بعد تثبيت عقود schema.

## تسلسل القبول المطلوب
1. `npm run release:acceptance` — تثبيت lockfile ثم TypeScript semantic check ثم Vite build ثم الاختبارات الشاملة.
2. بعد PASS فقط: استعلام Supabase read-only inventory وتصدير JSON.
3. مقارنة live inventory مع migrations 001–038 وتعريفات objects وسجل التطبيق الفعلي.
4. Backup/Restore وStaging rehearsal.
5. إعداد Migration واحدة للفروقات الحقيقية فقط، تبقى غير منفذة حتى اعتمادها.

## تعارض نطاق قائم
المرجع الرسمي يستبعد Purchasing وWarehouse ERP. الشفرة الحالية تتضمن وحدات Procurement وSupply Chain وWarehouse/Inventory مرتبطة بتدفقات التصنيع. لا تحذف هذه الوحدات تلقائيًا ولا توسعها؛ أبقها كما هي حتى يحسم مالك المشروع القرار.

## قرارات غير محسومة
- ما هي وحدات المخزون/صرف الخامات اللازمة لتشغيل التصنيع مقابل Warehouse ERP؟
- هل PR/PO/GRN/Procurement تبقى أم تزال؟ لا قرار معتمد حتى الآن.
- ما هي سياسة Replacement Approval / warranty transfer / serial replacement النهائية؟
- بيانات كل موديل/علامة/مقاس وخاماته ومراحله وزمنه ومعداته تحتاج ملفات مصدر واعتماد.
- الحالة الفعلية للـMigrations 001–039 على Supabase غير مثبتة.
- الجدولة الكتابية تحتاج atomic RPC آمنًا مع فحص machine capacity/shift/downtime/overlap وRLS.

## SQL 039
يحظر التشغيل بصورته الحالية. يعتمد على إعادة كتابة ديناميكية بنمط Regex عام لدوال SECURITY DEFINER ولم يطابق مع تعريفات وACLs قاعدة البيانات الحية. أي بديل يجب أن يكون محدودًا بقائمة دوال معروفة ومراجعة دلالية لكل واحدة.
