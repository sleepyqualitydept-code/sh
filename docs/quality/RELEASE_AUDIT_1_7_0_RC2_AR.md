# مراجعة المصدر المجمعة — Sleepee v1.7.0-rc.2

هذه المراجعة تخص أرشيف المصدر المرفوع كأساس العمل وملفي `package.json` و`package-lock.json` المصاحبين له. راجع `FINAL_RELEASE_STATUS_AR.md` للحالة والقيود، و`VERIFICATION_RESULTS_AR.md` لنتائج الأوامر الفعلية.

## التعديلات الفنية
- print job metadata أصبحت JSONB منفصلة عن `printer_name`.
- تضييق رؤية ملفات المستخدمين إلى صاحب الحساب وAdministrator.
- تضييق البحث الشامل عن أوامر الإنتاج والدفعات إلى أدوار الإنتاج والطباعة.
- ترحيل Realtime مقترح ومشروط للجداول الخمسة التي يشترك فيها التطبيق.
- ملفا package وlockfile موحدان إلى الإصدار 1.7.0-rc.2.

## حدود الاعتماد
`verify:release` نجح. التثبيت الكامل والاختبارات المعتمدة على الاعتماديات والبناء لم تكتمل في هذه البيئة. SQL لم ينفذ، ولم يتم فحص Supabase الحي أو اختبار Zebra. لذلك الحزمة مرشح مصدر للرفع إلى GitHub وCI، وليست Production-Ready.

المرجعية التجارية الحاكمة `Sleepee_Single_Source_Of_Truth_v1.0_Portable_Reference.md` محفوظة دون تعديل. ملفات SQL المقترحة تظل `REVIEW_ONLY`.
