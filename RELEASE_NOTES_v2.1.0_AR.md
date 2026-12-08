# Sleepee v2.1.0 — Release Gate Candidate

## التحسينات
- إضافة أمر موحد `npm run release:gate` لتشغيل الاختبارات المحلية، فحص العقود والترحيلات وSyntax وTypeScript وVite Build بالتتابع.
- حفظ تقرير آلي `artifacts/release-gate/release-gate.json` ونسخة Markdown عند تشغيل البوابة.
- توسيع GitHub Actions بإضافة `npm audit --audit-level=high` والاحتفاظ بأدلة الجودة وملفات Build كـartifact.
- توثيق بوابات Supabase والبيانات الهندسية والتكامل والأجهزة التي تتطلب بيئة المصنع الفعلية.

## ما لم يثبت
لم يكتمل `npm ci` في بيئة الإنشاء الحالية بسبب انتهاء المهلة؛ لذلك لم يُنفذ TypeScript أو Vite Build لهذا الإصدار هنا. لم تُنفذ migrations على Supabase ولم تُختبر بيانات المصنع أو مزودات الرسائل والطابعات.

## الحالة
مرشح بوابة إصدار محلية محسّنة. لا يمثل Production Release.
