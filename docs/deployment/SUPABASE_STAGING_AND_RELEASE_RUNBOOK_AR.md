# دليل بوابة Supabase Staging والتسليم

## قواعد غير قابلة للتجاوز
- استخدم مشروع Supabase منفصلًا للاختبار، ولا تستخدم Production في التحقق الأول.
- لا تعتبر ملفات `proposed-migrations` مطبقة لمجرد وجودها في ZIP.
- راجع schema الحالي قبل كل migration، وتأكد من عدم وجود اختلاف أو تنفيذ سابق.
- لا تنفذ migration إذا فشل preflight أو verifier أو ظهر اختلاف غير مفهوم.
- احتفظ بنسخة احتياطية وخطة رجوع معتمدة قبل أي تغيير على قاعدة حقيقية.

## التسلسل
1. أنشئ Supabase Staging منفصلًا واضبط Auth ومستخدم Administrator بطريقة آمنة.
2. أدخل `VITE_SUPABASE_URL` و`VITE_SUPABASE_ANON_KEY` في بيئة محلية غير مرفقة بالحزمة.
3. افحص extensions وschemas والجداول والأعمدة والفهارس والدوال والسياسات الحالية.
4. طابقها مع migrations 001–038 وملفات `supabase/verification` و`supabase/operations`.
5. نفذ preflight لكل migration على Staging، ثم راجع SQL يدويًا، ثم طبّق migration واحدة في كل مرة بعد موافقة المالك.
6. نفذ verifier المقابل وسجل النتيجة ووقت التنفيذ ونسخة schema.
7. اختبر الأدوار السبعة وRLS وRPC وStorage buckets (`labels`, `service`, `warranty`) وRealtime.
8. نفذ حالات الاختبار الطرفية في تقرير `docs/quality/SLEEPEE_V2_2_2_SECURITY_AUDIT_AR.md` وسجل الأدلة.
9. لا تنقل إلى Production إلا بعد قبول مالك المشروع وتوفر نسخة احتياطية وخطة رجوع.
10. راجع Migration 037 الخاصة بالماكينات والبدائل واللقطات الهندسية وEngineering Change، ونفذ preflight والـverifier المقابلين على Staging فقط.
11. راجع Migration 038 الخاصة بإغلاق ثغرات NULL في فحوص أدوار SECURITY DEFINER وتقييد Global Search. طابق تعريفات الدوال وACL مع قاعدة Staging قبل الموافقة.
12. بعد اجتياز البوابات، ارفع commit إلى GitHub ثم حدّث Google AI Studio من المستودع المتصل وتحقق من commit المتزامن.

## متغيرات البيئة
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

لا تضع `service_role` key في المتصفح أو `.env` المرفق أو GitHub.

## نتيجة الإصدار الحالي
لم يتم تطبيق أي migration، ولم يتم اختبار Staging أو Production، ولم يتم push إلى GitHub أو مزامنة Google AI Studio. هذا الدليل إجراء تسليم لاحق وليس إثباتًا على تنفيذ هذه الخطوات.

