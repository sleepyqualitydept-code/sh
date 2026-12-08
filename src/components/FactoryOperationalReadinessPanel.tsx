import React from 'react';
import { AlertCircle, CheckCircle2, CircleHelp, ShieldAlert } from 'lucide-react';

const statusText = (status: string, ar: boolean) => status === 'pass' ? (ar ? 'متحقق' : 'Verified') : status === 'blocked' ? (ar ? 'مانع' : 'Blocked') : (ar ? 'يحتاج تحقق' : 'Needs verification');
const statusClass = (status: string) => status === 'pass' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : status === 'blocked' ? 'border-rose-200 bg-rose-50 text-rose-800' : 'border-amber-200 bg-amber-50 text-amber-800';

export default function FactoryOperationalReadinessPanel({ readiness, lang }: { readiness: any; lang: 'ar'|'en' }) {
  const ar = lang === 'ar';
  const overall = readiness.overall;
  const Icon = overall === 'pass' ? CheckCircle2 : overall === 'blocked' ? ShieldAlert : CircleHelp;
  return <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5" dir={ar ? 'rtl' : 'ltr'}>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><div className="text-[11px] font-black uppercase tracking-widest text-violet-700">Sleepee v2.0 · Full Factory Operational Integration</div><h2 className="mt-1 text-lg font-black text-slate-900">{ar ? 'مصفوفة جاهزية تشغيل المصنع' : 'Factory operational readiness matrix'}</h2><p className="mt-1 text-xs text-slate-500">{ar ? 'تقييم مبني على البيانات المحملة والأدلة المؤكدة. غياب الدليل لا يتحول إلى نجاح.' : 'Evidence-based assessment of loaded data. Missing evidence is never treated as a pass.'}</p></div>
      <div className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-black ${statusClass(overall)}`}><Icon className="h-4 w-4"/>{ar ? (overall === 'blocked' ? 'غير جاهز للتشغيل' : overall === 'review' ? 'يتطلب مراجعة' : 'جاهز') : (overall === 'blocked' ? 'Not operationally ready' : overall === 'review' ? 'Review required' : 'Ready')}</div>
    </div>
    <div className="grid grid-cols-2 gap-2 md:grid-cols-4">{[
      [ar?'إجمالي نقاط الفحص':'Total checks', readiness.totals.checks, 'bg-slate-50'],
      [ar?'متحقق':'Verified', readiness.totals.passed, 'bg-emerald-50'],
      [ar?'عوائق':'Blocking gaps', readiness.totals.blocked, 'bg-rose-50'],
      [ar?'تحتاج تحقق':'Unverified', readiness.totals.unknown, 'bg-amber-50']
    ].map(([label, value, color]: any) => <div key={label} className={`rounded-xl p-3 ${color}`}><div className="text-2xl font-black text-slate-900">{value}</div><div className="text-[10px] text-slate-600">{label}</div></div>)}</div>
    <div className="grid gap-3 xl:grid-cols-2">{readiness.bundles.map((bundle: any) => <article key={bundle.id} className="overflow-hidden rounded-xl border border-slate-200">
      <div className="flex items-center justify-between gap-2 border-b bg-slate-50 px-3 py-2"><b className="text-xs text-slate-800">{ar ? bundle.titleAr : bundle.titleEn}</b><span className={`rounded-lg border px-2 py-1 text-[10px] font-bold ${statusClass(bundle.status)}`}>{statusText(bundle.status, ar)}</span></div>
      <div className="divide-y divide-slate-100">{bundle.rows.map((row: any) => <div key={row.key} className="flex items-start gap-2 px-3 py-2"><div className="mt-0.5">{row.status === 'pass' ? <CheckCircle2 className="h-4 w-4 text-emerald-600"/> : row.status === 'blocked' ? <AlertCircle className="h-4 w-4 text-rose-600"/> : <CircleHelp className="h-4 w-4 text-amber-600"/>}</div><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center justify-between gap-2"><b className="text-[11px] text-slate-800">{ar ? row.labelAr : row.labelEn}</b><span className={`rounded-md px-2 py-0.5 text-[9px] font-bold ${statusClass(row.status)}`}>{statusText(row.status, ar)}</span></div><p className="mt-1 text-[10px] leading-5 text-slate-500">{ar ? row.detailAr : row.detailEn}</p></div></div>)}</div>
      <div className="flex gap-3 border-t bg-white px-3 py-2 text-[9px] text-slate-500"><span>{ar?'متحقق':'Pass'}: {bundle.passed}</span><span>{ar?'عوائق':'Blocked'}: {bundle.blocked}</span><span>{ar?'مراجعة':'Review'}: {bundle.unknown}</span></div>
    </article>)}</div>
    <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-[10px] leading-5 text-amber-900">{ar ? 'هذه المصفوفة أداة حوكمة وقياس جاهزية وليست اعتماد تشغيل. لا تُثبت وحدها صحة البيانات المصدرية أو نجاح المعاملات على Supabase. لا يتم إنشاء أو تعديل أي بيانات.' : 'This matrix is a governance/readiness control, not operational certification. It does not independently prove source-data correctness or successful Supabase transactions. It is read-only.'}</p>
  </section>;
}
