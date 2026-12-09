# سجل استمرارية Sleepee — السجل التاريخي حتى الإصدار 2.4.0

> **الحالة الأحدث:** المصدر الحالي هو `2.4.0-industrial-erp-ui-redesign.1`. هذا الملف يحتفظ بسجل الإصدارات التاريخية فقط. نقطة الاستئناف الرسمية الحالية في `continuity/README_AR.md` و`continuity/blueprint/`. دورة القبول المطلوبة: `npm run release:acceptance`. لم تُنفذ هذه الدورة ولم يحدث جرد Supabase حي أو تطبيق SQL على هذه الحزمة.

> **تنبيه:** كل ما يلي بعد هذا السطر محتوى تاريخي لإصدارات أقدم، ولا يمثل وصفًا للحالة الحالية إلا إذا أشار صراحةً إلى خلاف ذلك.


## الإصدار الحالي
`2.2.1-machine-routing-change-snapshot-candidate` — نسخة تطوير مرشحة مبنية على v2.2.0، وليست اعتماد Production.

## أساس الاستكمال الحالي
الخط الأساسي هو `SLEEPEE_v2.2.0_PHASE1_ENGINEERING_REVIEW_CANDIDATE` وتقرير `SLEEPEE_v2.2.0_COMPLIANCE_AUDIT_AR`. تم الحفاظ على SSoT والهيكل الحالي، وإضافة Machine Master / Machine-aware Routing / Production Version Snapshot / Engineering Change. تفاصيل التنفيذ والاختبارات والبوابات المفتوحة في `docs/quality/SLEEPEE_V2_2_1_COMPLETE_AUDIT_AR.md`.

## سجل تاريخي
الفقرات التالية سجل تاريخي للتغييرات السابقة، وليست وصفًا للإصدار الحالي.

## الإصلاح الرئيسي
أضيفت قراءة Supabase مقسمة إلى صفحات حتمية لمنع اقتطاع بيانات كبيرة عند حدود الصفوف الثابتة. تم ربطها بالمخزون والحجوزات والدفعات والخطط وأوامر الإنتاج والـ Routing والجدولة وحركات المخزون وBOM ومتطلبات MRP وسجلات PR/PO/GRN والمواد الخام.

## اختبارات الإصدار
- `npm run verify:all` — يتضمن 41 فحصًا بعد إضافة pagination regression test.
- `node scripts/verify-release.mjs`.
- `node scripts/test-source-syntax.mjs`.
- `node scripts/test-migration-pairing.mjs`.
- TypeScript/Vite build غير متحققين لأن `npm ci` انتهى بمهلة، و`vite/client` غير متاح.

## حدود إلزامية
- migrations 001–030 تظل REVIEW_ONLY ولم تطبق.
- Supabase live / RLS / Auth / Storage / Realtime غير متحقق.
- GitHub push وGoogle AI Studio sync لم ينفذا.
- نموذج مخزون المنتج التام وتقييمه ما زال يحتاج اعتماد مالك المشروع.
- بيانات BOM/Routing المصدرية غير المحسومة لا تعتمد آليًا.
- الالتقاط الذري للحجز إلى الموقع والدفعة ما زال يتطلب schema حيًا واختبار Staging.

## المراجع
- `docs/quality/SLEEPEE_V1_16_0_FINAL_INTEGRATION_AUDIT_AR.md`
- `docs/deployment/SUPABASE_STAGING_AND_RELEASE_RUNBOOK_AR.md`
- `FINAL_PACKAGE_README_AR.md`

## 2026-12-07 — Sleepee v2.0 integrated development started
- Base: inspected `SLEEPEE_v1.16.0_INTEGRATED_FINAL_CANDIDATE.zip` source, migrations, APIs and verification suite.
- Added five-bundle evidence-based factory operational readiness matrix in the Supply Chain workspace.
- Added read-only status evaluator and bilingual UI, plus four scenario tests.
- Local validation: `verify:release` PASS; `verify:all` 42/42 PASS; source syntax 65 files / 0 errors.
- `npm ci` timed out twice; TypeScript and Vite production build remain NOT RUN.
- No SQL migrations created/applied. No Supabase staging, GitHub remote push, or Google AI Studio sync performed.
- This is the first integrated v2.0 development batch, not final factory certification.

