import React, { useEffect, useMemo, useState } from 'react';
import { Activity, AlertTriangle, Boxes, RefreshCw, Scale, TrendingUp } from 'lucide-react';
import { productionExecutionApi } from '../api/productionExecutionApi.ts';
import { supplyChainApi } from '../api/supplyChainApi.ts';

const n = (v: any) => Number.isFinite(Number(v)) ? Number(v) : 0;
const localDate = (value: string | Date) => { const d = new Date(value); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
const todayLocal = () => localDate(new Date());

export default function ProductionControlTower({ orders, batches, lang }: { orders: any[]; batches: any[]; lang: 'ar'|'en' }) {
  const ar = lang === 'ar';
  const [events, setEvents] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [orderId, setOrderId] = useState('');
  const [materials, setMaterials] = useState<any[]>([]);
  const [materialLoading, setMaterialLoading] = useState(false);
  const [materialError, setMaterialError] = useState('');

  const refresh = async () => {
    setLoading(true); setError('');
    try {
      const lines = (batches || []).flatMap((b: any) => b.production_batch_lines || []);
      setEvents(await productionExecutionApi.getBatchLinesEvents(lines.map((line: any) => line.id)));
    } catch (e: any) { setError(e?.message || 'تعذر تحميل بيانات التنفيذ'); }
    finally { setLoading(false); }
  };
  useEffect(() => { void refresh(); }, [batches]);

  const daily = useMemo(() => {
    const date = todayLocal();
    const rows = events.filter(e => localDate(e.created_at) === date);
    const sum = (type: string) => rows.filter(e => e.event_type === type).reduce((a,e) => a+n(e.quantity),0);
    const departments = new Map<string, number>();
    rows.forEach(e => { const key = e.manufacturing_routing_steps?.department_code || 'UNASSIGNED'; departments.set(key,(departments.get(key)||0)+n(e.quantity)); });
    return { rows, processed: sum('processed'), good: sum('good_output'), defects: sum('defect'), rework: sum('rework'), departments: [...departments.entries()].sort((a,b)=>b[1]-a[1]) };
  }, [events]);

  const loadMaterials = async (id: string) => {
    setOrderId(id); setMaterialError(''); setMaterials([]);
    if (!id) return;
    setMaterialLoading(true);
    try { setMaterials(await supplyChainApi.getProductionMaterialReconciliation(id)); }
    catch (e: any) { setMaterialError(e?.message || 'تعذر تحميل مطابقة الخامات. تأكد من تطبيق Migration 024 على بيئة الاختبار.'); }
    finally { setMaterialLoading(false); }
  };
  const unmapped = materials.filter(r => r.mapping_status !== 'MAPPED');
  const over = materials.filter(r => n(r.variance_quantity) > 0.00001);

  return <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5" dir={ar?'rtl':'ltr'}>
    <div className="flex flex-wrap items-center justify-between gap-3"><div><div className="flex items-center gap-2"><Activity className="h-5 w-5 text-emerald-600"/><h3 className="font-black text-slate-900">{ar?'مركز مراقبة الإنتاج المتكامل':'Integrated Production Control Tower'}</h3></div><p className="mt-1 text-xs text-slate-500">{ar?'قراءة مباشرة من سجلات التشغيل المحملة؛ مؤشرات اليوم حسب تاريخ الجهاز المحلي.':'Live read model from loaded execution events; daily metrics use the device local date.'}</p></div><button onClick={()=>void refresh()} disabled={loading} className="flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold"><RefreshCw className={`h-4 w-4 ${loading?'animate-spin':''}`}/>{ar?'تحديث':'Refresh'}</button></div>
    {error && <p className="rounded-lg bg-rose-50 p-3 text-xs text-rose-700">{error}</p>}
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {[[ar?'تشغيلات مسجلة اليوم':'Events today',daily.rows.length,Activity],[ar?'كمية تمت معالجتها':'Processed qty',daily.processed,TrendingUp],[ar?'إنتاج جيد مسجل':'Good output',daily.good,Boxes],[ar?'عيوب مسجلة':'Defects reported',daily.defects,AlertTriangle]].map(([label,value,Icon]:any)=><div key={label} className="rounded-xl border border-slate-100 bg-slate-50 p-3"><div className="flex items-center justify-between text-slate-500"><span className="text-[11px]">{label}</span><Icon className="h-4 w-4"/></div><b className="mt-2 block text-2xl">{Number(value).toLocaleString()}</b></div>)}
    </div>
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="rounded-xl border border-slate-100 p-3"><h4 className="mb-3 text-xs font-black">{ar?'حركة الأقسام اليوم':'Department activity today'}</h4>{daily.departments.length ? <div className="space-y-2">{daily.departments.map(([dept,qty]:any)=><div key={dept} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs"><b>{dept}</b><span>{n(qty).toLocaleString()}</span></div>)}</div> : <p className="text-xs text-slate-400">{ar?'لا توجد أحداث تشغيل مسجلة اليوم.':'No production events recorded today.'}</p>}<p className="mt-3 text-[10px] text-slate-400">{ar?'إعادة التشغيل المسجلة اليوم: ':'Rework events today: '}{daily.rework.toLocaleString()} · {ar?'لا تجمع كميات المراحل المختلفة كإنتاج نهائي.':'Do not sum routing-stage quantities as finished output.'}</p></div>
      <div className="rounded-xl border border-slate-100 p-3"><div className="mb-3 flex items-center gap-2"><Scale className="h-4 w-4 text-emerald-600"/><h4 className="text-xs font-black">{ar?'مطابقة استهلاك الخامات مع BOM':'BOM vs actual material reconciliation'}</h4></div><select value={orderId} onChange={e=>void loadMaterials(e.target.value)} className="w-full rounded-lg border border-slate-200 bg-white p-2 text-xs"><option value="">{ar?'اختر أمر إنتاج':'Select production order'}</option>{(orders||[]).map((o:any)=><option key={o.id} value={o.id}>{o.orderNumber || o.order_number || o.id}</option>)}</select>
        {materialLoading && <p className="mt-3 text-xs text-slate-500">{ar?'جارٍ تحميل المطابقة...':'Loading reconciliation...'}</p>}{materialError && <p className="mt-3 rounded-lg bg-amber-50 p-2 text-xs text-amber-800">{materialError}</p>}
        {materials.length>0 && <><div className="mt-3 grid grid-cols-3 gap-2 text-center"><div className="rounded-lg bg-slate-50 p-2"><b className="block text-lg">{materials.length}</b><span className="text-[10px] text-slate-500">{ar?'مكونات':'Components'}</span></div><div className="rounded-lg bg-amber-50 p-2"><b className="block text-lg">{unmapped.length}</b><span className="text-[10px] text-amber-700">{ar?'غير مربوطة':'Unmapped'}</span></div><div className="rounded-lg bg-rose-50 p-2"><b className="block text-lg">{over.length}</b><span className="text-[10px] text-rose-700">{ar?'تجاوز المخطط':'Over plan'}</span></div></div><div className="mt-3 max-h-52 overflow-auto"><table className="w-full text-[10px]"><thead className="sticky top-0 bg-white text-slate-500"><tr><th className="p-2 text-start">{ar?'الخامة':'Material'}</th><th className="p-2">{ar?'المخطط':'Planned'}</th><th className="p-2">{ar?'الصرف':'Issued'}</th><th className="p-2">{ar?'الهالك':'Waste'}</th><th className="p-2">{ar?'المرتجع':'Returned'}</th><th className="p-2">{ar?'الانحراف':'Variance'}</th></tr></thead><tbody>{materials.map((r:any,i:number)=><tr key={`${r.production_order_line_id}-${r.material_id||i}`} className="border-t"><td className="p-2"><b>{r.material_code||'UNMAPPED'}</b><div className="text-slate-500">{r.material_name||r.bom_component_name}</div></td><td className="p-2 text-center">{n(r.planned_quantity)}</td><td className="p-2 text-center">{n(r.gross_issued_quantity)}</td><td className="p-2 text-center">{n(r.waste_quantity)}</td><td className="p-2 text-center">{n(r.returned_quantity)}</td><td className={`p-2 text-center font-bold ${n(r.variance_quantity)>0?'text-rose-700':'text-emerald-700'}`}>{n(r.variance_quantity).toFixed(3)}</td></tr>)}</tbody></table></div></>}
        {!materialLoading&&!materialError&&orderId&&!materials.length&&<p className="mt-3 text-xs text-slate-400">{ar?'لا توجد مكونات مطابقة أو لا توجد بيانات BOM/صرف لهذا الأمر.':'No reconciliation rows or no BOM/issue data for this order.'}</p>}
      </div>
    </div>
    <p className="text-[10px] text-slate-400">{ar?'حدود البيانات: مؤشرات اليوم تعتمد على أحداث التنفيذ المحملة للدفعات الظاهرة، ولا تمثل حضورًا أو ساعات عمل أو إنتاجًا نهائيًا معتمدًا. مطابقة المواد تعتمد على RPC الإصدار 024 وبيانات BOM المعتمدة.':'Data limits: daily metrics use events loaded for visible batches; they do not represent attendance, labor hours, or certified finished goods. Material reconciliation depends on migration 024 and approved BOM data.'}</p>
  </section>;
}
