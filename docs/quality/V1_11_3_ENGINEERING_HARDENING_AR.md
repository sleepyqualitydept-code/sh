# ملحق التحسين الهندسي — Sleepee v1.11.3

## ما تغير عن v1.11.2

1. توحيد بوابة GitHub Actions: `npm ci` ثم `npm run verify:all` ثم `npm run typecheck` ثم `npm run build`.
2. تقليل صلاحيات الـworkflow إلى `contents: read` وإضافة `concurrency` لإلغاء التشغيل القديم عند وصول تحديث أحدث، وحد زمني 20 دقيقة للوظيفة.
3. إضافة متطلبات بيئة واضحة: Node.js >= 22 وnpm >= 10.
4. إضافة اختبار `test:migration-pairing` للتحقق من وجود 18 migration و18 verifier، والتأكد من تسميات المراجعة والمعاملات ومؤشرات عدم التعديل في ملفات التحقق.
5. دمج الاختبار الجديد في `npm run verify:all`؛ النتيجة الحالية 10/10.

## دليل التنفيذ

- `npm run verify:all`: PASS — 10/10.
- `npm run test:migration-pairing`: PASS — 18 migration / 18 verification scripts، IDs 001–018.
- `npm ci --ignore-scripts --no-audit --no-fund`: انتهى بمهلة في بيئة التجهيز؛ لم يثبت اكتمال تثبيت الاعتماديات.
- `npm run typecheck`: غير متحقق؛ تشغيل TypeScript العالمي فشل لأن `vite/client` غير موجود في التثبيت الجزئي.
- `npm run build`: غير متحقق؛ Vite غير مثبت محليًا.

## معنى فحص SQL

اختبار الاقتران فحص ساكن وليس محلل PostgreSQL. لا يثبت صحة قواعد SQL أو RLS أو توافق schema الفعلي. كل الملفات تبقى `REVIEW_ONLY`.

## بوابات لا يمكن إغلاقها من ZIP وحده

- Staging schema/migration history/backup rehearsal.
- اختبار الأدوار السبعة على Auth وRLS وRPC وStorage وRealtime.
- رحلة عمل كاملة من تخطيط الإنتاج إلى التصنيع والسيريال والطباعة والبيع والضمان والخدمة والاستبدال.
- اختبار Zebra فعلي وفتح XLSX في Excel/LibreOffice.
- اعتماد قرارات BOM/Routing وسياسات الضمان والاستبدال من مالك العمل.
