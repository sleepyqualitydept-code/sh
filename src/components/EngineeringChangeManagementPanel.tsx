import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, ClipboardCheck, Plus, RefreshCw, Send, ShieldCheck, History } from 'lucide-react';
import { Language } from '../utils/translations.ts';
import { engineeringChangeApi } from '../api/engineeringChangeApi.ts';

const input = 'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-emerald-500';
const label = 'mb-1 block text-[11px] font-bold text-slate-600';
const types = ['material','dimension','construction','routing','machine','quality','label','other'];
const statusLabels: Record<string, [string,string]> = {
  draft: ['مسودة','Draft'], submitted: ['مرسل للمراجعة','Submitted'], in_review: ['قيد المراجعة','In review'],
  approved: ['معتمد','Approved'], rejected: ['مرفوض','Rejected'], implemented: ['تم التنفيذ','Implemented'], cancelled: ['ملغي','Cancelled']
};

export default function EngineeringChangeManagementPanel({ models, currentRole, lang, onLogAudit }: { models: any[]; currentRole: string; lang: Language; onLogAudit?: (action: string, details: string, recordId?: string, tableName?: string) => void }) {
  const ar = lang === 'ar';
  const canManage = currentRole === 'Administrator' || currentRole === 'Production Manager';
  const [rows, setRows] = useState<any[]>([]);
  const [versions, setVersions] = useState<any[]>([]);
  const [modelId, setModelId] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [editingRequestId, setEditingRequestId] = useState<string | null>(null);
  const [form, setForm] = useState<any>({ change_type: 'other', title: '', reason: '', impact_assessment: '', source_reference: '', affected_production_version_id: '' });
  const [rationale, setRationale] = useState('');
  const [effectiveDate, setEffectiveDate] = useState(new Date().toISOString().slice(0,10));
  const [resultVersionId, setResultVersionId] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setRows(await engineeringChangeApi.list(modelId || undefined)); }
    catch (e: any) { setError(e.message || String(e)); }
    finally { setLoading(false); }
  }, [modelId]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!modelId) { setVersions([]); return; }
    let active = true;
    import('../lib/supabase.ts').then(({ supabase }) => {
      if (!supabase) throw new Error('Supabase client is not initialized.');
      return supabase.from('production_versions').select('id,version_code,status,engineering_snapshot').eq('model_id', modelId).order('created_at', { ascending: false });
    }).then((result: any) => {
      if (result.error) throw result.error;
      if (active) setVersions(result.data || []);
    }).catch((e: any) => { if (active) setError(e.message || String(e)); });
    return () => { active = false; };
  }, [modelId]);

  const selected = rows.find(row => row.id === selectedId) || rows[0];
  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canManage) return;
    if (!modelId || form.title.trim().length < 3 || form.reason.trim().length < 8) { setError(ar ? 'حدد الموديل واكتب عنوانًا وسببًا واضحًا للتغيير.' : 'Select a model and provide a title and reason.'); return; }
    setSaving(true); setError(''); setNotice('');
    try {
      const payload = { affected_production_version_id: form.affected_production_version_id || null, change_type: form.change_type, title: form.title.trim(), reason: form.reason.trim(), impact_assessment: form.impact_assessment.trim() || null, source_reference: form.source_reference.trim() || null };
      const created = editingRequestId
        ? await engineeringChangeApi.updateDraft(editingRequestId, payload)
        : await engineeringChangeApi.create({ model_id: modelId, ...payload });
      onLogAudit?.(editingRequestId ? 'UPDATE_ENGINEERING_CHANGE_DRAFT' : 'CREATE_ENGINEERING_CHANGE', `${created.change_number}`, created.id, 'engineering_change_requests');
      setSelectedId(created.id); setEditingRequestId(null); setForm({ change_type: 'other', title: '', reason: '', impact_assessment: '', source_reference: '', affected_production_version_id: '' });
      setNotice(ar ? 'تم إنشاء طلب التغيير كمسودة. لا يغير الطلب BOM أو Routing تلقائيًا.' : 'Change request created as a draft. It does not modify BOM or Routing automatically.');
      await load();
    } catch (e: any) { setError(e.message || String(e)); }
    finally { setSaving(false); }
  };
  const transition = async (action: 'submit'|'start_review'|'approve'|'reject'|'implement'|'cancel') => {
    if (!selected) return;
    if (rationale.trim().length < 8) { setError(ar ? 'اكتب مبررًا لا يقل عن 8 أحرف لكل انتقال.' : 'Provide an explanation of at least 8 characters for every transition.'); return; }
    if (action === 'implement' && (!effectiveDate || !resultVersionId)) { setError(ar ? 'التنفيذ يتطلب تاريخ سريان وإصدار إنتاج معتمدًا للموديل.' : 'Implementation requires an effective date and an approved Production Version for this model.'); return; }
    setSaving(true); setError(''); setNotice('');
    try {
      await engineeringChangeApi.transition(selected.id, action, rationale.trim(), action === 'implement' ? effectiveDate : null, action === 'implement' ? resultVersionId : null);
      onLogAudit?.('TRANSITION_ENGINEERING_CHANGE', `${selected.change_number}: ${action}`, selected.id, 'engineering_change_requests');
      setRationale(''); setNotice(ar ? 'تم تسجيل الانتقال مع مبرره في سجل غير قابل للتعديل.' : 'Transition recorded with rationale in the append-only event ledger.'); await load();
    } catch (e: any) { setError(e.message || String(e)); }
    finally { setSaving(false); }
  };
  const allowedActions = (status: string) => status === 'draft' ? ['submit','cancel'] : status === 'submitted' ? ['start_review','cancel'] : status === 'in_review' ? ['approve','reject'] : status === 'approved' ? ['implement'] : [];
  const actionLabels: Record<string,[string,string]> = { submit:['إرسال للمراجعة','Submit'], start_review:['بدء المراجعة','Start review'], approve:['اعتماد التغيير','Approve'], reject:['رفض الطلب','Reject'], implement:['تأكيد التنفيذ','Mark implemented'], cancel:['إلغاء الطلب','Cancel'] };

  return <div className="space-y-4" dir={ar ? 'rtl' : 'ltr'}>
    <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-white p-4"><div className="flex items-center gap-3"><span className="rounded-xl bg-amber-50 p-3 text-amber-700"><ClipboardCheck className="h-5 w-5" /></span><div><h2 className="font-black">{ar ? 'إدارة التغيير الهندسي' : 'Engineering Change Management'}</h2><p className="mt-1 text-[11px] text-slate-500">{ar ? 'طلب موثق، تقييم أثر، مراجعة، اعتماد، ثم تنفيذ بإصدار إنتاج جديد. لا تعديل تلقائي على البيانات الهندسية.' : 'Evidence-backed request, impact assessment, review, approval, and implementation through a new Production Version.'}</p></div></div><button onClick={() => void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-bold"><RefreshCw className={`h-4 w-4 ${loading?'animate-spin':''}`} />{ar?'تحديث':'Refresh'}</button></header>
    {error && <div className="flex gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900"><AlertTriangle className="h-4 w-4 shrink-0" />{error}</div>}
    {notice && <div className="flex gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800"><CheckCircle2 className="h-4 w-4" />{notice}</div>}
    <div className="grid gap-4 xl:grid-cols-[0.9fr_1.1fr]">
      <section className="space-y-3 rounded-2xl border bg-white p-4"><h3 className="font-black">{ar?'طلب تغيير جديد':'New change request'}</h3>{!canManage && <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-900">{ar?'العرض فقط. إنشاء الطلبات وإدارة دورة الاعتماد متاحة لمدير الإنتاج والمسؤول.':'Read-only. Creating and managing change requests is restricted to Production Manager and Administrator.'}</p>}
        <form onSubmit={create} className="space-y-3"><label><span className={label}>{ar?'الموديل':'Model'}</span><select className={input} value={modelId} onChange={e=>setModelId(e.target.value)} disabled={!canManage}><option value="">{ar?'اختر الموديل':'Select model'}</option>{models.map(m=><option key={m.id} value={m.id}>{m.name_ar||m.name_en||m.name}</option>)}</select></label>
          <label><span className={label}>{ar?'نوع التغيير':'Change type'}</span><select className={input} value={form.change_type} onChange={e=>setForm({...form,change_type:e.target.value})} disabled={!canManage}>{types.map(t=><option key={t}>{t}</option>)}</select></label>
          <label><span className={label}>{ar?'الإصدار المتأثر (اختياري)':'Affected Production Version (optional)'}</span><select className={input} value={form.affected_production_version_id} onChange={e=>setForm({...form,affected_production_version_id:e.target.value})} disabled={!canManage}><option value="">{ar?'غير محدد':'Not specified'}</option>{versions.map(v=><option key={v.id} value={v.id}>{v.version_code} · {v.status}</option>)}</select></label>
          <label><span className={label}>{ar?'عنوان التغيير':'Change title'}</span><input className={input} value={form.title} onChange={e=>setForm({...form,title:e.target.value})} disabled={!canManage}/></label>
          <label><span className={label}>{ar?'سبب التغيير':'Reason'}</span><textarea className={input} rows={2} value={form.reason} onChange={e=>setForm({...form,reason:e.target.value})} disabled={!canManage}/></label>
          <label><span className={label}>{ar?'تقييم الأثر الهندسي / التشغيلي':'Engineering / operational impact'}</span><textarea className={input} rows={2} value={form.impact_assessment} onChange={e=>setForm({...form,impact_assessment:e.target.value})} disabled={!canManage}/></label>
          <label><span className={label}>{ar?'مرجع المستند أو المصدر':'Evidence / source reference'}</span><input className={input} value={form.source_reference} onChange={e=>setForm({...form,source_reference:e.target.value})} disabled={!canManage}/></label>
          {canManage && <button disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white"><Plus className="h-4 w-4" />{editingRequestId?(ar?'حفظ تعديلات المسودة':'Save draft changes'):(ar?'إنشاء مسودة تغيير':'Create change draft')}</button>}
        </form>
      </section>
      <section className="space-y-3 rounded-2xl border bg-white p-4"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-black">{ar?'طلبات التغيير وسجلها':'Change requests & history'}</h3><span className="text-xs text-slate-500">{rows.length} {ar?'طلب':'requests'}</span></div>
        <div className="max-h-[330px] space-y-2 overflow-auto">{rows.map(row=><button key={row.id} onClick={()=>{setSelectedId(row.id); if (canManage && row.status === 'draft') { setEditingRequestId(row.id); setModelId(row.model_id); setForm({ change_type: row.change_type, title: row.title, reason: row.reason, impact_assessment: row.impact_assessment || '', source_reference: row.source_reference || '', affected_production_version_id: row.affected_production_version_id || '' }); } else { setEditingRequestId(null); }}} className={`w-full rounded-xl border p-3 text-start ${selected?.id===row.id?'border-emerald-500 bg-emerald-50':'border-slate-200'}`}><div className="flex flex-wrap justify-between gap-2"><b className="text-xs">{row.change_number} · {row.title}</b><span className="rounded-md bg-slate-100 px-2 py-1 text-[10px] font-bold">{statusLabels[row.status]?.[ar?0:1]||row.status}</span></div><div className="mt-1 text-[10px] text-slate-500">{row.models?.name_ar||row.models?.name_en||row.model_id} · {row.change_type} · {new Date(row.created_at).toLocaleDateString(ar?'ar-EG':'en-US')}</div></button>)}{!rows.length && <p className="rounded-lg bg-slate-50 p-5 text-center text-xs text-slate-500">{loading?(ar?'جارٍ التحميل...':'Loading...'):(ar?'لا توجد طلبات تغيير مسجلة.':'No engineering change requests.')}</p>}</div>
        {selected && <div className="space-y-3 border-t pt-3"><div className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-emerald-700"/><b className="text-sm">{selected.change_number} · {statusLabels[selected.status]?.[ar?0:1]||selected.status}</b></div><div className="rounded-xl bg-slate-50 p-3 text-xs leading-6"><b>{selected.title}</b><p>{selected.reason}</p>{selected.impact_assessment&&<p className="mt-1">{selected.impact_assessment}</p>}{selected.source_reference&&<p className="mt-1 text-slate-500">{selected.source_reference}</p>}</div>
          <label><span className={label}>{ar?'مبرر الإجراء / المراجعة (إلزامي)':'Action rationale (required)'}</span><textarea className={input} rows={2} value={rationale} onChange={e=>setRationale(e.target.value)}/></label>
          {selected.status==='approved' && <div className="grid gap-2 md:grid-cols-2"><label><span className={label}>{ar?'تاريخ السريان':'Effective date'}</span><input className={input} type="date" value={effectiveDate} onChange={e=>setEffectiveDate(e.target.value)}/></label><label><span className={label}>{ar?'إصدار الإنتاج الناتج المعتمد':'Approved resulting Production Version'}</span><select className={input} value={resultVersionId} onChange={e=>setResultVersionId(e.target.value)}><option value="">{ar?'اختر إصدارًا معتمدًا':'Select approved version'}</option>{versions.filter(v=>v.status==='approved'&&v.engineering_snapshot&&Object.keys(v.engineering_snapshot).length>0).map(v=><option key={v.id} value={v.id}>{v.version_code}</option>)}</select></label></div>}
          <div className="flex flex-wrap gap-2">{canManage && allowedActions(selected.status).map(action=><button key={action} disabled={saving} onClick={()=>void transition(action as any)} className={`rounded-lg px-3 py-2 text-xs font-bold text-white ${action==='reject'||action==='cancel'?'bg-rose-700':'bg-emerald-700'}`}>{action==='submit'?<Send className="mr-1 inline h-3.5 w-3.5"/>:null}{actionLabels[action][ar?0:1]}</button>)}</div>
          <div className="space-y-2"><div className="flex items-center gap-2 text-xs font-black"><History className="h-4 w-4"/>{ar?'سجل الانتقالات':'Transition ledger'}</div>{(selected.engineering_change_events||[]).map((event:any)=><div key={event.id} className="border-t py-2 text-[10px]"><b>{event.from_status||'—'} → {event.to_status}</b><span className="mx-2 text-slate-400">{event.action}</span><p className="mt-1 text-slate-600">{event.rationale}</p><p className="text-slate-400">{new Date(event.created_at).toLocaleString(ar?'ar-EG':'en-US')}</p></div>)}</div>
        </div>}
      </section>
    </div>
  </div>;
}
