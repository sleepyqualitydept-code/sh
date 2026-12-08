# Sleepee v2.1.9 — Production Version Draft Editing Candidate

## ما أضيف
- تحرير مسودة Production Version الحالية بدل الاكتفاء بنسخ إعداداتها إلى مسودة جديدة.
- يسمح المحرر بتعديل الرمز وربط BOM وRouting المعتمدين وCAD المعتمد الاختياري ونوع خط الإنتاج.
- التعديل متاح للمسودات فقط، ولا يغير الإصدارات قيد المراجعة أو المعتمدة أو الموقوفة.
- تنفيذ الحفظ عبر RPC بصلاحية Administrator أو Production Manager، مع التحقق من أن المراجع الهندسية معتمدة وتتبع الموديل نفسه.
- إضافة سجل تدقيق لعملية تعديل المسودة.
- إضافة Migration 036 بصيغة REVIEW_ONLY مع ملف تحقق READ_ONLY؛ لم تُطبق على Supabase.

## حدود الإصدار
- Candidate / Review Only.
- لا يُسمح بالتعديل المباشر لجدول production_versions من الواجهة؛ يلزم نشر Migration 036 بعد مراجعة Staging.
- لم يتم اختبار اتصال Supabase حي أو RLS/Auth/Storage/Realtime.
- TypeScript وVite build لم يُثبتا بعد في هذا الإصدار.
- لا تتضمن هذه الإضافة اعتماد بيانات BOM أو Routing أو تغيير بيانات المصنع المصدرية.
