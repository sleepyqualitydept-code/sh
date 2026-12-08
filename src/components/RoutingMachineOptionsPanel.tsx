import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Plus, Trash2 } from 'lucide-react';
import { Language } from '../utils/translations.ts';
import { factoryMachinesApi } from '../api/factoryMachinesApi.ts';

export default function RoutingMachineOptionsPanel({ step, machines, canEdit, lang, onLogAudit }: { step: any; machines: any[]; canEdit: boolean; lang: Language; onLogAudit?: (action: string, details: string, recordId?: string, tableName?: string) => void }) {
  const ar = lang === 'ar';
  const [rows, setRows] = useState<any[]>([]);
  const [machineId, setMachineId] = useState('');
  const [priority, setPriority] = useState('1');
  const [preferred, setPreferred] = useState(false);
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const load = async () => {
    setLoading(true); setError('');
    try { const data = await factoryMachinesApi.listRoutingMachineOptions(step.id); setRows(data); setPriority(String(Math.max(0, ...data.map((r:any)=>Number(r.priority)||0))+1)); }
    catch (e:any) { setError(e.message || String(e)); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, [step.id]);
  const add = async (event: React.FormEvent) => {
    event.preventDefault(); if (!canEdit || !machineId) return;
    if (reason.trim().length < 4) { setError(ar?'سبب اختيار الماكينة البديلة مطلوب.':'Provide a reason for the alternative machine.'); return; }
    const selected = machines.find(m=>m.id===machineId);
    if (!selected || selected.department_code !== step.department_code || selected.status !== 'active') { setError(ar?'الماكينة البديلة يجب أن تكون نشطة ومن القسم نفسه.':'Alternative machine must be active and belong to the same department.'); return; }
    setSaving(true); setError(''); setNotice('');
    try {
      const saved = await factoryMachinesApi.addRoutingMachineOption({ routing_step_id: step.id, machine_id: machineId, priority: Number(priority), is_preferred: preferred, allowed_line_type: step.production_line_type || 'both', selection_reason: reason.trim() || null, valid_scope: {} });
      onLogAudit?.('ADD_ROUTING_MACHINE_OPTION', `Added alternate machine ${selected.machine_code} to step ${step.step_sequence}`, saved.id, 'routing_step_machine_options');
      setMachineId(''); setReason(''); setPreferred(false); await load(); setNotice(ar?'تم حفظ الماكينة البديلة.':'Alternative machine saved.');
    } catch (e:any) { setError(e.message || String(e)); }
    finally { setSaving(false); }
  };
  const remove = async (row:any) => {
    if (!window.confirm(ar?'حذف الماكينة البديلة من المسودة؟':'Remove alternative machine from draft?')) return;
    setSaving(true); setError('');
    try { await factoryMachinesApi.deleteRoutingMachineOption(row.id); onLogAudit?.('REMOVE_ROUTING_MACHINE_OPTION', `Removed alternate machine ${row.machine_id}`, row.id, 'routing_step_machine_options'); await load(); }
    catch(e:any) { setError(e.message || String(e)); }
    finally { setSaving(false); }
  };
  return <details className="mt-2 rounded-lg border border-slate-200 bg-slate-50 p-2 text-[10px]"><summary className="cursor-pointer font-bold text-indigo-700">{ar?`الماكينات البديلة (${rows.length})`:`Alternative machines (${rows.length})`}</summary>
    {error&&<p className="mt-2 flex gap-1 text-rose-700"><AlertTriangle className="h-3 w-3"/>{error}</p>}{notice&&<p className="mt-2 flex gap-1 text-emerald-700"><CheckCircle2 className="h-3 w-3"/>{notice}</p>}
    <div className="mt-2 space-y-1">{rows.map(row=><div key={row.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-white p-2"><span><b>{row.priority}.</b> {row.factory_machines?.machine_code} · {row.factory_machines?.name_ar} {row.is_preferred&&<b className="text-emerald-700">· {ar?'مفضلة':'Preferred'}</b>}</span>{canEdit&&<button disabled={saving} onClick={()=>void remove(row)} className="rounded border p-1 text-rose-700"><Trash2 className="h-3 w-3"/></button>}</div>)}{!rows.length&&!loading&&<p className="text-slate-500">{ar?'لا توجد ماكينات بديلة مسجلة.':'No alternate machines registered.'}</p>}</div>
    {canEdit&&<form onSubmit={add} className="mt-2 grid gap-2 border-t border-slate-200 pt-2 sm:grid-cols-2"><select className="rounded-md border p-2" value={machineId} onChange={e=>setMachineId(e.target.value)}><option value="">{ar?'اختر ماكينة بديلة':'Select alternative machine'}</option>{machines.filter(m=>m.department_code===step.department_code&&m.status==='active'&&m.source_reference&&m.id!==step.machine_id).map(m=><option key={m.id} value={m.id}>{m.machine_code} · {m.name_ar}</option>)}</select><input className="rounded-md border p-2" type="number" min="1" step="1" value={priority} onChange={e=>setPriority(e.target.value)} placeholder={ar?'الأولوية':'Priority'}/><input className="rounded-md border p-2 sm:col-span-2" value={reason} onChange={e=>setReason(e.target.value)} placeholder={ar?'سبب السماح بالبديل':'Alternative selection reason'}/><label className="flex items-center gap-2 sm:col-span-2"><input type="checkbox" checked={preferred} onChange={e=>setPreferred(e.target.checked)}/>{ar?'تحديدها كبديل مفضل':'Mark as preferred alternative'}</label><button disabled={saving||!machineId||reason.trim().length<4||!Number.isInteger(Number(priority))||Number(priority)<1} className="rounded-md bg-indigo-700 px-3 py-2 font-bold text-white sm:col-span-2"><Plus className="mr-1 inline h-3 w-3"/>{ar?'إضافة ماكينة بديلة':'Add alternative machine'}</button></form>}
  </details>;
}
