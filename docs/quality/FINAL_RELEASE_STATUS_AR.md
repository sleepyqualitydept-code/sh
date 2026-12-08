# الحالة الحالية للإصدار — Sleepee v1.11.4

**الإصدار الحالي:** `1.11.4-integration-candidate`.

**الحالة:** حزمة تكامل موحدة للمشروع الحالي؛ ليست شهادة Production ولا إثبات تشغيل حي.

- نقطة الانطلاق هي v1.11.1 الفعلية، مع إضافة مشغل تحقق محلي موحد `npm run verify:all` وسجل استمرارية وتسليم وسجل تدقيق وإغلاق، وبوابة GitHub Actions موحدة لتثبيت الاعتماديات وتشغيل الاختبارات ثم Typecheck وBuild.
- المرجع التجاري الأصلي SSoT v1.0 محفوظ دون تعديل، والأدوار السبعة محفوظة.
- النطاق الوظيفي الموروث يتضمن البحث الشامل، الإشعارات، خدمة العملاء 360، تقارير الاستبدال والطباعة، التصنيع والتخطيط والمشتريات والمخزون وBOM/CAD والضمان.
- الاختبارات المحلية العشرة تشغل بالتتابع من أمر واحد؛ نجاحها لا يعادل typecheck/build أو اختبارًا حيًا.

**NOT PRODUCTION CERTIFIED:** `npm ci` لم يكتمل في بيئة التجهيز؛ TypeScript Typecheck وVite Build غير متحققين. لم تُنفذ migrations 001–018 على Supabase ولم تختبر RLS/Storage/Realtime على Staging. لم تختبر طباعة Zebra فعليًا. بيانات BOM/Routing والسياسات التجارية المفتوحة ما زالت تحتاج اعتمادًا.

اقرأ بالترتيب: `V1_11_3_RELEASE_CONTINUITY_AND_CONTROL_AR.md`، `V1_11_3_AUDIT_AND_REMAINING_REGISTER_AR.md`، `V1_11_1_VERIFICATION_RESULTS_AR.md`، `V1_11_1_SCOPE_AND_REMAINING_REGISTER_AR.md`، `OWNER_DECISIONS_REQUIRED_V1_11_AR.md`.

لا يوجد رفع GitHub أو مزامنة Google AI Studio أو تعديل Supabase من هذه الجلسة.
