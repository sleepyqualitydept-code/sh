# ابدأ من هنا — Sleepee 2.4.0 Industrial ERP Workspace Redesign

**الإصدار:** `2.4.0-industrial-erp-ui-redesign.1`  
**الحالة:** تسليم تصميم شامل على مستوى المصدر؛ ينتظر دورة قبول موحدة ومطابقة Supabase الحية. ليس اعتماد Production.

## ترتيب القراءة
1. `continuity/README_AR.md` — آخر نقطة استمرارية.
2. `continuity/blueprint/MASTER_CONTINUATION_BLUEPRINT_AR.md` — المرجع المعماري وقرارات المشروع.
3. `docs/reference/Sleepee_Single_Source_Of_Truth_v1.0_Portable_Reference.md` — مرجع الأعمال الحاكم.
4. `RELEASE_NOTES_v2.4.0_INDUSTRIAL_ERP_UI_REDESIGN_AR.md` — نطاق إعادة التصميم.
5. `docs/quality/SLEEPEE_v2.4.0_INDUSTRIAL_ERP_UI_REDESIGN_AUDIT_AR.md` — مكونات التصميم وحدوده.
6. `docs/deployment/SLEEPEE_FINAL_VALIDATION_AND_SCHEMA_RECONCILIATION_AR.md` — تسلسل الاختبار والجرد.

## ماذا تغير؟
- إطار ERP موحد: شريط أوامر، مسار الصفحة، بحث شامل، إشعارات، قائمة مستخدم، تنقل حسب الدور، ودعم الهاتف.
- لوحة مؤشرات تشغيلية بالإجراءات المسموحة حسب الدور وسجل الأحداث الفعلي.
- مركز مراقبة مصنع مبني على أحداث تنفيذ فعلية ومطابقة المواد مع BOM.
- مركز تخطيط إنتاج مرئي حسب الأقسام والماكينات، Gantt أسبوعي، توزيع ساعات الحجز، تفاصيل الموارد، قائمة غير المجدول والاستثناءات.
- نظام تصميم موحد لبقية وحدات Sleepee مع دعم RTL/LTR والوضع الفاتح/الداكن.
- لا توجد بيانات تشغيلية افتراضية أو تغيير مقصود في عقود Supabase.

## دورة القبول الواحدة
بعد فك الحزمة وفتح Terminal من مجلد المشروع، نفّذ:

```bash
npm run release:acceptance
```

الأمر يثبت الاعتماديات من lockfile ثم ينفذ TypeScript semantic typecheck، ثم Vite production build، ثم كامل اختبارات regression/contract بالترتيب، ويتوقف عند أول فشل. الأدلة تحفظ في `artifacts/final-validation/`.

## بعد نجاح القبول فقط
نفّذ استعلام الجرد للقراءة فقط:

`supabase/operations/release-freeze/SLEEPEE_RELEASE_SCHEMA_INVENTORY_READ_ONLY.sql`

على مشروع Supabase الصحيح، واحتفظ بنتيجة JSON الكاملة. لا تنفذ Migrations 001–038 أو 039 من تلقاء نفسك. لا تُعتمد Migration واحدة إلا بعد مطابقة الجرد الفعلي وسجل migration وBackup/Restore وتجربة Staging.

## حدود الإصدار
لم يتم تنفيذ `npm ci` أو TypeScript Build أو Vite Build أو المجموعة الكاملة على هذه الحزمة في بيئة التجهيز. لم يتم الاتصال بقاعدة Supabase الحية أو تشغيل أي SQL. تخطيط Gantt للقراءة فقط حتى مراجعة RPC جدولة ذرية. لا تعتبر هذه الحزمة Production Certified قبل اجتياز كل بوابات القبول الحية.
