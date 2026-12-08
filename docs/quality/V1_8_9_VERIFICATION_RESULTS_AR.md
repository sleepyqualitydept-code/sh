# نتائج التحقق — Sleepee v1.8.9 Integration Candidate

**تاريخ الفحص:** 7 ديسمبر 2026. **التصنيف:** فحص كود وملفات في بيئة التجهيز؛ ليس اعتماد تشغيل أو تحقق قاعدة بيانات حية.

## نتائج فحوص المصدر

| الفحص | النتيجة | التفاصيل |
|---|---|---|
| `node scripts/verify-release.mjs` | PASS | فحوص الأدوار السبعة، عقود 64 RPC، علاقات 51 جدولًا/عرضًا/مخزنًا، migrations 001–014، عزل `/verify`، الخصوصية، QR/Barcode، voice-to-text، وسجل الجرد حسب الموقع/Lot. |
| `NODE_PATH=$(npm root -g) node scripts/test-label-geometry.mjs` | PASS | TypeScript العالمي 5.8.3؛ 9 مقاسات، 99 عنصرًا، 5 مقاسات غير صالحة مرفوضة، ورفض عنصر يتجاوز حدود الملصق. |
| TypeScript syntax transpilation | PASS | 58 ملف TS/TSX دون أخطاء Syntax diagnostics باستخدام TypeScript العالمي 5.8.3. هذا لا يساوي Typecheck. |
| توافق `package.json` و`package-lock.json` | PASS | الإصدار `1.8.9-integration-candidate` متطابق، وقوائم dependencies وdevDependencies متطابقة؛ 133 مسار حزمة في lockfile. |
| `npm ci --ignore-scripts --no-audit --no-fund --prefer-offline` | NOT COMPLETED | انتهت مهلة 90 ثانية؛ وُجدت بقايا تثبيت جزئي وحُذفت من مجلد التسليم. |
| `npm run typecheck` | NOT VERIFIED | لم يكتمل تثبيت الاعتماديات. |
| `npm run build` | NOT VERIFIED | لم يكتمل تثبيت الاعتماديات. |

## Migration 014 — الجرد حسب المخزن/الموقع/Lot

- ملفات Migration وPreflight وVerification وRollback موجودة.
- migration تضيف `inventory_count_events` مع قيود عدم سلبية للكمية وسبب إلزامي وسجل منفذ/وقت.
- RPC تستخدم قفلًا متزامنًا على مستوى المادة والمخزن، وتسجل الحركة في دفتر append-only عند وجود فرق، وتحفظ حدث الجرد حتى عندما يكون الفرق صفرًا.
- يمنع خفض إجمالي الرصيد دون صافي الحجوزات المفتوحة.
- فحص توافق أعمدة الجدول الموجود مسبقًا مضاف قبل `CREATE TABLE IF NOT EXISTS`.
- Trigger PostgreSQL يمنع `UPDATE` و`DELETE` على أحداث الجرد؛ وملفا Preflight/Verification يتحققان من وجوده.
- قراءة أحداث الجرد للمسؤول ومدير الإنتاج فقط، والكتابة عبر RPC محكومة بالدور.
- لا يوجد تنفيذ فعلي على Supabase؛ جميع ملفات SQL المقترحة 001–014 تبقى `REVIEW_ONLY`.

## بوابة البحث عن الضمان

- `/verify` يتم اختياره قبل تركيب `AuthProvider`؛ لا تبدأ صفحة التحقق العامة جلسة موظف أو طلب ملف الموظف أو فحص صحة جداول النظام الداخلي.
- الصفحة تتبع الصورة المرفوعة مع استثناء بيانات العميل الشخصية.
- البحث يدوي، أو QR/Barcode بالكاميرا/الصورة محليًا، أو إدخال صوتي اختياري يحول الكلام إلى نص لمراجعته قبل البحث.
- لم تُختبر الكاميرا أو الميكروفون على جهاز فعلي. Web Speech قد يخضع لمعالجة مزود المتصفح؛ التطبيق لا يرسل التسجيل الصوتي إلى RPC.
- لا توجد قراءة عامة مباشرة لجداول العملاء أو الضمان الداخلية، ولا تغيير لعقد `public_verify_warranty`.

## غير متحقق خارجيًا

- Supabase Staging/Production وAuth/RLS/RPC/Storage/Realtime.
- دورة مشتريات/مخزون/جرد واقعية على قاعدة Staging.
- Zebra Browser Print/ZD220 وZPL والطباعة الفيزيائية.
- متصفحات وأجهزة فعلية لمسح QR والباركود والميكروفون.
- `typecheck` وVite `build` بعد تثبيت كامل للاعتماديات.

**الخلاصة:** v1.8.9 يضيف استكمالًا محددًا لجرد Location/Lot، ويكمل بوابة الضمان العامة بمسح الرموز وإدخال صوتي اختياري، ويعزل `/verify` عن AuthProvider. لكنه يظل Integration Candidate غير معتمد للتشغيل حتى اكتمال التثبيت والبناء واختبارات Staging والأجهزة الفعلية.


## حزمة ZIP المسلّمة

سوف يُثبت فحص `unzip -t` بعد إنشاء ملف ZIP النهائي في سجل التسليم.