## v2.0.2 update — 8 Dec 2026
- Added routing-linked material pick tickets, physical pick confirmation, department dispatch, atomic inventory issue posting, partial department receipts and append-only custody events.
- Added Supabase proposed Migration 031 plus read-only preflight and verification scripts; all REVIEW_ONLY and unapplied.
- Added integrated `MaterialDepartmentHandoffPanel` in Supply Chain Planning and four RPC API wrappers.
- Local verification: `verify:release` PASS; `verify:all` 44/44 PASS; source syntax 66 files / 0 errors; migration pairing 31/31 PASS.
- `npm ci` timed out; TypeScript typecheck and Vite build NOT RUN. Supabase live validation NOT RUN.

## 2026-12-08 — Sleepee v2.0.3 security hardening
- تم تدقيق دورة Material Pick / Dispatch / Department Custody في API وواجهة التشغيل وMigration 031.
- أضيف إدخال الكمية الملتقطة فعليًا لدعم الالتقاط الجزئي.
- تم التحقق من حالة أمر الإنتاج عند الإنشاء وعند الصرف، ومن صلاحية Routing Step عند الترحيل.
- أضيفت حواجز API للـ UUID والكمية finite والملاحظات، وترتيب حتمي لقراءة الطلبات.
- تم منع التحديثات القديمة للواجهة ومعالجة فشل refresh بعد نجاح RPC دون وصف العملية بأنها فشلت.
- `verify:release` PASS؛ `verify:all` 44/44 PASS؛ source syntax 66/0؛ migration pairing 31/31 PASS.
- TypeScript/Vite وPostgreSQL/Supabase live لم تنفذ/تتحقق في هذه البيئة. Migration 031 ما زالت REVIEW_ONLY. لم يحدث GitHub push أو Google AI Studio sync.


## 2026-12-08 — Sleepee v2.0.4 integrated hardening
- Base: uploaded `SLEEPEE_v2.0.3_SECURITY_HARDENED_INTEGRATED_CANDIDATE.zip`.
- Fixed open-ticket over-allocation against a single material reservation under concurrent ticket creation.
- Draft ticket lines now hold zero actual picked quantity until physical confirmation.
- Added database-side finite numeric and five-decimal precision validation aligned with `numeric(16,5)`.
- Dispatch now fails closed if the ticket line is missing/inconsistent or the inventory ledger transaction was not posted.
- Added safe cancellation for draft tickets only before physical picking; cancelled draft quantities no longer occupy reservation capacity.
- Added UUID and numeric precision guards to the API; added cancel action to the handoff UI.
- Expanded Migration 031 read-only preflight and verification; migration remains REVIEW_ONLY.
- Local verification: `verify:release` PASS; `verify:all` 44/44 PASS; source syntax 66 files / 0 errors; migration pairing 31/31 PASS; material handoff contract 30 assertions PASS.
- `npm ci` timed out; TypeScript typecheck and Vite build remain NOT RUN. PostgreSQL/Supabase live, RLS/Auth/Storage/Realtime remain NOT VERIFIED. No GitHub push or Google AI Studio sync.
- Status: integrated hardened candidate, not production-certified.


## 2026-12-08 — Sleepee v2.0.5 department shortage control
- Base: v2.0.4 integrated hardened candidate.
- Added cumulative department shortage reporting against dispatched-but-not-received quantity, with row-level locking, finite/precision guards, append-only custody event and audit log. Shortage is a custody variance only; it does not adjust stock or approve scrap.
- Department receipt is now capped by dispatched quantity less both received and shortage-reported quantities; a shortage cannot later be received again through the same ticket.
- Added bilingual shortage controls and a visible shortage quantity in the department handoff register.
- Added Migration 032, read-only preflight/verifier and 13 contract assertions; migration is REVIEW_ONLY and unapplied.
- Live PostgreSQL/Supabase, TypeScript build and Vite build remain unverified in this environment.


