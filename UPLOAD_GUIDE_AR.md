# دليل رفع حزمة Sleepee v1.7.0-rc.2

## 1. إعداد نسخة الرفع
1. احتفظ بنسخة احتياطية من مجلد المستودع الحالي.
2. فك `SLEEPEE_v1.7.0-rc.2_FINAL_CONSOLIDATED_CANDIDATE.zip` في مجلد منفصل.
3. ارفع محتويات المجلد إلى المستودع `sleepyqualitydept-code/v1.7` والفرع `main` مع الحفاظ على بنية المجلدات.
4. ارفع `package.json` و`package-lock.json` معًا؛ ملف القفل مضمّن في الأرشيف ومطابق لإصدار الحزمة.
5. لا ترفع `.env.local` أو ملفات أسرار أو `node_modules` أو `dist`.

## 2. التحقق بعد الرفع
يجب أن تنجح GitHub Actions في أوامر `npm ci` و`verify:release` و`test:labels` و`typecheck` و`build`. لا تعتبر نجاح فحص المصدر وحده دليلًا على سلامة قاعدة البيانات الحية.

## 3. Google AI Studio
بعد نجاح CI، استورد نسخة GitHub المحدثة إلى Google AI Studio. لا تطلب منه إعادة بناء المشروع؛ المصدر المرفوع هو النسخة المرجعية. أي تعديل لاحق يجب مراجعته في Git diff ثم إعادته إلى GitHub.

## 4. Supabase
لا تنفذ SQL عند مجرد رفع الكود. بعد الربط، افحص الجداول والدوال والسياسات والامتيازات وStorage وRealtime أولًا، وخذ نسخة احتياطية قابلة للاستعادة. ملفات SQL الحالية في `supabase/proposed-migrations/` مقترحة فقط وتحمل `REVIEW_ONLY`.
