/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, ClipboardCheck, History, Loader2, RefreshCw, Search, ShieldAlert } from 'lucide-react';
import { engineeringReviewApi, type EngineeringReviewDecision, type EngineeringReviewEvent, type EngineeringReviewItem } from '../api/engineeringReviewApi.ts';
import type { Language } from '../utils/translations.ts';

interface Props { lang: Language; currentRole: string; }
const PAGE_SIZE = 25;
const DECISIONS: { value: EngineeringReviewDecision; ar: string; en: string }[] = [
  { value: 'APPROVE_SOURCE_VALUE', ar: 'اعتماد القيمة', en: 'Approve value' },
  { value: 'REJECT_SOURCE_VALUE', ar: 'رفض القيمة', en: 'Reject value' },
  { value: 'REQUEST_CLARIFICATION', ar: 'طلب استيضاح', en: 'Request clarification' },
  { value: 'DUPLICATE_CONFIRMED', ar: 'تأكيد التكرار', en: 'Confirm duplicate' },
  { value: 'EXCLUDE_FROM_IMPORT', ar: 'استبعاد من الاستيراد', en: 'Exclude from import' }
];
const isSchemaMissing = (message: string) => /does not exist|could not find the table|schema cache|function .* does not exist|PGRST202|42P01|42883/i.test(message);

