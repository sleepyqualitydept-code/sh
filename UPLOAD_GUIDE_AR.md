# دليل تحديث Sleepee v2.2.1 Candidate

- احتفظ بنسخة كاملة من المستودع الحالي.
- استخرج محتويات الحزمة إلى جذر المستودع الحالي، دون إنشاء مجلد مشروع متداخل.
- راجع `RELEASE_MANIFEST.txt` و`FINAL_PACKAGE_README_AR.md` و`docs/quality/SLEEPEE_V2_2_1_COMPLETE_AUDIT_AR.md`.
- استخدم Node.js 22+ وnpm 10+، ثم نفّذ `npm ci` و`npm run verify:all` و`npm run typecheck` و`npm run build`.
- راجع فرق الملفات قبل commit/push إلى الفرع الحالي؛ لا تنشئ مستودعًا جديدًا.
- migrations 001–037 كلها REVIEW_ONLY. راجع preflight وverification وrollback plan لكل migration، ولا تطبق أيًا منها قبل مقارنة المخطط الفعلي والنسخ الاحتياطي واختبار Staging.
- Migration 037 تضيف قيود توافق الماكينة والقدرة، سجل Engineering Change، ولقطات Production Version الثابتة. راجع `supabase/operations/20261208_037_engineering_change_machine_routing_snapshots_preflight_READ_ONLY.sql` أولًا.
- بعد اعتماد الكود والبوابات الخارجية من المالك، ارفع الفرع الحالي إلى GitHub ثم تحقق من مزامنة Google AI Studio مع المستودع والفرع والـcommit الصحيحين. لم تنفذ أي مزامنة من هذه الحزمة.
