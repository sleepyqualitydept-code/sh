# ابدأ من هنا — Sleepee v2.2.1 Candidate

1. اقرأ `docs/quality/SLEEPEE_V2_2_1_COMPLETE_AUDIT_AR.md` و`PHASE1_STATUS_AR.md`.
2. راجع المرجع التجاري `docs/reference/Sleepee_Single_Source_Of_Truth_v1.0_Portable_Reference.md` قبل أي تغيير معماري.
3. استخدم Node.js 22+ وnpm 10+، ثم نفّذ `npm ci` و`npm run verify:all` و`npm run typecheck` و`npm run build` في بيئة تسمح بالوصول إلى npm registry.
4. Migration 037 تضيف Machine Master / Machine-aware Routing / Engineering Change / immutable Production Version snapshots؛ راجع preflight وverification وخطة التراجع.
5. جميع migrations 001–037 موسومة `REVIEW_ONLY`. لا تطبقها على Production. ابدأ بقاعدة Staging ونسخة احتياطية قابلة للاستعادة.
6. لا تعتمد BOM أو Routing أو خامات أو أزمنة أو معدلات ماكينات قبل إغلاق قرارات المصدر واعتماد مسؤول المصنع.

هذه Candidate للمراجعة وليست إصدار إنتاج. آخر بوابة محلية: 57/57 PASS، لكن TypeScript وVite Build لم يتحققا بسبب تعذر تنزيل الاعتماديات (`EAI_AGAIN`).
