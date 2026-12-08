import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Edit3, PackagePlus, RefreshCw, Search, ShieldCheck, X } from 'lucide-react';
import { supplyChainApi } from '../api/supplyChainApi';

type Props = { lang: 'ar' | 'en'; currentRole: string };
type MaterialForm = {
  material_code: string; old_material_code: string; name_ar: string; name_en: string; material_group: string; base_uom: string;
  description: string; source_reference: string; safety_stock: string; reorder_point: string; minimum_order_qty: string;
  purchase_pack_qty: string; lead_time_days: string; is_active: boolean; notes: string;
};
const emptyForm = (): MaterialForm => ({ material_code:'',old_material_code:'',name_ar:'',name_en:'',material_group:'',base_uom:'',description:'',source_reference:'',safety_stock:'0',reorder_point:'0',minimum_order_qty:'',purchase_pack_qty:'',lead_time_days:'',is_active:true,notes:'' });
const input = 'w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs outline-none focus:border-emerald-500';
const label = 'mb-1 block text-[11px] font-bold text-slate-600';
const text = (ar:boolean,a:string,e:string) => ar?a:e;
const nOrNull = (v:string) => v.trim()==='' ? null : Number(v);
const isPositiveOptional = (v:string) => v.trim()==='' || (Number.isFinite(Number(v)) && Number(v)>0);

