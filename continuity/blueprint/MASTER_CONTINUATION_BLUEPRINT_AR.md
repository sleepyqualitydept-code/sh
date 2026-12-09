# SLEEPEE — Master Continuation Blueprint

**المشروع:** Sleepee Manufacturing, Warranty & Customer Service Platform  
**المرجع المعماري الحاكم:** `docs/reference/Sleepee_Single_Source_Of_Truth_v1.0_Portable_Reference.md`  
**خط الأساس الحالي:** `2.2.3-auth-core-readiness.1`  
**الحالة:** Source Candidate / not Production Certified

## 1. الهدف
تطوير المشروع الحالي كمنصة موحدة للتصنيع والإنتاج والتسلسل والطباعة والضمان وخدمة العملاء والاستبدال والتقارير والإدارة، مع الالتزام بمرجع الأعمال الأصلي. المشروع القديم مرجع بصري/فكري فقط. لا يُستبدل المشروع الحالي ولا تُنقل طبقة البيانات القديمة.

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
6. المشروع القديم للاسترشاد فقط ولا يُنقل منه localStorage أو seed data.
7. سجلات الاختبارات توضح صراحة ما هو code-verified وما هو live-verified.

## 4. نطاق الأعمال الرسمي
المرجع الأصلي يركز على Production Management وSerialization وPrinting وWarranty Management وWarranty Verification وCustomer Service 360 وReplacement Management وReports وAdministration.

**تعارض نطاق قائم:** الشفرة الحالية تتضمن وحدات PR/PO/GRN وProcurement وWarehouse/Inventory وSupply Chain/MRP؛ بينما المرجع الأصلي يستبعد Purchasing وWarehouse ERP ووحدات ERP الأخرى. لم يتم حذفها أو توسيعها في v2.2.3. يلزم قرار مالك قبل تعديلها أو اعتبارها نطاقًا معتمدًا.

## 5. حالة النسخة الحالية
تمت إضافة معالجة Auth/Core Table Check:
- استرجاع Auth session قبل فحص الجداول المحمية.
- قراءة profiles/user_roles بعد الجلسة.
- فحص الجداول الستة للمستخدم صاحب الدور فقط.
- تشخيص منفصل لرفض RLS وnot found والمصادقة والشبكة وأخطاء الاستعلام.
- شاشة DB لا تمنع المستخدم غير المسجل من الوصول لتسجيل الدخول.
- بوابة الضمان العامة لها مسار عودة إلى التطبيق، مع بقائها خارج AuthProvider.
- تصفير بيانات workspace في الذاكرة عند تغير المستخدم.
- إصدار التطبيق من package.json.
- عدم إرشاد المشغل إلى seed غير موجود.

نتائج التحقق المحلية: `verify:all` 61/61، syntax 73/0، release gate PASS، pairing 38/38، Auth/Core 23 assertions، version 6 assertions. Build وTypecheck والاختبارات الحية غير مثبتة. التفاصيل في تقرير التدقيق وسجلات `continuity/evidence/`.

## 6. حالة Migrations
- الملفات 001–038 موجودة داخل `supabase/proposed-migrations/` وهي مقترحات review-only.
- توجد 38 ملفات verification مرتبطة، ونجاح pairing لا يثبت تطبيقها على Supabase.
- Patch 039 الديناميكي محجوز في `supabase/hold/`؛ يعيد كتابة دوال SECURITY DEFINER بنمط عام واسع؛ لا يتم تشغيله.
- `supabase/operations/` يتضمن استعلام preflight للقراءة فقط.
- لا يوجد في هذه النسخة ملف migration نهائي موحد. يجب أولًا استخراج live inventory من Supabase المستهدف ومقارنة الجداول والأعمدة والقيود والفهارس والدوال signatures/bodies/owners/ACLs والـRLS/Storage/Realtime.

## 7. ما يلزم قبل اعتماد التطبيق
1. تثبيت الاعتماديات من `package-lock.json` وتنفيذ typecheck وproduction build وnpm audit.
2. رفع المصدر ومزامنته ثم اختبار التطبيق على بيئة Staging بمفاتيح صحيحة وأدوار مستخدمين فعلية.
3. جرد Supabase الحي، ومقارنة كل Migration، وتحديد ما طُبق وما ينقص وما يتعارض.
4. إجراء Backup قابل للتحقق واختبار restore، ثم إعداد Migration واحدة مرتبة/مجمعة مبنية على الفروقات فقط مع preflight/verifier/rollback.
5. اختبارات Auth/RLS الإيجابية والسلبية وStorage/Realtime وE2E.
6. اعتماد بيانات المصنع الأصلية لكل علامة/موديل/مقاس، ثم إدخال BOM/Routing وأزمنة الأقسام/الماكينات دون استنتاج.
7. حسم تعارض نطاق Supply Chain/Procurement/Warehouse مع SSoT.
8. اختبار الطابعة الفعلية، Browser Print، قوالب الملصقات والباركود.

## 8. شروط الإصدار
لا يُعلن الإصدار Production-ready إلا بعد TypeScript/build وStaging DB verification وRLS/Storage/Realtime وE2E وBackup/Restore والطابعة الفعلية، ووجود سجل نتائج قابل لإعادة التحقق. لا تعتبر 61/61 local checks شهادة تشغيل.
