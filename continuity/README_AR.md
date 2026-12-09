# Sleepee — آخر نقطة استمرارية

**الإصدار البرمجي الحالي:** `2.4.0-industrial-erp-ui-redesign.1`  
**تاريخ الحزمة:** 2026-12-09  
**الحالة:** تصميم ERP شامل على مستوى المصدر جاهز لدورة قبول واحدة؛ لا يزال اعتماد Production وSupabase live reconciliation مفتوحين.

## ترتيب القراءة في أي جلسة جديدة
1. هذا الملف.
2. `blueprint/MASTER_CONTINUATION_BLUEPRINT_AR.md`.
3. `blueprint/CURRENT_STATE_AND_EVIDENCE_AR.md`.
4. `blueprint/DECISION_LOG_AND_SCOPE_AR.md`.
5. `../docs/quality/SLEEPEE_v2.4.0_INDUSTRIAL_ERP_UI_REDESIGN_AUDIT_AR.md`.
6. `../docs/deployment/SLEEPEE_FINAL_VALIDATION_AND_SCHEMA_RECONCILIATION_AR.md`.
7. راجع `evidence/` فقط للسجلات التي تسبق هذه الحزمة؛ لا تعتبرها نتائج قبول للإصدار 2.4.0.

## ما تم تسليمه
- إطار ERP موحد ومتنقل حسب الأدوار، وسياق صفحة وبحث شامل وإشعارات وقائمة مستخدم.
- تصميم تشغيلي موحد للوحة المؤشرات وجميع وحدات التصنيع والهندسة والتوريد والتنفيذ والتسلسل والطباعة والضمان وخدمة العملاء والاستبدال والتقارير والإدارة.
- مركز تخطيط إنتاج قائم على موارد المصنع والأقسام والماكينات: Gantt أسبوعي، توزيع وقت الحجز المحفوظ، حالة الموارد، queue، استثناءات وتفاصيل ماكينة.
- مركز مراقبة مصنع يستخدم أحداث التنفيذ وRPC المطابقة المتاحة في المصدر.
- دعم العربية RTL والإنجليزية LTR والفاتح/الداكن والاستجابة للموبايل.
- اختبار عقد تصميم مضاف إلى مجموعة `verify:all`.
- أمر قبول واحد `npm run release:acceptance` يثبت lockfile ويشغّل TypeScript ثم Vite ثم regression suite ويتوقف عند أول فشل.

## ما لم ندّعِه
- لم تُشغّل اختبارات TypeScript أو Vite أو regression على إصدار 2.4.0 في بيئة التجهيز.
- لم يتم فحص Supabase live أو تنفيذ SQL أو Migration.
- Gantt للقراءة فقط؛ إعادة الجدولة تنتظر RPC ذري معتمدًا.
- لا توجد بيانات وهمية؛ اعتمادات بيانات المصنع المفتوحة ما زالت مفتوحة.
- لا يوجد تأكيد على طابعة فعلية أو E2E أو Backup/Restore.

## بعد نجاح اختبار المصدر
شغّل `supabase/operations/release-freeze/SLEEPEE_RELEASE_SCHEMA_INVENTORY_READ_ONLY.sql` في مشروع Supabase الصحيح واحتفظ بنتيجة JSON الكاملة. بعدها تتم مطابقة المخطط وسجل migrations والوظائف والسياسات والملكية والصلاحيات قبل إعداد Migration واحدة للفروقات الفعلية. لا تشغّل 001–038 تلقائيًا، ولا تشغّل 039.

## قواعد الاستمرار
- Supabase فقط كخلفية.
- لا تخمين لخامات أو dimensions أو BOM أو Routing أو زمن تشغيل.
- لا حذف لوظائف موجودة دون تحليل واعتماد.
- لا تنفيذ SQL دون جرد وBackup/Restore ومراجعة وموافقة صريحة.
- تعديل التصميم وحده لا يتطلب Migration بعد تجميد schema.