## 2026-12-08 — Sleepee v2.1.1 Source Data Control
- Base: v2.1.0 release gate candidate.
- Added RFC4180-style CSV source staging audit for all six factory staging files and regression test; integrated into verify:all and release:gate.
- Audit found 251 raw materials, 1,260 BOM component rows, 41 model review rows, 43 time rows, 23 model specs and 272 construction sections.
- Approval blockers: 301 BOM rows unmapped, 37 BOM reviews open, 40 Routing reviews open, 7 Arabic material names unresolved, one duplicated old material code, 4 negative BOM quantities requiring engineering disposition, and 2 non-product time rows.
- Release Gate now continues collecting evidence after failures.
- Local verification: verify:release PASS; verify:all 48/48 PASS; migration pairing 33/33 PASS; source syntax 66/0.
- `npm ci` timed out. TypeScript is blocked by missing `vite/client`; Vite build blocked because `vite` is unavailable. Supabase live and factory approvals remain NOT VERIFIED.
- No migrations applied, no GitHub push, no Google AI Studio sync.

## 2026-12-08 — Sleepee v2.1.2 Engineering Review Queue
- تم إنشاء قائمة مراجعة CSV من ملفات source staging الستة: 393 قرارًا مفتوحًا موزعًا على ربط BOM، الكميات السالبة، مراجعات BOM/Routing، الأسماء العربية، الأكواد القديمة المكررة، وصفوف أزمنة التشغيل غير المسندة.
- كل القرارات مصدّرة بحالة OPEN مع ملف المصدر ورقم الصف والدليل والجهة المقترحة؛ لم تتغير ملفات المصدر ولم يتم اعتماد أي سجل تشغيلي.
- تم ربط اختبار سلامة قائمة المراجعة ببوابة الإصدار، وجعل رقم الإصدار في تقرير البوابة يُقرأ من package.json.
- نتائج التحقق: 48/48 regression checks، و33/33 migration pairing، و66 source files syntax PASS، وrelease structure PASS.
- TypeScript وVite Build لم ينجحا في بيئة العمل الحالية بسبب عدم توفر التبعيات بعد تعذر npm ci؛ TypeScript أظهر غياب vite/client وVite غير موجود. هذا لا يثبت وجود أخطاء TypeScript في الكود ولا يثبت نجاح البناء.
- لا تزال موافقة بيانات المصنع، وتشغيل Supabase Staging وRLS/Auth/Storage/Realtime، واختبارات الأجهزة والنسخ الاحتياطي خارج نطاق التنفيذ المحلي.


## 2026-12-08 — Sleepee v2.2.1 Machine / Routing / Engineering Change
- Base: uploaded v2.2.0 Phase 1 Engineering Review Candidate and compliance audit.
- Added machine master UI for machine records, capabilities, capacity rates, shifts and downtime; no factory rates or machine records are fabricated.
- Added machine assignment and capability selection to Routing operations, plus alternative-machine priority and preferred-alternative controls.
- Added Migration 037: database-side routing/machine compatibility guards, one preferred alternative per step, immutable approved Production Version engineering snapshots, order-line snapshot inheritance, and controlled Engineering Change lifecycle with append-only event history.
- Added migration preflight, post-deployment verification and non-destructive rollback plan. All remain REVIEW_ONLY.
- Local verification: `verify:release` PASS; `verify:all` 57/57 PASS; source syntax 73 files / 0 errors; migration pairing 37/37 PASS; v2.2.1 engineering controls 49 assertions PASS.
- `npm ci` blocked by npm registry DNS failure (`EAI_AGAIN`); TypeScript and Vite Build NOT VERIFIED. Supabase live/RLS/Auth/Storage/Realtime, physical printer, factory signoff and external sync remain NOT VERIFIED / NOT RUN.
- Factory source queue remains 393 unresolved decisions; no operational source values were invented.
- Status: v2.2.1 development candidate, not production-certified.
