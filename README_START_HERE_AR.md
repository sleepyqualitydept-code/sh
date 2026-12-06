# Sleepee v1.7.0-rc.2 — ابدأ من هنا

**الحالة:** مرشح مصدر موحد للرفع والمراجعة. لم يُعتمد للتشغيل الحي.

## المرجعية
1. `docs/reference/Sleepee_Single_Source_Of_Truth_v1.0_Portable_Reference.md` — المرجعية التجارية الحاكمة، محفوظة دون تعديل.
2. `docs/reference/Sleepee_Owner_Clarifications_Addendum_v1.0_DRAFT_AR.md` — توضيحات المالك ومصادر التشغيل، دون تغيير المرجعية الأصلية.
3. `docs/quality/FINAL_RELEASE_STATUS_AR.md` — ما تم تعديله وما لا يزال يحتاج تحققًا أو اعتمادًا.
4. `UPLOAD_GUIDE_AR.md` — طريقة رفع الحزمة.

## التقنية
React + TypeScript + Vite + Supabase فقط. لا Firebase ولا قاعدة بيانات بديلة ولا بيانات تشغيل افتراضية.

## فحوصات المشروع
```powershell
npm.cmd ci
npm.cmd run verify:release
npm.cmd run test:labels
npm.cmd run typecheck
npm.cmd run build
```

`package.json` و`package-lock.json` مضمّنان معًا في الأرشيف. لا ترفع `node_modules` أو `dist` أو `.env.local`.

## قاعدة البيانات والطباعة
ملفات SQL تحت `supabase/proposed-migrations/` تظل `REVIEW_ONLY`. لا تنفذها على Supabase قبل فحص المخطط الحي والنسخ الاحتياطي والموافقة. حالة `Printed` لا تسجل إلا بعد تأكيد مادي حقيقي من تكامل الطباعة.
