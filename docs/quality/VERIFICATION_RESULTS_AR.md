# نتائج تاريخية — Sleepee v1.7.0-rc.2

> هذا التقرير تاريخي لإصدار rc.2 وليس تقرير تحقق للحزمة v1.8.8. كان اختبار labels في ذلك الإصدار يعتمد على حزمة TypeScript 6 wrapper غير لازمة؛ أزيلت من v1.8.8 وأصبح الاختبار يستخدم حزمة `typescript` المعلنة. راجع `V1_8_8_VERIFICATION_RESULTS_AR.md` لنتائج الحزمة الحالية.

## الفحوصات التي نُفذت على الحزمة النهائية

| الفحص | النتيجة | التفاصيل |
|---|---|---|
| `node scripts/verify-release.mjs` | PASS | 19 فحصًا آليًا؛ شمل الأدوار، عقود RPC، علاقات API، عدم وجود SQL هدّام، ضوابط الطباعة والدفعات والضمان، metadata JSONB، نطاق البحث وRLS، Realtime، واكتمال dependency closure. |
| Lockfile dependency closure | PASS | 135 مسار حزمة ضمن `package-lock.json`. |
| ZIP integrity | PASS | تم فحص سلامة الأرشيف الأصلي قبل التعديل. |
| `npm ci` | NOT COMPLETED | انتهت مهلة التثبيت. محاولة offline فشلت لأن tarball الخاص بـ`vite@8.4.1` غير موجود في cache. |
| `test:labels` | BLOCKED | لم يبدأ الاختبار؛ تعذر تحميل `@typescript/typescript6` بسبب عدم اكتمال تثبيت الاعتماديات. |
| `typecheck` | NOT RUN | لا يوجد تثبيت اعتماديات مكتمل. |
| `build` | NOT RUN | لا يوجد تثبيت اعتماديات مكتمل. |
| GitHub Actions | NOT RUN | يلزم رفع الحزمة وتشغيل CI على commit الجديد. |

## التحقق من التعديلات في rc.2
- `print_jobs.job_metadata` JSONB أضيف إلى مخطط التأسيس المقترح، وتستخدمه RPC حالة الطباعة وواجهات قراءة/إنشاء المهام.
- قراءة metadata تدعم الرجوع إلى السجلات القديمة التي كان فيها JSON داخل `printer_name`؛ الكتابة الجديدة تحفظ اسم الطابعة منفصلًا.
- سياسة قراءة ملفات المستخدمين لا تمنح خدمة العملاء أو مدير الضمان وصولًا شاملًا إلى ملفات جميع المستخدمين.
- `global_search` يقيد نتائج أوامر الإنتاج والدفعات بأدوار الإنتاج والطباعة.
- ملف Realtime المقترح يضيف فقط `production_orders` و`production_batches` و`service_cases` و`replacement_requests` و`serial_numbers` إلى publication الموجودة، ويتوقف برسالة واضحة إذا غابت publication أو أي من الجداول.

## غير متحقق
- PostgreSQL/Supabase deployment، Auth، RLS، RPC، Storage، وRealtime الفعلي.
- اختبار المعاملات المتزامنة للأوامر والدفعات والسيريالات.
- POS/الفواتير، OTP، قواعد نقل الضمان في الاستبدال، والطباعة الفيزيائية.
- اعتماد BOM/Routing وبيانات مصادر المصنع.

ملفات `supabase/proposed-migrations/` تظل `REVIEW_ONLY`. هذه النتائج لا تعني أن قاعدة البيانات قد تم إنشاؤها أو تحديثها.
