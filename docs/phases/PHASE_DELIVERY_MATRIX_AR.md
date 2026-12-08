# خريطة مراحل Sleepee وبوابات القبول — v2.2.2 Security Candidate

| المجال | ما هو موجود في المصدر الحالي | الحالة المحلية | ما يمنع الإغلاق النهائي |
|---|---|---|---|
| المرجعية والبيانات | SSoT v1.0 محفوظة دون تعديل؛ لا بيانات تشغيل افتراضية | PASS بنيويًا | اعتماد قرارات المالك وبيانات المصنع الأصلية |
| البيانات الأساسية | العلامات والفئات والموديلات والمقاسات والخامات | CODE PRESENT / LIVE NOT VERIFIED | نشر مخطط Staging واختبار CRUD/RLS لكل دور |
| Engineering / BOM | محرر BOM وإصدارات ومقارنة وحقول خامات وأبعاد ومراجعة مصدر | PARTIAL | حسم 393 قرارًا، ربط SAP الفريد، تصحيح القيم السالبة، اعتماد الموديلات |
| Routing / Machine Master | سجل الماكينات، القدرات، الطاقة، الورديات، التوقفات، الماكينة الأساسية والبدائل، تحقق توافق | CODE ADDED IN v2.2.1 | إدخال بيانات المصنع، اختبار SQL/RLS، قياس الأزمنة والطاقة الفعلية |
| Engineering Change | طلب تغيير، تقييم أثر، انتقالات RPC، اعتماد، تنفيذ بإصدار جديد، سجل append-only | CODE ADDED IN v2.2.1 | مراجعة SQL واختبار كل انتقال وصلاحياته على Staging |
| Production Version Snapshot | لقطة BOM/Routing/CAD/Machine/Capacity/Shift/Downtime مع fingerprint، ووراثتها لأمر الإنتاج | CODE ADDED IN v2.2.1 | اختبار التزامن وثبات اللقطة على PostgreSQL حي ومراجعة legacy snapshots |
| Planning & Supply Chain | MRP، تغطية التوريد، جاهزية الخطة، PR/PO/GRN، المحاكاة وتوقيت التوريد | LOCAL CONTRACT TESTS PASS | تجربة دورة متصلة على Staging، بيانات Lead Time ومخزون معتمدة، دون تحويل المنصة إلى ERP |
| Manufacturing Execution | أوامر ودفعات، مراحل Routing، عيوب، إعادة تشغيل، QC، سيريالات، خردة وتسوية | LOCAL CONTRACT TESTS PASS | اختبار طرف لطرف مع بيانات Routing معتمدة وماكينات المصنع الفعلية |
| Warehouse & Inventory | دفتر حركات، حجز، صرف، تحويل، جرد، Pick/Dispatch/Custody/Shortage/Returns | LOCAL CONTRACT TESTS PASS | اختبار المعاملات والرصيد الفعلي والاستلام والفحص والتسوية على Staging |
| Operational Center | Dashboard، مؤشرات، بحث، تنبيهات، تقارير ومركز تشغيل | CODE PRESENT / LIVE NOT VERIFIED | مطابقة KPIs بمصادرها الحية واختبار الصلاحيات |
| Customer Service / Warranty | Customer 360، تذاكر، مرفقات خاصة، ضمان، استبدال وبوابة عامة | PARTIAL | اعتماد سياسات الاستبدال/التعويض والضمان، واختبار RLS والخصوصية |
| Labels / Printing | Label Designer، قوالب، QR/Barcode، Print Jobs وسجل الطباعة | CODE PRESENT / HARDWARE NOT VERIFIED | اختبار فعلي على Zebra ZD220 وBrowser Print؛ لا يسجل Printed دون إثبات جهاز |
| الأمن والبيانات | RLS policies وRPCs وعقود صلاحيات ضمن SQL المقترح | REVIEW_ONLY | نشر Staging واختبار كل دور ورفض الوصول غير المصرح |
| Release | 58/58 فحص محلي، 73 ملف صياغة، 38/38 pairing | PARTIAL | `npm ci` ثم TypeScript وVite Build؛ registry كان غير متاح (`EAI_AGAIN`) |

## سجل بوابات الإصدار
- Migrations 001–038 كلها `REVIEW_ONLY` وغير مطبقة.
- Supabase live / RLS / Auth / Storage / Realtime / Backup-Restore / Concurrency: NOT VERIFIED.
- GitHub وGoogle AI Studio: NOT SYNCED.
- بيانات المصنع: لا تعتمد تلقائيًا؛ لا تزال قرارات المصدر المفتوحة قائمة.

## قرار الحالة
v2.2.2 حزمة معالجة أمنية مرشحة وليست إغلاقًا نهائيًا أو Production Ready. نجاح الاختبارات المحلية لا يحل محل typecheck/build أو اختبار Staging أو اعتماد المصنع.
