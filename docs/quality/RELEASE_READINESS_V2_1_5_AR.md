# تقرير بوابة الإصدار — Sleepee v2.1.5

## نطاق التغيير
تم تحويل API سجل الاعتماد الهندسي الذي أضيف في v2.1.4 إلى شاشة عمل داخل التطبيق، وربطها بالتنقل والصلاحيات، مع نموذج قرار يتطلب المبرر والدليل والقيمة عند الموافقة.

## الأدلة المحلية

| الفحص | النتيجة |
|---|---:|
| Consolidated local verification | 51/51 PASS |
| Source syntax transpilation | 68 ملفًا، 0 أخطاء |
| Migration / verification pairing | 34 / 34 |
| Engineering review ledger contract | PASS |
| Engineering review workbench UI contract | PASS |
| Release structure and canonical contracts | PASS |

## فحوص لم تثبت

- `npm ci` انتهى بمهلة تنفيذ؛ لم تكتمل الاعتماديات.
- TypeScript: لم ينجح/لم يكتمل التحقق؛ تعذر العثور على `vite/client` بعد فشل تثبيت الاعتماديات.
- Vite Production Build: لم يُنفذ بنجاح لعدم توفر الاعتماديات.
- لم يتم تشغيل Migration 034 أو أي ترحيل آخر على Supabase Staging.
- لم يتم اختبار RLS/Auth/Storage/Realtime أو RPC على مشروع حي.
- لم تُحسم قرارات بيانات المصنع ولا تزال تحتاج اعتمادًا هندسيًا.
- لم تُختبر الطابعات والماسحات ومزودات الرسائل الفعلية.

## القرار
v2.1.5 حزمة Candidate محسنة محليًا. لا يجوز تصنيفها Production Ready قبل نجاح TypeScript وBuild، ثم Staging ومراجعة البيانات والاختبارات التشغيلية والأمنية الخارجية.
