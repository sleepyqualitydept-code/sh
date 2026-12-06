# تسليم Sleepee بين GitHub وGoogle AI Studio

1. ابدأ من أرشيف `SLEEPEE_v1.7.0-rc.2_FINAL_CONSOLIDATED_CANDIDATE.zip` بعد حفظ نسخة احتياطية.
2. ارفع محتوياته إلى المستودع `sleepyqualitydept-code/v1.7` والفرع `main`، بما في ذلك `package.json` و`package-lock.json` معًا.
3. شغّل GitHub Actions وانتظر نجاح `npm ci` و`verify:release` و`test:labels` و`typecheck` و`build`.
4. استورد نسخة GitHub المحدّثة إلى Google AI Studio. لا تعتبر نسخة AI Studio مستقلة عن GitHub؛ راجع أي تعديل في Git diff قبل اعتماده.
5. بعد ذلك فقط اربط Supabase وافحص المخطط الحي قبل اختيار أو تنفيذ أي SQL.

لا تنفذ ملفات `REVIEW_ONLY` تلقائيًا. يتطلب تغيير قاعدة البيانات مقارنة المخطط، نسخة احتياطية قابلة للاستعادة، بيئة اختبار، اختبار أدوار وصلاحيات، وموافقة صريحة.
