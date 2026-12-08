# Sleepee v1.8.9 — استكمال الإدخال الصوتي وجرد المخزون حسب الموقع وLot

**التصنيف:** مرشح تكامل موحد للمراجعة. لا يمثل نشرًا حيًا أو اعتماد Production.

## 1. بوابة البحث العام عن الضمان `/verify`

- تم الاحتفاظ بإعادة تنفيذ الواجهة طبقًا للصورة المرجعية `Arabic Warranty Activation Dashboard(1).png`.
- الصفحة مستقلة عن تسجيل دخول الموظفين، وتستخدم عقد `public_verify_warranty(text)` فقط.
- تم إضافة إدخال صوتي اختياري عربي (`ar-EG`) وإنجليزي (`en-US`) عبر واجهة Speech Recognition التي يوفرها المتصفح.
- يتم وضع النص المتعرف عليه في حقل الرقم التسلسلي، ويجب على المستخدم مراجعته ثم الضغط على زر البحث؛ لا ينفذ البحث تلقائيًا اعتمادًا على نص قد يخطئ فيه التعرف الصوتي.
- توجد رسائل احتياطية عند غياب دعم المتصفح أو رفض الميكروفون أو عدم التقاط صوت.
- لا يرسل تطبيق Sleepee ملفًا صوتيًا إلى خادم الضمان. قد يتعامل المتصفح/مزود خدمة التعرف مع الصوت وفق سياسة الخدمة الخاصة به؛ لذلك تظهر إفادة واضحة قبل الاستخدام.
- QR/Barcode بالكاميرا وصورة الرمز ما زالا يعملان عبر `BarcodeDetector` عندما يدعمه المتصفح، مع إبقاء الإدخال اليدوي متاحًا.
- لم تُضف بيانات العميل أو الهاتف أو الفاتورة إلى صفحة عامة، ولم تُخترع قيم المقاس أو تاريخ الإنتاج غير الموجودة في عقد RPC.

## 2. جرد المخزون حسب الموقع وLot

Migration 014 تضيف:
- جدولًا append-only لتوثيق نتائج الجرد `inventory_count_events`، بما فيها نتيجة الجرد التي لا ينتج عنها فرق كمي.
- RPC محكومة بالدور `sleepee_v24_record_inventory_bucket_count` لتسجيل الجرد حسب مخزن/موقع/Lot محدد.
- حركات تسوية دفترية `adjustment_in` أو `adjustment_out` فقط عند وجود فرق. لا يتم إدخال حركة صفرية إلى دفتر المخزون.
- قفلًا معاملاتيًا للمخزن والخامة، والتحقق من ملكية الموقع والـLot، ورفض العد غير المحدد عند وجود تتبع موقع أو Lot.
- حماية تمنع خفض إجمالي رصيد الخامة بالمخزن عن الحجوزات المفتوحة.
- سياسة قراءة لسجل الجرد تقتصر على Administrator وProduction Manager، ولا تمنح العميل صلاحيات كتابة مباشرة.

واجهـة المخزون أصبحت توفر اختيار الموقع والـLot عند تسجيل نتيجة الجرد. تظهر كل حالات الـLots للجرد؛ بينما تقتصر خيارات الصرف والتحويل على الـLots المقبولة فقط.

## 3. الملفات الجديدة

- `supabase/proposed-migrations/20261207_014_inventory_bucket_count_v1_8_REVIEW_ONLY.sql`
- `supabase/operations/20261207_014_inventory_bucket_count_preflight_READ_ONLY.sql`
- `supabase/verification/20261207_014_inventory_bucket_count_verify_v1_8_REVIEW_ONLY.sql`
- `supabase/operations/20261207_014_inventory_bucket_count_rollback_FUNCTION_ONLY_REVIEW_ONLY.sql`
- تحديث `src/components/PublicPortalView.tsx` و`src/api/supplyChainApi.ts` و`src/components/InventoryOperationsPanel.tsx`.

التراجع يزيل RPC الجديدة فقط، ويحتفظ بجدول أحداث الجرد وبحركات المخزون وسجلات التدقيق.

## 4. التحقق داخل بيئة تجهيز الحزمة

- `node scripts/verify-release.mjs`: PASS بعد إضافة فحوص Voice Search وInventory Bucket Count وملفات SQL المصاحبة.
- `node scripts/test-label-geometry.mjs`: PASS في التحقق السابق لـv1.8.8؛ يعاد تشغيله عند اكتمال الاعتماديات المحلية.
- TypeScript `typecheck`: غير متحقق في هذه البيئة إلى حين اكتمال `npm ci`.
- Vite `build`: غير متحقق في هذه البيئة إلى حين اكتمال `npm ci`.
- Supabase Staging/Production وRLS/RPC/Storage/Realtime: لم تُختبر من هذه البيئة.
- اختبار Speech Recognition على متصفحات فعلية والميكروفون والكاميرا: غير متحقق.
- لا يوجد اختبار على طابعة Zebra فعلية.

## 5. ما لا يزال مفتوحًا

- دورة حجر الجودة وتغيير حالة Lot من quarantine/accepted/rejected/blocked وفق فحوص جودة وصلاحيات معتمدة.
- الحجز والصرف المجمع من BOM وفك الحجز التلقائي عند إيقاف أو إلغاء أمر الإنتاج.
- CAD رسومي 2D وعارض 3D هندسي.
- تكامل Zebra Browser Print / ZD220 وطباعة ZPL الفعلية.
- اعتماد بيانات BOM/Routing والخامات من staging بعد مراجعة 301 سطر BOM، والأسماء العربية السبعة، وحالات BOM/Routing المفتوحة والتعارضات الفنية.
- التكلفة التخطيطية المعتمدة وتقارير XLSX/PDF الشاملة.
- اعتماد سياسات الاستبدال والتعويض ونقل الضمان ونصوص الضمان المتعارضة.
- اختبار كامل PR/Quote/PO/GRN/MRP/Inventory/Planning على Supabase Staging.

## 6. قرار الإصدار

**PARTIALLY COMPLIANT — NOT LIVE VERIFIED.** الإصدار يضيف وظائف تشغيلية ملموسة، لكنه ليس جاهزًا Production قبل Typecheck/Build واختبارات Staging واعتماد البيانات والسياسات واختبارات الأجهزة الفعلية.


## تصحيحات جودة إضافية في نفس مرشح v1.8.9

- Migration 014 تفرض append-only لأحداث الجرد بواسطة Trigger يمنع UPDATE/DELETE على `inventory_count_events`.
- تم إصلاح قيمتي التدقيق غير المتوافقتين مع قيد `audit_logs.action_type` في Migration 010؛ قيمتا `TRANSFER` و`COUNT_ADJUSTMENT` استبدلتا بـ`INSERT` حتى لا تفشل معاملات التحويل والجرد عند كتابة سجل التدقيق.
- تم تعديل رسالة نجاح الجرد لتوضيح أن حدث الجرد يُحفظ دائمًا، بينما حركة دفتر المخزون تُنشأ عند وجود فرق فقط.
