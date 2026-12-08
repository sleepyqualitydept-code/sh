# Sleepee v2.1.1 — Source Data Control Candidate

## التحسينات
- إضافة تدقيق آلي موحد لستة ملفات Source Staging مع تقارير JSON/Markdown.
- اكتشاف 301 مكون BOM غير مربوط، و37 حالة BOM مفتوحة، و40 حالة Routing مفتوحة، و7 خامات تحتاج مراجعة وصف، وكود قديم مكرر، و4 كميات BOM سالبة تحتاج قرارًا هندسيًا.
- منع تفسير صفوف الإجمالي/غير المسندة في أزمنة التشغيل كمنتجات.
- تثبيت قاعدة أن أوصاف التركيب لا تتحول تلقائيًا إلى CAD Layers.
- إدخال فحص Source Staging في مجموعة الاختبارات وبوابة الإصدار.
- جعل Release Gate يجمع كل النتائج حتى عند وجود فشل.

## التحقق
- `npm run verify:all`: 48/48 PASS.
- `verify:release`: PASS.
- Migration pairing: 33/33 PASS.
- Source syntax: 66 ملفًا، صفر أخطاء.
- TypeScript وVite Build لم ينجحا/لم يكتمل التحقق منهما لأن `npm ci` انتهى بمهلة، و`vite/client` و`vite` غير متاحين في بيئة الفحص.

## حدود الإصدار
بيانات المصدر لا تزال staging وغير معتمدة. لم تُنفذ SQL على Supabase، ولم يجر اختبار Staging حي أو نشر GitHub أو مزامنة Google AI Studio. هذه Candidate وليست Production Release.
