# Sleepee v1.7 — الحزمة الموحدة للمراجعة النهائية

**التصنيف:** Consolidated Source Candidate — ليست شهادة تشغيل Production.

## ابدأ هنا
1. `FINAL_PACKAGE_README_AR.md` — طريقة تركيب الحزمة ورفعها.
2. `docs/reference/Sleepee_Single_Source_Of_Truth_v1.0_Portable_Reference.md` — المرجعية التجارية الحاكمة؛ محفوظة دون تعديل.
3. `docs/quality/FINAL_RELEASE_STATUS_AR.md` — ما تم دمجه وما يظل محكومًا قبل التشغيل الحي.
4. `docs/phases/PHASE_DELIVERY_MATRIX_AR.md` — خريطة القبول.

## التقنية
React + TypeScript + Vite + Supabase فقط. لا Firebase ولا قاعدة بيانات بديلة ولا بيانات تشغيل افتراضية.

## أوامر المراجعة بعد تركيب الحزمة
```powershell
npm.cmd ci
npm.cmd run verify:release
npm.cmd run test:labels
npm.cmd run typecheck
npm.cmd run build
```

احتفظ بملف `package-lock.json` الحالي؛ لا تنشئه يدويًا ولا تستبدله بملف من مصدر آخر. لا ترفع `node_modules` أو `dist` أو `.env.local`.

## قاعدة البيانات والطباعة
ملفات SQL تحت `supabase/proposed-migrations/` تظل `REVIEW_ONLY`. لم تُنفذ على Supabase. لا تنقلها إلى `supabase/migrations` ولا تشغّلها على Production. حالة `Printed` تتطلب تأكيدًا من جهاز الطباعة الفعلي.
