# سير عمل قرارات المراجعة الهندسية — v2.1.3

## الهدف
تحويل قائمة المراجعة المصدرية إلى ملف قرارات مضبوط وقابل للتحقق، دون تعديل ملفات المصدر الأصلية أو ترحيل أي قيمة إلى البيانات التشغيلية.

## الملفات
- `artifacts/source-data-audit/engineering-review-queue.csv`: قائمة البنود المصدرية المفتوحة.
- `artifacts/source-data-audit/engineering-review-decisions-template.csv`: نسخة عمل تتضمن أعمدة القرار والمراجع والتاريخ والمبرر والدليل.
- `artifacts/source-data-audit/engineering-review-decision-validation.json`: آخر نتيجة تحقق من ملف القرارات.

## دورة الاستخدام
1. شغّل `npm run audit:source-staging` لإعادة بناء قائمة المراجعة من ملفات staging.
2. انسخ `engineering-review-decisions-template.csv` إلى ملف عمل مستقل، ولا تعدّل قائمة المصدر.
3. لكل قرار، املأ `decision` بقيمة واحدة من: `APPROVE_SOURCE_VALUE`, `REJECT_SOURCE_VALUE`, `REQUEST_CLARIFICATION`, `DUPLICATE_CONFIRMED`, `EXCLUDE_FROM_IMPORT`.
4. يجب إدخال `reviewer_name`, `decision_date` بصيغة `YYYY-MM-DD`, `rationale`, و`evidence_reference` لكل قرار مسجل.
5. عند `APPROVE_SOURCE_VALUE` فقط، أدخل `approved_value`. يجب تركه فارغًا في القرارات الأخرى.
6. احفظ نسخة العمل في مسار مستقل، ثم شغّل: `npm run validate:engineering-review-decisions -- path/to/your-decisions.csv`.
7. أصلح كل أخطاء التحقق وأعد تشغيله. لا تقم بتغيير `review_id` أو حذف صفوف أو تكرارها.

## الحواجز
- لا يعتبر المرشح الآلي أو القرار المسجل ترحيلًا تشغيليًا.
- لا ينفذ هذا المسار أي INSERT/UPDATE إلى Supabase.
- لا يتم اعتماد BOM أو Routing أو Material Master تلقائيًا.
- كل قرار يحتاج دليلًا مرجعيًا ومراجعًا وتاريخًا ومبررًا.
- يجب أن تتم الموافقة الهندسية النهائية حسب صلاحيات المصنع خارج ملف CSV، ثم ينفذ مسار ترحيل منفصل ومراجع بعد اختباره على Staging.

## ما لا يغطيه
هذا المسار لا يتحقق من صحة قرار المهندس من الناحية الفنية، ولا يثبت هوية المراجع، ولا يمثل توقيعًا إلكترونيًا أو سجل تدقيق غير قابل للتلاعب. هذه المتطلبات تحتاج سير موافقات موثقًا داخل Supabase مع RLS وهوية المستخدم وسجل أحداث غير قابل للتعديل.
