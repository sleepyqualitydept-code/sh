# دليل مزامنة Sleepee 2.3.0 Industrial Planning Candidate

1. احتفظ بنسخة احتياطية كاملة من مجلد Git الحالي، بما في ذلك `.git` وأي تعديلات محلية.
2. لا تدمج هذه الحزمة فوق working tree يحتوي على Merge Conflict أو Stash غير مفحوص.
3. استخرج محتويات ZIP إلى جذر نسخة Git النظيفة، مع الإبقاء على مجلد `.git` وعدم وضع المشروع داخل مجلد متداخل.
4. راجع `RELEASE_MANIFEST.txt` و`FINAL_PACKAGE_README_AR.md` و`RELEASE_NOTES_v2.3.0_INDUSTRIAL_PLANNING_CANDIDATE_AR.md`.
5. في بيئة متصلة بـnpm registry استخدم Node.js 22.12+ وnpm 10+، ثم نفّذ `npm ci` و`npm run verify:all` و`npm run typecheck` و`npm run build`.
6. لا تعتبر النسخة جاهزة Production إذا لم ينجح typecheck/build وGitHub Actions.
7. لا تنفذ أي SQL من `supabase/proposed-migrations/` قبل جرد قاعدة Supabase الحية، ونسخة احتياطية قابلة للاستعادة، ومقارنة migration-by-migration وتجربة Staging وموافقة مالك المشروع.
8. ملفات 001–038 مراجعة فقط، و039 محجوزة. لا يوجد ملف SQL موحد نهائي في الحزمة.
9. بعد اجتياز بوابات البناء والمراجعة ارفع التغييرات إلى الفرع الصحيح للمستودع الحالي، ثم تحقق من الـcommit والـworkflow قبل مزامنة Google AI Studio.

## حدود هذا الإصدار
واجهة تخطيط Gantt الجديدة تعرض سجلات الجدولة المحفوظة وتعمل للقراءة فقط. لا تسمح بتحريك الفتحات أو تغيير المواعيد لأن كتابة الجدولة تحتاج RPC ذريًا مدققًا لم تتم إضافته أو اختباره على قاعدة حية.