export default function EngineeringReviewView({ lang, currentRole }: Props) {
  const ar = lang === 'ar';
  const canDecide = ['Administrator', 'Production Manager'].includes(currentRole);
  const [items, setItems] = useState<EngineeringReviewItem[]>([]);
  const [count, setCount] = useState(0);
  const [offset, setOffset] = useState(0);
  const [severity, setSeverity] = useState('');
  const [category, setCategory] = useState('');
  const [search, setSearch] = useState('');
  const [events, setEvents] = useState<EngineeringReviewEvent[]>([]);
  const [selected, setSelected] = useState<EngineeringReviewItem | null>(null);
  const [decision, setDecision] = useState<EngineeringReviewDecision>('REQUEST_CLARIFICATION');
  const [approvedValue, setApprovedValue] = useState('');
  const [rationale, setRationale] = useState('');
  const [evidence, setEvidence] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError(''); setNotice('');
    try {
      const result = await engineeringReviewApi.listQueue({ severity: severity || undefined, category: category || undefined, limit: PAGE_SIZE, offset });
      setItems(result.items); setCount(result.count);
      const history = await engineeringReviewApi.listDecisionEvents();
      setEvents(history);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      setError(message);
      setItems([]); setCount(0); setEvents([]);
    } finally { setLoading(false); }
  }, [severity, category, offset]);
  useEffect(() => { void load(); }, [load]);

  const filteredItems = items.filter((item) => !search.trim() || [item.review_id, item.subject, item.issue, item.source_file, item.source_evidence].join(' ').toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
  const eventCountById = events.reduce<Record<string, number>>((acc, event) => { acc[event.review_id] = (acc[event.review_id] || 0) + 1; return acc; }, {});
  const submitDecision = async (event: React.FormEvent) => {
    event.preventDefault(); if (!selected) return;
    setSaving(true); setError(''); setNotice('');
    try {
      await engineeringReviewApi.recordDecision({ reviewId: selected.review_id, decision, approvedValue: decision === 'APPROVE_SOURCE_VALUE' ? approvedValue : null, rationale, evidenceReference: evidence });
      setNotice(ar ? 'تم تسجيل القرار في سجل الاعتماد.' : 'Decision recorded in the approval ledger.');
      setSelected(null); setApprovedValue(''); setRationale(''); setEvidence('');
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
    finally { setSaving(false); }
  };

  return <div className="space-y-5" dir={ar ? 'rtl' : 'ltr'}>
    <header className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-wrap justify-between items-center gap-3">
      <div className="flex items-center gap-3"><div className="p-3 bg-amber-50 text-amber-700 rounded-xl"><ClipboardCheck className="w-6 h-6" /></div><div><h1 className="text-xl font-black text-slate-900">{ar ? 'مراجعة واعتماد البيانات الهندسية' : 'Engineering Data Review & Approval'}</h1><p className="text-xs text-slate-500 mt-1">{ar ? 'سجل مراجعة موثق لبيانات المصنع قبل اعتماد BOM وRouting.' : 'Auditable review ledger for factory source data before BOM and routing release.'}</p></div></div>
      <button onClick={() => void load()} disabled={loading} className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold disabled:opacity-50"><RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />{ar ? 'تحديث' : 'Refresh'}</button>
    </header>
    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
      <div className="bg-white border rounded-xl p-4"><p className="text-xs text-slate-500">{ar ? 'إجمالي بنود المراجعة' : 'Review items'}</p><p className="text-2xl font-black mt-1">{count}</p></div>
      <div className="bg-white border rounded-xl p-4"><p className="text-xs text-slate-500">{ar ? 'قرارات مسجلة' : 'Recorded decisions'}</p><p className="text-2xl font-black mt-1">{events.length}</p></div>
      <div className="bg-amber-50 border border-amber-200 rounded-xl p-4"><p className="text-xs text-amber-800">{ar ? 'حالة الاعتماد' : 'Approval status'}</p><p className="text-sm font-black mt-1 text-amber-950">{ar ? 'لا تعتمد بيانات غير محسومة' : 'Unresolved data must not be released'}</p></div>
    </div>
    {!canDecide && <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex gap-2"><ShieldAlert className="w-4 h-4 shrink-0" />{ar ? 'صلاحية العرض فقط. تسجيل القرارات متاح لمدير الإنتاج والمسؤول.' : 'Read-only access. Decisions are restricted to Production Manager and Administrator.'}</div>}
    {error && <div className={`p-4 rounded-xl border text-xs ${isSchemaMissing(error) ? 'bg-amber-50 border-amber-200 text-amber-950' : 'bg-red-50 border-red-200 text-red-800'}`}><div className="flex items-center gap-2 font-bold mb-1"><AlertTriangle className="w-4 h-4" />{isSchemaMissing(error) ? (ar ? 'سجل الاعتماد غير منشور على قاعدة البيانات بعد' : 'Approval ledger is not deployed yet') : (ar ? 'تعذر تحميل سجل المراجعة' : 'Unable to load review ledger')}</div><p className="break-words">{error}</p>{isSchemaMissing(error) && <p className="mt-2">{ar ? 'يلزم مراجعة Migration 034 ثم تطبيقها على Supabase Staging قبل استخدام هذه الشاشة.' : 'Review migration 034 and deploy it to Supabase Staging before using this screen.'}</p>}</div>}
    {notice && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex gap-2"><CheckCircle2 className="w-4 h-4" />{notice}</div>}
    <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
      <div className="flex flex-wrap gap-2">
        <label className="relative flex-1 min-w-[220px]"><Search className={`absolute top-2.5 w-4 h-4 text-slate-400 ${ar ? 'right-3' : 'left-3'}`} /><input value={search} onChange={e => setSearch(e.target.value)} placeholder={ar ? 'بحث في الكود أو الموديل أو المشكلة...' : 'Search code, model or issue...'} className={`w-full border rounded-lg py-2 text-xs ${ar ? 'pr-9 pl-3' : 'pl-9 pr-3'}`} /></label>
        <select value={severity} onChange={e => { setSeverity(e.target.value); setOffset(0); }} className="border rounded-lg px-3 py-2 text-xs"><option value="">{ar ? 'كل الأولويات' : 'All severities'}</option>{['BLOCKER','HIGH','MEDIUM','LOW'].map(v => <option key={v}>{v}</option>)}</select>
        <input value={category} onChange={e => { setCategory(e.target.value); setOffset(0); }} placeholder={ar ? 'نوع المراجعة' : 'Review category'} className="border rounded-lg px-3 py-2 text-xs" />
      </div>
      {loading ? <div className="py-12 text-center text-slate-400 text-xs"><Loader2 className="w-5 h-5 animate-spin mx-auto mb-2" />{ar ? 'جارٍ تحميل البنود...' : 'Loading review items...'}</div> : <div className="overflow-x-auto"><table className="w-full text-xs text-right"><thead><tr className="bg-slate-50 text-slate-500"><th className="p-3">{ar ? 'الأولوية' : 'Severity'}</th><th className="p-3">{ar ? 'البند' : 'Subject'}</th><th className="p-3">{ar ? 'المشكلة' : 'Issue'}</th><th className="p-3">{ar ? 'المصدر' : 'Source'}</th><th className="p-3">{ar ? 'القرارات' : 'Events'}</th><th className="p-3">{ar ? 'الإجراء' : 'Action'}</th></tr></thead><tbody>{filteredItems.map(item => <tr key={item.review_id} className="border-t align-top"><td className="p-3"><span className={`px-2 py-1 rounded-md font-bold ${item.severity === 'BLOCKER' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-800'}`}>{item.severity}</span></td><td className="p-3 min-w-[190px]"><div className="font-bold text-slate-800">{item.subject}</div><code className="text-[10px] text-slate-400">{item.review_id}</code></td><td className="p-3 min-w-[220px] text-slate-600">{item.issue}<details className="mt-1"><summary className="cursor-pointer text-emerald-700">{ar ? 'دليل المصدر' : 'Source evidence'}</summary><p className="mt-1 whitespace-pre-wrap">{item.source_evidence}</p></details></td><td className="p-3 min-w-[150px]"><div>{item.source_file}</div><div className="text-slate-400">{ar ? 'صف' : 'Row'}: {item.source_row}</div></td><td className="p-3 text-center">{eventCountById[item.review_id] || 0}</td><td className="p-3">{canDecide && <button onClick={() => { setSelected(item); setDecision('REQUEST_CLARIFICATION'); setApprovedValue(''); setRationale(''); setEvidence(''); }} className="px-3 py-2 rounded-lg bg-emerald-600 text-white font-bold">{ar ? 'تسجيل قرار' : 'Record decision'}</button>}</td></tr>)}</tbody></table>{filteredItems.length === 0 && <p className="p-8 text-center text-slate-400">{ar ? 'لا توجد نتائج في هذه الصفحة.' : 'No items on this page.'}</p>}</div>}
      <div className="flex items-center justify-between text-xs text-slate-500"><span>{ar ? `عرض ${count ? offset + 1 : 0}–${Math.min(offset + PAGE_SIZE, count)} من ${count}` : `Showing ${count ? offset + 1 : 0}–${Math.min(offset + PAGE_SIZE, count)} of ${count}`}</span><div className="flex gap-2"><button disabled={offset === 0 || loading} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))} className="px-3 py-1.5 border rounded-lg disabled:opacity-40">{ar ? 'السابق' : 'Previous'}</button><button disabled={offset + PAGE_SIZE >= count || loading} onClick={() => setOffset(offset + PAGE_SIZE)} className="px-3 py-1.5 border rounded-lg disabled:opacity-40">{ar ? 'التالي' : 'Next'}</button></div></div>
    </section>
    <section className="bg-white border rounded-2xl p-4"><h2 className="font-bold text-sm flex items-center gap-2 mb-3"><History className="w-4 h-4" />{ar ? 'آخر قرارات الاعتماد' : 'Recent approval events'}</h2>{events.slice(0, 8).map(event => <div key={event.id} className="border-t py-2 text-xs flex flex-wrap justify-between gap-2"><span className="font-bold">{event.review_id} · {event.decision}</span><span className="text-slate-500">{event.reviewer_role} · {new Date(event.decided_at).toLocaleString(ar ? 'ar-EG' : 'en-US')}</span></div>)}{events.length === 0 && <p className="text-xs text-slate-400">{ar ? 'لا توجد قرارات مسجلة حتى الآن.' : 'No decisions recorded yet.'}</p>}</section>
    {selected && <div className="fixed inset-0 z-[100] bg-slate-950/50 flex items-center justify-center p-4"><form onSubmit={submitDecision} className="bg-white w-full max-w-xl rounded-2xl shadow-2xl p-5 space-y-3 max-h-[90vh] overflow-y-auto"><div><h2 className="font-black text-lg">{ar ? 'تسجيل قرار هندسي' : 'Record engineering decision'}</h2><p className="text-xs text-slate-500 mt-1">{selected.review_id} · {selected.subject}</p></div><label className="block text-xs font-bold">{ar ? 'نوع القرار' : 'Decision'}<select value={decision} onChange={e => setDecision(e.target.value as EngineeringReviewDecision)} className="mt-1 w-full border rounded-lg p-2">{DECISIONS.map(d => <option key={d.value} value={d.value}>{ar ? d.ar : d.en}</option>)}</select></label>{decision === 'APPROVE_SOURCE_VALUE' && <label className="block text-xs font-bold">{ar ? 'القيمة المعتمدة' : 'Approved value'}<input required value={approvedValue} onChange={e => setApprovedValue(e.target.value)} className="mt-1 w-full border rounded-lg p-2" /></label>}<label className="block text-xs font-bold">{ar ? 'مبرر القرار' : 'Rationale'}<textarea required minLength={8} value={rationale} onChange={e => setRationale(e.target.value)} className="mt-1 w-full border rounded-lg p-2 min-h-20" /></label><label className="block text-xs font-bold">{ar ? 'مرجع الدليل / المستند' : 'Evidence reference'}<input required value={evidence} onChange={e => setEvidence(e.target.value)} placeholder={ar ? 'اسم الملف ورقم الصفحة/الصف أو رقم المستند' : 'File and page/row or document reference'} className="mt-1 w-full border rounded-lg p-2" /></label><div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setSelected(null)} className="px-4 py-2 border rounded-lg text-xs">{ar ? 'إلغاء' : 'Cancel'}</button><button disabled={saving} className="px-4 py-2 bg-emerald-600 text-white rounded-lg text-xs font-bold disabled:opacity-50">{saving ? (ar ? 'جارٍ الحفظ...' : 'Saving...') : (ar ? 'حفظ القرار' : 'Save decision')}</button></div></form></div>}
  </div>;
}
