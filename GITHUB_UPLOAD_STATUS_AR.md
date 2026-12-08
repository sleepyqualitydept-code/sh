# حزمة رفع Sleepee v2.2.1 إلى GitHub

هذه الحزمة هي مصدر المشروع المرشح للرفع، وليست نسخة منشورة أو معتمدة للإنتاج.

## النسخة
`2.2.1-machine-routing-change-snapshot-candidate`

## نتائج تحقق محلية
- `npm.cmd ci --no-audit --no-fund`: نجح، وتم تثبيت 71 حزمة.
- `npm.cmd run typecheck`: نجح دون أخطاء TypeScript.
- `npm.cmd run build`: نجح باستخدام Vite 8.4.1، وتم تحويل 1801 module وإنشاء `dist`.
- بقيت تحذيرات حجم JavaScript chunk والاستيراد الديناميكي غير الفعال؛ لم تمنع البناء.
- فحوص المشروع المسجلة: 57/57، و37/37 مطابقة Migration/Verification، و49 assertion لضوابط v2.2.1.

## قبل الرفع
1. فك ضغط مجلد `sleepee_work` إلى مكان العمل.
2. لا ترفع ملف `.env` أو أي مفاتيح/كلمات مرور. الموجود هنا `.env.example` فقط.
3. لا تستبدل مستودع `sleepyqualitydept-code/v1.7` القديم مباشرة؛ نسخته المنشورة حاليًا `1.7.0-rc.2`. راجع حالة Git والفرع والـ remote أولًا، ثم ارفع v2.2.1 في فرع مستقل أو مستودع مستقل بعد تأكيد الوجهة.
4. لا ترفع `node_modules` أو `dist`؛ يعاد إنشاؤهما محليًا بأوامر npm.

## حدود الاعتماد
- هذه Candidate وليست Production Ready.
- جميع migrations من 001 إلى 037 تظل `REVIEW_ONLY` ولم تُطبق.
- فحص PostgreSQL الفعلي وSupabase Staging وRLS/Auth/Storage/Realtime والطابعة الفعلية لم تكتمل.
- قرارات مراجعة بيانات المصنع ما زالت مفتوحة؛ لا تعتمد BOM أو Routing أو أزمنة غير معتمدة.

المرجع التجاري والهندسي المعتمد داخل المشروع: `docs/reference/Sleepee_Single_Source_Of_Truth_v1.0_Portable_Reference.md`.