export default function RawMaterialMasterPanel({lang,currentRole}:Props) {
  const ar=lang==='ar';
  const canEdit=['Administrator','Production Manager'].includes(currentRole);
  const [rows,setRows]=useState<any[]>([]); const [loading,setLoading]=useState(false); const [busy,setBusy]=useState(false);
  const [error,setError]=useState(''); const [notice,setNotice]=useState(''); const [query,setQuery]=useState('');
  const [activeFilter,setActiveFilter]=useState<'all'|'active'|'inactive'>('active'); const [editingId,setEditingId]=useState<string|null>(null);
  const [form,setForm]=useState<MaterialForm>(emptyForm()); const [showForm,setShowForm]=useState(false);
  const refresh=useCallback(async()=>{setLoading(true);setError('');try{setRows(await supplyChainApi.getRawMaterialMaster());}catch(e:any){setError(e?.message||'Could not load raw material master');}finally{setLoading(false);}},[]);
  useEffect(()=>{void refresh();},[refresh]);

  const filtered=useMemo(()=>rows.filter(r=>{
    if(activeFilter==='active'&&!r.is_active)return false;
    if(activeFilter==='inactive'&&r.is_active)return false;
    const q=query.trim().toLowerCase(); if(!q)return true;
    return [r.material_code,r.old_material_code,r.name_ar,r.name_en,r.material_group,r.base_uom].some(v=>String(v||'').toLowerCase().includes(q));
  }),[rows,activeFilter,query]);

  const beginEdit=(row:any)=>{
    setEditingId(row.id);setShowForm(true);setError('');setNotice('');
    setForm({material_code:row.material_code||'',old_material_code:row.old_material_code||'',name_ar:row.name_ar||'',name_en:row.name_en||'',material_group:row.material_group||'',base_uom:row.base_uom||'',description:row.description||'',source_reference:row.source_reference||'',safety_stock:String(row.safety_stock??0),reorder_point:String(row.reorder_point??0),minimum_order_qty:row.minimum_order_qty==null?'':String(row.minimum_order_qty),purchase_pack_qty:row.purchase_pack_qty==null?'':String(row.purchase_pack_qty),lead_time_days:row.lead_time_days==null?'':String(row.lead_time_days),is_active:row.is_active!==false,notes:row.notes||''});
  };
  const reset=()=>{setEditingId(null);setForm(emptyForm());setShowForm(false);};
  const save=async()=>{
    setBusy(true);setError('');setNotice('');
    try{
      if(!form.material_code.trim()||!form.name_ar.trim()||!form.base_uom.trim())throw new Error(text(ar,'الكود والاسم العربي ووحدة القياس حقول إلزامية.','Material code, Arabic name and base UOM are required.'));
      if(!isPositiveOptional(form.minimum_order_qty)||!isPositiveOptional(form.purchase_pack_qty))throw new Error(text(ar,'الحد الأدنى للطلب وكمية العبوة يجب أن تكونا أكبر من صفر أو فارغتين.','Minimum order and pack quantity must be positive or blank.'));
      if(!Number.isFinite(Number(form.safety_stock))||Number(form.safety_stock)<0||!Number.isFinite(Number(form.reorder_point))||Number(form.reorder_point)<0)throw new Error(text(ar,'مخزون الأمان ونقطة إعادة الطلب لا يقبلان قيمًا سالبة.','Safety stock and reorder point cannot be negative.'));
      if(form.lead_time_days.trim()&&(!Number.isInteger(Number(form.lead_time_days))||Number(form.lead_time_days)<0))throw new Error(text(ar,'مهلة التوريد يجب أن تكون عدد أيام صحيحًا غير سالب.','Lead time must be a non-negative whole number of days.'));
      await supplyChainApi.saveRawMaterial({id:editingId,material_code:form.material_code.trim(),old_material_code:form.old_material_code.trim()||null,name_ar:form.name_ar.trim(),name_en:form.name_en.trim()||null,material_group:form.material_group.trim()||null,base_uom:form.base_uom.trim(),description:form.description.trim()||null,source_reference:form.source_reference.trim()||null,safety_stock:Number(form.safety_stock),reorder_point:Number(form.reorder_point),minimum_order_qty:nOrNull(form.minimum_order_qty),purchase_pack_qty:nOrNull(form.purchase_pack_qty),lead_time_days:form.lead_time_days.trim()?Number(form.lead_time_days):null,is_active:form.is_active,notes:form.notes.trim()||null});
      setNotice(text(ar,'تم حفظ الخامة وسجل الحدث في التدقيق ضمن نفس المعاملة.','Material saved; the audit event was written in the same transaction.'));
      reset();await refresh();
    }catch(e:any){setError(e?.message||text(ar,'تعذر حفظ الخامة.','Could not save material.'));}finally{setBusy(false);}
  };
  const toggleActive=async(row:any)=>{
    const next=!row.is_active;
    if(!next&&!window.confirm(text(ar,`تعطيل الخامة ${row.material_code}؟ لن تُحذف حركاتها أو روابطها التاريخية.`,`Deactivate ${row.material_code}? Its stock transactions and historical links will remain.`)))return;
    setBusy(true);setError('');setNotice('');
    try{
      await supplyChainApi.saveRawMaterial({id:row.id,material_code:row.material_code,old_material_code:row.old_material_code,name_ar:row.name_ar,name_en:row.name_en,material_group:row.material_group,base_uom:row.base_uom,description:row.description,source_reference:row.source_reference,safety_stock:Number(row.safety_stock||0),reorder_point:Number(row.reorder_point||0),minimum_order_qty:row.minimum_order_qty,purchase_pack_qty:row.purchase_pack_qty,lead_time_days:row.lead_time_days,is_active:next,notes:row.notes});
      setNotice(next?text(ar,'تم تفعيل الخامة.','Material activated.'):text(ar,'تم تعطيل الخامة مع الحفاظ على تاريخها.','Material deactivated; history preserved.'));
      await refresh();
    }catch(e:any){setError(e?.message||'Material status update failed');}finally{setBusy(false);}
  };

  return <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" dir={ar?'rtl':'ltr'}>
    <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-2"><div className="rounded-xl bg-emerald-50 p-2 text-emerald-700"><ShieldCheck className="h-5 w-5"/></div><div><h2 className="font-black text-slate-900">{text(ar,'سجل الخامات Material Master','Raw Material Master')}</h2><p className="mt-1 text-[11px] text-slate-500">{text(ar,'سجل تشغيلي مستقل عن BOM. لا يستورد أو يعتمد بيانات staging تلقائيًا.','Operational master separate from BOM. No staging records are auto-imported or approved.')}</p></div></div><div className="flex gap-2"><button onClick={()=>void refresh()} disabled={loading||busy} className="rounded-xl border px-3 py-2 text-xs font-bold"><RefreshCw className={`h-4 w-4 ${loading?'animate-spin':''}`}/></button>{canEdit&&<button onClick={()=>{reset();setShowForm(true);}} className="flex items-center gap-2 rounded-xl bg-emerald-700 px-3 py-2 text-xs font-bold text-white"><PackagePlus className="h-4 w-4"/>{text(ar,'إضافة خامة','Add material')}</button>}</div></div>
    {error&&<div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">{error}</div>}{notice&&<div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">{notice}</div>}
    {showForm&&canEdit&&<div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4"><div className="flex items-center justify-between"><h3 className="text-sm font-black">{editingId?text(ar,'تعديل بيانات الخامة','Edit material'):text(ar,'تسجيل خامة جديدة','Register new material')}</h3><button onClick={reset} className="rounded-lg border bg-white p-2"><X className="h-4 w-4"/></button></div><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <div><label className={label}>{text(ar,'الكود الحالي *','Current material code *')}</label><input className={input} value={form.material_code} onChange={e=>setForm({...form,material_code:e.target.value})}/></div>
      <div><label className={label}>{text(ar,'الكود القديم / البديل','Old / legacy code')}</label><input className={input} value={form.old_material_code} onChange={e=>setForm({...form,old_material_code:e.target.value})}/></div>
      <div><label className={label}>{text(ar,'الاسم العربي *','Arabic name *')}</label><input className={input} value={form.name_ar} onChange={e=>setForm({...form,name_ar:e.target.value})}/></div>
      <div><label className={label}>{text(ar,'الاسم الإنجليزي','English name')}</label><input className={input} value={form.name_en} onChange={e=>setForm({...form,name_en:e.target.value})}/></div>
      <div><label className={label}>{text(ar,'مجموعة الخامة','Material group')}</label><input className={input} value={form.material_group} onChange={e=>setForm({...form,material_group:e.target.value})}/></div>
      <div><label className={label}>{text(ar,'وحدة القياس الأساسية *','Base UOM *')}</label><input className={input} value={form.base_uom} onChange={e=>setForm({...form,base_uom:e.target.value})} placeholder="KG / M / PC"/></div>
      <div><label className={label}>{text(ar,'مخزون الأمان','Safety stock')}</label><input className={input} type="number" min="0" step="any" value={form.safety_stock} onChange={e=>setForm({...form,safety_stock:e.target.value})}/></div>
      <div><label className={label}>{text(ar,'نقطة إعادة الطلب','Reorder point')}</label><input className={input} type="number" min="0" step="any" value={form.reorder_point} onChange={e=>setForm({...form,reorder_point:e.target.value})}/></div>
      <div><label className={label}>{text(ar,'الحد الأدنى للطلب','Minimum order qty')}</label><input className={input} type="number" min="0" step="any" value={form.minimum_order_qty} onChange={e=>setForm({...form,minimum_order_qty:e.target.value})}/></div>
      <div><label className={label}>{text(ar,'كمية العبوة / الشراء','Purchase pack qty')}</label><input className={input} type="number" min="0" step="any" value={form.purchase_pack_qty} onChange={e=>setForm({...form,purchase_pack_qty:e.target.value})}/></div>
      <div><label className={label}>{text(ar,'مهلة التوريد (يوم)','Lead time (days)')}</label><input className={input} type="number" min="0" step="1" value={form.lead_time_days} onChange={e=>setForm({...form,lead_time_days:e.target.value})}/></div>
      <div><label className={label}>{text(ar,'مرجع المصدر','Source reference')}</label><input className={input} value={form.source_reference} onChange={e=>setForm({...form,source_reference:e.target.value})}/></div>
      <div className="sm:col-span-2 lg:col-span-4"><label className={label}>{text(ar,'الوصف','Description')}</label><textarea rows={2} className={input} value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/></div>
      <div className="sm:col-span-2 lg:col-span-4"><label className={label}>{text(ar,'ملاحظات','Notes')}</label><textarea rows={2} className={input} value={form.notes} onChange={e=>setForm({...form,notes:e.target.value})}/></div>
      <label className="flex items-center gap-2 text-xs font-bold"><input type="checkbox" checked={form.is_active} onChange={e=>setForm({...form,is_active:e.target.checked})}/>{text(ar,'خامة نشطة للاستخدام','Active for use')}</label>
    </div><div className="flex flex-wrap gap-2"><button disabled={busy} onClick={()=>void save()} className="rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-black text-white disabled:opacity-50">{text(ar,'حفظ سجل الخامة','Save material')}</button><button disabled={busy} onClick={reset} className="rounded-xl border bg-white px-4 py-2.5 text-xs font-bold">{text(ar,'إلغاء','Cancel')}</button></div><p className="text-[10px] leading-5 text-amber-800">{text(ar,'الكود لا يمكن تغييره بعد استخدامه في BOM أو حركات المخزون والمشتريات. التعطيل لا يحذف التاريخ.','The code becomes immutable after BOM, stock or procurement use. Deactivation never deletes history.')}</p></div>}
    <div className="flex flex-wrap gap-2"><div className="flex min-w-[220px] flex-1 items-center gap-2 rounded-xl border px-3"><Search className="h-4 w-4 text-slate-400"/><input className="w-full py-2.5 text-xs outline-none" value={query} onChange={e=>setQuery(e.target.value)} placeholder={text(ar,'بحث بالكود أو الاسم أو المجموعة','Search code, name or group')}/></div><select className={`${input} max-w-[170px]`} value={activeFilter} onChange={e=>setActiveFilter(e.target.value as any)}><option value="active">{text(ar,'النشطة','Active')}</option><option value="inactive">{text(ar,'المعطلة','Inactive')}</option><option value="all">{text(ar,'الكل','All')}</option></select></div>
    <div className="overflow-x-auto rounded-xl border border-slate-200"><table className="min-w-full text-start text-[11px]"><thead className="bg-slate-50 text-slate-600"><tr><th className="px-3 py-3">{text(ar,'الكود','Code')}</th><th className="px-3 py-3">{text(ar,'اسم الخامة','Material name')}</th><th className="px-3 py-3">{text(ar,'الكود القديم','Old code')}</th><th className="px-3 py-3">{text(ar,'المجموعة','Group')}</th><th className="px-3 py-3">{text(ar,'الوحدة','UOM')}</th><th className="px-3 py-3">{text(ar,'الحالة','Status')}</th>{canEdit&&<th className="px-3 py-3">{text(ar,'إجراءات','Actions')}</th>}</tr></thead><tbody>{filtered.slice(0,100).map(row=><tr key={row.id} className="border-t border-slate-100"><td className="whitespace-nowrap px-3 py-3 font-black text-slate-800">{row.material_code}</td><td className="px-3 py-3"><div className="font-bold text-slate-800">{row.name_ar}</div><div className="text-slate-500">{row.name_en||'—'}</div></td><td className="px-3 py-3 text-slate-600">{row.old_material_code||'—'}</td><td className="px-3 py-3">{row.material_group||'—'}</td><td className="px-3 py-3">{row.base_uom}</td><td className="px-3 py-3">{row.is_active?text(ar,'نشطة','Active'):text(ar,'معطلة','Inactive')}</td>{canEdit&&<td className="px-3 py-3"><div className="flex gap-1"><button onClick={()=>beginEdit(row)} className="rounded-lg border p-2 text-emerald-700" title={text(ar,'تعديل','Edit')}><Edit3 className="h-3.5 w-3.5"/></button><button onClick={()=>void toggleActive(row)} disabled={busy} className="rounded-lg border p-2 text-slate-600" title={row.is_active?text(ar,'تعطيل','Deactivate'):text(ar,'تفعيل','Activate')}><CheckCircle2 className="h-3.5 w-3.5"/></button></div></td>}</tr>)}{!filtered.length&&<tr><td colSpan={canEdit?7:6} className="px-4 py-10 text-center text-xs text-slate-500">{loading?text(ar,'جارٍ التحميل…','Loading…'):text(ar,'لا توجد خامات تطابق البحث.','No materials match the search.')}</td></tr>}</tbody></table></div>
    {filtered.length>100&&<p className="text-[10px] text-slate-500">{text(ar,`يتم عرض أول 100 نتيجة من ${filtered.length}. استخدم البحث لتضييق القائمة.`,`Showing first 100 of ${filtered.length}. Use search to narrow the list.`)}</p>}
  </section>;
}
