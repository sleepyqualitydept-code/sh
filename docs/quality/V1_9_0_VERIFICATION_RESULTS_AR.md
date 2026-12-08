# نتائج التحقق — Sleepee v1.9.0 Integration Candidate

تاريخ الإعداد: 7 ديسمبر 2026. النتائج أدناه تخص ملفات المشروع في بيئة التجهيز فقط.

| الفحص | النتيجة | حدودها |
|---|---|---|
| `node scripts/verify-release.mjs` | PASS | فحص ساكن لعقود المصدر وSQL المقترح وSSoT وlockfile |
| `node scripts/test-label-geometry.mjs` | PASS | 9 أحجام صحيحة، 99 عنصرًا، 5 قيَم غير صحيحة مرفوضة، واختبار عنصر خارج حدود الملصق |
| `node scripts/test-source-syntax.mjs` | PASS | 58 ملف TS/TSX، صفر أخطاء Syntax من TypeScript transpile API المتاح عالميًا (5.8.3) |
| `node scripts/test-operational-guardrails.mjs` | PASS | 21 فحصًا لحالة الطابعة، التاريخ، الملاحة، PII exports، PDF print path، وإيقاف/إلغاء/استئناف الخطة والحجوزات والتزامن |
| تطابق package/lockfile وإغلاق مسارات الاعتماديات | PASS | فحص ساكن لـ133 مسارًا في lockfile |
| `npm ci` | غير مكتمل | انتهى بمهلة في بيئة الإعداد |
| `npm run typecheck` | غير متحقق | لا توجد dependencies مثبتة كاملة |
| `npm run build` | غير متحقق | لا توجد dependencies مثبتة كاملة |
| PostgreSQL parse/execute لـMigration 015 | غير متحقق | لا يوجد PostgreSQL محلي أو Supabase Staging في هذه الجلسة |
| Supabase RLS/Auth/Storage/Realtime | غير متحقق | لم يتم الوصول إلى قاعدة حية |
| Zebra ZD220 / Browser Print | غير متحقق | لا يوجد جهاز فعلي متصل |
| camera / microphone / speech API | غير متحقق على جهاز حقيقي | التحقق هنا ساكن فقط |

## Migration 015

الملفات:
- `supabase/proposed-migrations/20261207_015_auto_release_cancelled_order_reservations_v1_9_REVIEW_ONLY.sql`
- `supabase/operations/20261207_015_auto_release_cancelled_order_reservations_preflight_READ_ONLY.sql`
- `supabase/verification/20261207_015_auto_release_cancelled_order_reservations_verify_REVIEW_ONLY.sql`
- `supabase/operations/20261207_015_auto_release_cancelled_order_reservations_rollback_FUNCTION_ONLY_REVIEW_ONLY.sql`

التصميم المقصود:
- RPC حجز المخزون يقفل أمر الإنتاج أولًا ثم بند الخطة `FOR SHARE` قبل قفل رصيد المادة/المخزن؛ هذا يمنع بدء حجز متزامن مع الإلغاء/الإيقاف.
- RPC تحويل الخطة إلى أمر إنتاج يقفل رأس الخطة `FOR UPDATE` ويقفل بنودها `FOR SHARE`، لمنع إنشاء أمرين لنفس الخطة أو تزامن إنشاء الأمر مع إيقاف/إلغاء بند. فحص Preflight 015 يشمل الآن أعمدة كل جداول النسخة الهندسية وسطر أمر الإنتاج التي يقرأها RPC البديل.
- إذا ارتبط بند الخطة بأمر إنتاج، تمنع RPC تغيير حالة البند مباشرة؛ تتم الإدارة من شاشة أمر الإنتاج حتى لا يتحرر الحجز ويظل الأمر قابلًا للتنفيذ.
- Rollback يعيد تعريف RPC حجز المخزون السابقة من migration 010 وRPC إنشاء الأمر من الخطة من migration 007، دون ترك نسخ v1.9 المعدلة بعد التراجع.
- إلغاء أمر الإنتاج يفك الرصيد غير المصروف للحجوزات المرتبطة مباشرة بالأمر أو ببنود الخطة المرتبطة به.
- وضع بند الخطة على `on_hold` أو `cancelled` يفك الرصيد غير المصروف المرتبط بالبند.
- لا تتغير الكمية المصروفة `quantity_issued`، ولا تُحذف أي حركة مخزون أو سجل تدقيق.
- صلاحيات تغيير الحالة محكومة بـAdministrator وProduction Manager عبر RPC.
- استئناف بند `on_hold` إلى `approved` لا يعيد الحجز تلقائيًا؛ الحجز يتم صراحةً بعد مراجعة الرصيد.

**مهم:** Migration 015 لم تُنفذ ولم يُثبت سلوك الـtrigger على قاعدة بيانات حقيقية. يجب تشغيل Preflight أولًا على Staging، ثم تنفيذ اختبارات على حالات صفر/جزئي/كامل للصرف، تكرار الطلب، والتزامن، ثم Verification. لا تفترض أن migration متوافقة مع Supabase الحي قبل تلك الخطوات.

## بوابة الضمان
صفحة `/verify` مثبتة كمسار عام مستقل عن AuthProvider وتستخدم `public_verify_warranty`. الاختبارات الساكنة تتأكد من عدم استخدام الجداول الداخلية مباشرة وعدم ظهور customer PII. يظل إثبات الكاميرا والصوت ومزود Speech Recognition ومسار HTTPS اختبار جهاز لا يمكن استنتاجه من Syntax.

## نزاهة المرجعية
تم فحص SHA-256 للملف المرجعي الأصلي ومقارنته بالقيمة المعتمدة في فاحص الإصدار؛ تطابق. لم يتم تعديل SSoT.

لم يتم تنفيذ SQL على Supabase الحي، أو رفع المشروع إلى GitHub، أو مزامنته مع Google AI Studio.
