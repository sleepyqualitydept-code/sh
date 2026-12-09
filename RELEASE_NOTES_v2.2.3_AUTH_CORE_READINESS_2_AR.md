# Sleepee v2.2.3-auth-core-readiness.2 — CI & Release Integrity Repair

**الحالة:** Source Candidate — ليست نسخة Production معتمدة.

## إصلاحات الإصدار
- إزالة اعتماد اختبارات التحقق على `typescript` Compiler API، لأن TypeScript 7 في الحزمة الحالية لا يوفّر واجهة API القديمة التي كان الاختبار يستخدمها.
- فصل منطق هندسة الملصقات عن `labelTemplatesApi` في `src/utils/labelGeometry.ts`، ليصبح مستقلًا عن Supabase وقابلًا لاختبار Node مباشرة.
- تحويل فحص صياغة المصدر إلى `tsc --noEmit --noCheck` مع ملف إعداد مؤقت؛ هذا فحص Syntax فقط وليس بديلًا عن TypeScript semantic typecheck.
- إصلاح شارة الإصدار في Sidebar: أصبحت تقرأ الإصدار المركزي المحقون من `package.json` بدل النص الثابت `v2.1.5 RC`.
- تعديل GitHub Quality Gate بحيث يواصل تشغيل source audit وTypeScript typecheck وVite production build حتى لو فشلت مجموعة regression checks، ما دامت خطوة `npm ci` نجحت.
- رفع الحد الأدنى المعلن لـNode إلى 22.12.0 لمطابقة محرك Vite المثبت في lockfile.
- إضافة سياسة تجميد Schema توضّح أن تغييرات التصميم لا تحتاج Migration ما دامت عقود قاعدة البيانات ثابتة.
- إضافة استعلام جرد Supabase للقراءة فقط يشمل metadata لـ public وstorage، مع RLS/Policies/Grants/Functions/Triggers/Realtime/Storage، وإضافة اختبار ساكن يمنع إدخال أوامر كتابة فيه.

## الفحوص المنفذة في بيئة إعداد الحزمة
- `node scripts/verify-all.mjs`: **62/62 PASS**.
- TypeScript syntax parse: **74 ملفًا، 0 syntax errors** عبر `tsc --noEmit --noCheck` مع TypeScript 5.8.3 العالمي. هذا لا يثبت فحص الأنواع الدلالي.
- Label geometry: PASS — 9 مقاسات صالحة و99 عنصرًا، رفض 5 مقاسات غير صالحة واكتشاف عنصر خارج الحدود.
- `node scripts/verify-release.mjs`: PASS.
- `node scripts/test-migration-pairing.mjs`: **38/38 PASS** للملفات 001–038.
- Auth/Core test: **23 assertions PASS**.
- Version consistency: **8 assertions PASS**.
- Factory staging audit: `STRUCTURE_VALID_SOURCE_APPROVAL_BLOCKED`.

## فحوص لم تثبت بعد
- `npm run typecheck`: غير متحقق؛ `vite/client` غير متاح لأن حزم المشروع غير مثبتة في بيئة إعداد الحزمة.
- `npm run build`: غير متحقق؛ Vite غير متاح في بيئة إعداد الحزمة.
- GitHub Actions على commit السابق `ed2bff339f95ae3458df7cd41415701ee1857057` فشل 59/61؛ سبب الفشل في اختبارين يستخدمان `ts.ScriptTarget` مع TypeScript 7. الإصلاحات الحالية لم تُرفع بعد لتشغيل CI مجددًا.
- Supabase live / RLS / Storage / Realtime / Backup/Restore / Staging E2E / Browser print غير متحقق.

## حواجز البيانات والمصنع القائمة
- 301 صف BOM بدون ربط SAP فريد.
- 37 مراجعة BOM مفتوحة و40 مراجعة Routing مفتوحة.
- 7 أوصاف عربية للخامات غير محسومة.
- كود قديم مكرر `RM-1210-1`.
- 4 كميات BOM سالبة تحتاج قرارًا هندسيًا.
- صفّان لأزمنة تشغيل غير مسندة إلى موديل؛ يمنع توزيعها افتراضيًا.
- تعارض نطاق قائم بين المرجع الرسمي ووحدات Procurement/Warehouse/Supply Chain في التطبيق.
- سياسات replacement/compensation وبعض قرارات التشغيل ما زالت غير محسومة.

## SQL / Migration
- لم تُعدّل أي جداول أو RPC أو RLS في هذا الإصدار.
- Migrations 001–038 ما زالت `REVIEW_ONLY`.
- Patch 039 ما زال محجوزًا ولا يجوز تشغيله.
- لا توجد Migration تنفيذية موحدة في هذه الحزمة؛ يلزم جرد حي كامل وBackup/Restore ومراجعة Staging أولًا.
- بعد تثبيت Schema، تغييرات العرض والتصميم لا تتطلب Migrations ما دامت لا تغيّر عقود قاعدة البيانات.

## الحكم
هذه الحزمة تصلح لإصلاح مشكلات التحقق المعروفة وإعداد خط الأساس لمراجعة قاعدة البيانات. لا تثبت اكتمال التطبيق أو جاهزيته للإنتاج أو صلاحية Migration للتشغيل.
