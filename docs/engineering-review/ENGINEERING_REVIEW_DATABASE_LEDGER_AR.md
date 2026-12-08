# سجل اعتماد المراجعة الهندسية داخل Supabase — v2.1.4

## ما يقدمه
- جدول مرجعي ثابت لبنود قائمة المراجعة الـ393 المصدرة من بيانات staging في v2.1.3.
- سجل أحداث append-only يسجل `auth.uid()` والدور المستخرج من `get_current_user_role()` ووقت الخادم.
- لا يقبل RPC إلا Administrator أو Production Manager.
- لا يسمح بتعديل/حذف حدث بعد تسجيله؛ التصحيح يتم بحدث جديد مع بقاء التاريخ السابق.
- لا يسمح بالقيمة المعتمدة إلا مع `APPROVE_SOURCE_VALUE`، ويلزم المبرر والدليل.
- صلاحية القراءة للأدوار Administrator وProduction Manager وRead Only User.

## الملفات
- `supabase/proposed-migrations/20261208_034_engineering_review_approval_ledger_REVIEW_ONLY.sql`
- `supabase/operations/20261208_034_engineering_review_approval_ledger_PREFLIGHT_READ_ONLY.sql`
- `supabase/verification/20261208_034_engineering_review_approval_ledger_READ_ONLY.sql`
- `src/api/engineeringReviewApi.ts`

## قبل التطبيق
1. راجع أسماء الأدوار ووجود `get_current_user_role()` وامتيازات `auth.users` على Staging.
2. شغّل ملف Preflight للقراءة فقط.
3. راجع عدد صفوف المصدر وبصمة ملف CSV.
4. طبّق Migration على Staging فقط بعد موافقة مسؤول قاعدة البيانات.
5. شغّل Verification ثم اختبر مستخدمًا من كل دور، وتأكد من رفض anon ورفض أي دور غير مخول.
6. اختبر أن UPDATE وDELETE على سجل الأحداث مرفوضان، وأن RPC ينشئ حدثًا بهوية المستخدم الفعلية.

## الحدود
هذه الحزمة لا تطبق SQL تلقائيًا ولا تثبت أن migration متوافقة مع قاعدة Supabase الحية. بيانات المصدر seed تحفظ وصف المشكلة كما ورد في قائمة المراجعة، ولا تعني اعتماد قيمة أو ترحيلها إلى Material Master أو BOM أو Routing. لا يوجد اعتماد فني صحيح إلا بعد قرار موثق ومراجعة هندسية فعلية.
