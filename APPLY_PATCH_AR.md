# Sleepee v2.4.0 — Hotfix 03

## سبب الإصلاح

نتيجة القبول المرسلة بتاريخ 9 ديسمبر 2026 تثبت نجاح:
- `npm ci` — تم تثبيت 71 حزمة دون ثغرات.
- TypeScript semantic typecheck.
- Vite production build.

فشل واحد فقط من 65 فحصًا: `TypeScript source syntax check` برسالة `TS5042`. سببها أن اختبار الصياغة كان يستدعي `tsc.cmd` عبر shell مع تمرير مسار ملف إعداد مؤقت غير محاط بعلامات اقتباس في Windows. مسار المشروع يحتوي على مسافات (`Projects Git Hub`)، فقسّم `cmd.exe` المسار إلى معاملات متعددة.

## الملفات التي يستبدلها هذا الإصلاح

- `scripts/test-source-syntax.mjs` فقط.

## التطبيق

1. فك ضغط هذا الملف من جذر المشروع الحالي `D:\Mattresses-Data\Projects Git Hub\sh`.
2. وافق على استبدال `scripts/test-source-syntax.mjs`.
3. لا تستبدل أي ملف آخر، ولا تعد تثبيت الاعتماديات يدويًا.
4. شغّل دورة القبول الموحدة:

```powershell
npm.cmd run release:acceptance
```

## ما الذي تغير

في Windows يتم استدعاء `node_modules/.bin/tsc.cmd` من خلال `cmd.exe` باستخدام أمر واحد مع إحاطة مسار الأمر ومسار ملف الإعداد المؤقت بعلامات اقتباس. أما الأنظمة الأخرى فتستدعي `tsc` مباشرة دون shell.

لا يغيّر الإصلاح كود التطبيق أو أنواع البيانات أو استعلامات Supabase أو ملفات SQL أو قاعدة البيانات.

## التحقق المنفذ هنا

- `node --check scripts/test-source-syntax.mjs`: PASS.
- تشغيل اختبار الصياغة على 76 ملف TypeScript داخل مسار محلي يحتوي على مسافات: PASS، صفر أخطاء Syntax.

لم يتمكن هذا الاختبار المحلي من تنفيذ فرع Windows `cmd.exe` نفسه. يجب تأكيده ضمن إعادة تشغيل `npm.cmd run release:acceptance` على جهاز Windows.
