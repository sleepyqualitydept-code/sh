# Sleepee — آخر نقطة استمرارية

**الإصدار البرمجي الحالي داخل هذه الحزمة:** `2.2.3-auth-core-readiness.1`  
**تاريخ الحزمة:** 2026-12-09  
**الحالة:** مصدر مطور قابل للمراجعة والمزامنة؛ ليس اعتماد Production.

## ترتيب القراءة في أي جلسة جديدة
1. هذا الملف.
2. `blueprint/MASTER_CONTINUATION_BLUEPRINT_AR.md`.
3. `blueprint/CURRENT_STATE_AND_EVIDENCE_AR.md`.
4. `blueprint/DECISION_LOG_AND_SCOPE_AR.md`.
5. `docs/quality/SLEEPEE_v2.2.3_AUTH_CORE_READINESS_AUDIT_AR.md`.
6. `docs/quality/SLEEPEE_SOURCE_SCOPE_COMPLIANCE_AR.md`.
7. راجع `evidence/` لسجلات التشغيل الفعلية، لا تعتمد على وصف شفهي.

## ما الذي تم تسليمه؟
- مشروع React/TypeScript/Vite الحالي مع تعديلات Auth/Core Table Check وإدارة الإصدار.
- اختبارات محلية جديدة وملفات تدقيق واستمرارية.
- فصل Patch 039 الديناميكي عن سلسلة ملفات التشغيل.
- الحفاظ على المشروع القديم كمرجع تصميم فقط، لا كمصدر لطبقة البيانات.

## نتائج مؤكدة داخل بيئة إعداد الحزمة
- `verify:all`: 61/61 PASS.
- source syntax: 73 ملفًا، 0 syntax errors باستخدام TypeScript 5.8.3 العالمي.
- `verify:release`: PASS.
- Migration pairing: 38/38 للملفات 001–038.
- Auth/Core diagnostics: 23 assertions PASS.
- Version consistency: 6 assertions PASS.

## حدود لا يجوز إخفاؤها
- `npm run typecheck` و`npm run build` لم يُثبتا؛ اعتماديات npm لم تتوفر في بيئة تجهيز الحزمة.
- لا يوجد اتصال حي بـSupabase في نتائج الفحص الحالية.
- بوابة الضمان العامة تبحث بالسيريال فقط؛ بحث الاسم/الهاتف يحتاج RPC آمنًا وضوابط إساءة، ولا يقرأ جدول العملاء مباشرة.
- لا توجد Migration نهائية آمنة قبل عمل جرد حي لمخطط Supabase ومطابقة 001–039.
- لا يوجد Backup/restore drill حي، ولا E2E على Staging، ولا اختبار طابعة فعلية.
- هناك تعارض نطاق بين المرجع الرسمي وبعض وحدات Supply Chain/Procurement/Warehouse الموجودة بالفعل؛ لا تُحذف ولا تُوسع قبل حسمه.
- بيانات BOM/Routing والخامات والأبعاد والأزمنة لا تُستكمل بالافتراض أو ببيانات Seed غير معتمدة.

## قواعد الجلسة التالية
- ابدأ من إصدار المصدر الموجود في الحزمة، ولا تطلب من المستخدم إعادة شرح المشروع.
- لا تُبدل التقنية: Supabase فقط.
- لا تنقل المشروع القديم أو طبقة التخزين المحلية منه.
- لا تُشغل SQL ولا تُنشئ Migration على أساس تخمين.
- لا تعتبر شاشة أو عقد اختبار دليلاً على E2E مكتمل.
- عند وجود قاعدة Supabase مستهدفة، نفذ جردًا للقراءة فقط واطلب Backup قابلًا للتحقق قبل صياغة migration نهائية.

## الملفات الرئيسية
- مشروع المصدر: `../` في حزمة GitHub، أو `02_BASELINE_CURRENT/` في حزمة الاستمرارية.
- ملفات SQL المقترحة: `supabase/proposed-migrations/`.
- ملف 039 المحجوز: `supabase/hold/`.
- استعلام preflight: `supabase/operations/`.
