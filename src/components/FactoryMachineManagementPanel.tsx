import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Factory, Plus, RefreshCw, Save, Pencil, Power, Gauge, Wrench } from 'lucide-react';
import { Language } from '../utils/translations.ts';
import { factoryMachinesApi } from '../api/factoryMachinesApi.ts';

const departments = [
  ['wire_chassis', 'السلك وتكوين الشاسيه', 'Wire & Chassis'],
  ['quilting_tailoring', 'التطريز والتفصيل', 'Quilting & Tailoring'],
  ['upholstery_assembly', 'التنجيد والتجميع', 'Upholstery & Assembly'],
  ['tape_edge', 'التيب', 'Tape Edge'],
  ['packaging', 'التغليف', 'Packaging']
];
const field = 'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-emerald-500';
const label = 'mb-1 block text-[11px] font-bold text-slate-600';
const emptyMachine = { machine_code: '', name_ar: '', name_en: '', department_code: '', machine_group: '', production_line_type: '', status: 'inactive', source_reference: '', location: '', commissioning_date: '', notes: '' };

export default function FactoryMachineManagementPanel({ lang, currentRole, onLogAudit }: { lang: Language; currentRole: string; onLogAudit?: (action: string, details: string, recordId?: string, tableName?: string) => void }) {
  const ar = lang === 'ar';
  const canEdit = currentRole === 'Administrator' || currentRole === 'Production Manager';
  const [machines, setMachines] = useState<any[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [capabilities, setCapabilities] = useState<any[]>([]);
  const [rates, setRates] = useState<any[]>([]);
  const [shifts, setShifts] = useState<any[]>([]);
  const [downtime, setDowntime] = useState<any[]>([]);
  const [machineForm, setMachineForm] = useState<any>(emptyMachine);
  const [capForm, setCapForm] = useState<any>({ operation_code: '', operation_name_ar: '', operation_name_en: '', production_line_type: '', source_reference: '' });
  const [rateForm, setRateForm] = useState<any>({ operation_code: '', capacity_unit: '', output_per_hour: '', output_per_cycle: '', cycle_minutes: '', setup_minutes: '', efficiency_factor: '', effective_from: '', effective_to: '', source_reference: '', notes: '' });
  const [shiftForm, setShiftForm] = useState<any>({ shift_code: '', weekday: '', shift_start: '', shift_end: '', break_minutes: '', effective_from: '', effective_to: '', is_active: false });
  const [downtimeForm, setDowntimeForm] = useState<any>({ downtime_type: '', starts_at: '', ends_at: '', status: 'scheduled', reason: '', source_reference: '' });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async (preferredId?: string) => {
    setLoading(true); setError('');
    try {
      const rows = await factoryMachinesApi.list();
      setMachines(rows);
      const preferred = preferredId || selectedId;
      const keep = rows.some((row: any) => row.id === preferred) ? preferred : rows[0]?.id || '';
      setSelectedId(keep);
      if (keep) {
        const [caps, capacityRates, machineShifts, machineDowntime] = await Promise.all([factoryMachinesApi.listCapabilities(keep), factoryMachinesApi.listRates(keep), factoryMachinesApi.listShifts(keep), factoryMachinesApi.listDowntime(keep)]);
        setCapabilities(caps); setRates(capacityRates); setShifts(machineShifts); setDowntime(machineDowntime);
      } else { setCapabilities([]); setRates([]); setShifts([]); setDowntime([]); }
    } catch (e: any) { setError(e.message || String(e)); }
    finally { setLoading(false); }
  }, [selectedId]);
  useEffect(() => { void load(); }, []);
  useEffect(() => {
    if (!selectedId) return;
    let active = true;
    Promise.all([factoryMachinesApi.listCapabilities(selectedId), factoryMachinesApi.listRates(selectedId), factoryMachinesApi.listShifts(selectedId), factoryMachinesApi.listDowntime(selectedId)])
      .then(([caps, capacityRates, machineShifts, machineDowntime]) => { if (active) { setCapabilities(caps); setRates(capacityRates); setShifts(machineShifts); setDowntime(machineDowntime); } })
      .catch((e: any) => { if (active) setError(e.message || String(e)); });
    return () => { active = false; };
  }, [selectedId]);

  const editMachine = (row: any) => {
    setEditingId(row.id);
    setMachineForm({ ...emptyMachine, ...row, commissioning_date: row.commissioning_date || '' });
    setNotice('');
  };
  const saveMachine = async (event: React.FormEvent) => {
    event.preventDefault(); if (!canEdit) return;
    if (!machineForm.machine_code.trim() || !machineForm.name_ar.trim() || !machineForm.department_code || !machineForm.production_line_type || machineForm.source_reference.trim().length < 3) { setError(ar ? 'كود الماكينة والاسم العربي مطلوبان.' : 'Machine code and Arabic name are required.'); return; }
    setSaving(true); setError(''); setNotice('');
    try {
      const payload = { ...machineForm, machine_code: machineForm.machine_code.trim(), name_ar: machineForm.name_ar.trim(), name_en: machineForm.name_en.trim() || null, machine_group: machineForm.machine_group.trim() || null, source_reference: machineForm.source_reference.trim(), location: machineForm.location.trim() || null, commissioning_date: machineForm.commissioning_date || null, notes: machineForm.notes.trim() || null };
      const saved = await factoryMachinesApi.saveMachine(editingId, payload);
      onLogAudit?.(editingId ? 'UPDATE_FACTORY_MACHINE' : 'CREATE_FACTORY_MACHINE', `Machine ${saved.machine_code}`, saved.id, 'factory_machines');
      setEditingId(null); setMachineForm(emptyMachine); setSelectedId(saved.id); setNotice(ar ? 'تم حفظ بيانات الماكينة.' : 'Machine saved.'); await load(saved.id);
    } catch (e: any) { setError(e.message || String(e)); }
    finally { setSaving(false); }
  };
  const saveCapability = async (event: React.FormEvent) => {
    event.preventDefault(); if (!canEdit || !selectedId) return;
    if (!capForm.operation_code.trim() || !capForm.operation_name_ar.trim() || !capForm.production_line_type || capForm.source_reference.trim().length < 3) { setError(ar ? 'كود العملية واسمها مطلوبان.' : 'Operation code and Arabic name are required.'); return; }
    setSaving(true); setError('');
    try {
      const saved = await factoryMachinesApi.saveCapability(null, { ...capForm, machine_id: selectedId, operation_code: capForm.operation_code.trim(), operation_name_ar: capForm.operation_name_ar.trim(), operation_name_en: capForm.operation_name_en.trim() || null, source_reference: capForm.source_reference.trim() || null });
      onLogAudit?.('CREATE_MACHINE_CAPABILITY', `Capability ${saved.operation_code}`, saved.id, 'machine_capabilities');
      setCapForm({ operation_code: '', operation_name_ar: '', operation_name_en: '', production_line_type: '', source_reference: '' });
      setCapabilities(await factoryMachinesApi.listCapabilities(selectedId)); setNotice(ar ? 'تم تسجيل قدرة التشغيل.' : 'Machine capability saved.');
    } catch (e: any) { setError(e.message || String(e)); }
    finally { setSaving(false); }
  };
  const saveRate = async (event: React.FormEvent) => {
    event.preventDefault(); if (!canEdit || !selectedId) return;
    if (!rateForm.capacity_unit.trim() || !rateForm.effective_from || rateForm.source_reference.trim().length < 3 || (rateForm.effective_to && rateForm.effective_to < rateForm.effective_from)) { setError(ar ? 'وحدة الطاقة وتاريخ السريان مطلوبان.' : 'Capacity unit and effective date are required.'); return; }
    const numeric = ['output_per_hour', 'output_per_cycle', 'cycle_minutes', 'setup_minutes', 'efficiency_factor'];
    const payload: any = { machine_id: selectedId, ...rateForm, operation_code: rateForm.operation_code || null, capacity_unit: rateForm.capacity_unit.trim(), effective_to: rateForm.effective_to || null, source_reference: rateForm.source_reference.trim() || null, notes: rateForm.notes.trim() || null };
    for (const key of numeric) payload[key] = rateForm[key] === '' ? null : Number(rateForm[key]);
    if (payload.setup_minutes == null || !Number.isFinite(payload.setup_minutes) || payload.setup_minutes < 0 || payload.efficiency_factor == null || !Number.isFinite(payload.efficiency_factor) || payload.efficiency_factor <= 0 || payload.efficiency_factor > 1.5) { setError(ar ? 'تحقق من زمن الإعداد ومعامل الكفاءة.' : 'Check setup time and efficiency factor.'); return; }
    if ([payload.output_per_hour, payload.output_per_cycle, payload.cycle_minutes].some((v: any) => v != null && (!Number.isFinite(v) || v <= 0))) { setError(ar ? 'معدلات الإنتاج يجب أن تكون أرقامًا موجبة وصحيحة.' : 'Output rates must be finite positive numbers.'); return; }
    if (![payload.output_per_hour, payload.output_per_cycle, payload.cycle_minutes].some((v: any) => v != null && v > 0)) { setError(ar ? 'أدخل معدلًا واحدًا موجبًا على الأقل.' : 'Enter at least one positive capacity rate.'); return; }
    setSaving(true); setError('');
    try {
      const saved = await factoryMachinesApi.saveRate(null, payload);
      onLogAudit?.('CREATE_MACHINE_CAPACITY_RATE', `Capacity rate ${saved.capacity_unit}`, saved.id, 'machine_capacity_rates');
      setRates(await factoryMachinesApi.listRates(selectedId)); setNotice(ar ? 'تم حفظ معدل الطاقة مع مرجع وتاريخ سريان.' : 'Capacity rate saved with source and effective date.');
    } catch (e: any) { setError(e.message || String(e)); }
    finally { setSaving(false); }
  };
  const saveShift = async (event: React.FormEvent) => {
    event.preventDefault(); if (!canEdit || !selectedId) return;
    if (!shiftForm.shift_code.trim() || shiftForm.weekday === '' || !shiftForm.shift_start || !shiftForm.shift_end || !shiftForm.effective_from || shiftForm.break_minutes === '' || !Number.isFinite(Number(shiftForm.break_minutes)) || !Number.isInteger(Number(shiftForm.break_minutes)) || Number(shiftForm.break_minutes) < 0 || !Number.isInteger(Number(shiftForm.weekday)) || Number(shiftForm.weekday) < 0 || Number(shiftForm.weekday) > 6 || (shiftForm.effective_to && shiftForm.effective_to < shiftForm.effective_from) || shiftForm.shift_start === shiftForm.shift_end) { setError(ar ? 'أدخل كود الوردية وتاريخ السريان وأوقاتًا مختلفة.' : 'Enter shift code, effective date and distinct shift times.'); return; }
    setSaving(true); setError('');
    try {
      const saved = await factoryMachinesApi.saveShift({ ...shiftForm, machine_id: selectedId, weekday: Number(shiftForm.weekday), break_minutes: Number(shiftForm.break_minutes), effective_to: shiftForm.effective_to || null });
      onLogAudit?.('CREATE_MACHINE_SHIFT', `Shift ${saved.shift_code}`, saved.id, 'machine_calendar_shifts');
      setShifts(await factoryMachinesApi.listShifts(selectedId)); setNotice(ar ? 'تم حفظ الوردية.' : 'Machine shift saved.');
    } catch (e: any) { setError(e.message || String(e)); }
    finally { setSaving(false); }
  };
  const saveDowntime = async (event: React.FormEvent) => {
    event.preventDefault(); if (!canEdit || !selectedId) return;
    if (!downtimeForm.downtime_type || !downtimeForm.starts_at || !downtimeForm.ends_at || new Date(downtimeForm.ends_at) <= new Date(downtimeForm.starts_at) || downtimeForm.reason.trim().length < 4) { setError(ar ? 'أدخل فترة توقف صحيحة وسببًا واضحًا.' : 'Enter a valid downtime range and a clear reason.'); return; }
    setSaving(true); setError('');
    try {
      const saved = await factoryMachinesApi.saveDowntime({ ...downtimeForm, machine_id: selectedId, starts_at: new Date(downtimeForm.starts_at).toISOString(), ends_at: new Date(downtimeForm.ends_at).toISOString(), reason: downtimeForm.reason.trim(), source_reference: downtimeForm.source_reference.trim() || null });
      onLogAudit?.('CREATE_MACHINE_DOWNTIME', `Downtime ${saved.downtime_type}`, saved.id, 'machine_downtime_windows');
      setDowntime(await factoryMachinesApi.listDowntime(selectedId)); setNotice(ar ? 'تم تسجيل التوقف.' : 'Machine downtime recorded.');
    } catch (e: any) { setError(e.message || String(e)); }
    finally { setSaving(false); }
  };
  const toggleActive = async (row: any) => {
    if (!canEdit) return;
    if (!window.confirm(ar ? 'تغيير حالة الماكينة؟ لن يتم حذف سجلاتها التاريخية.' : 'Change machine status? Historical records will not be deleted.')) return;
    try { await factoryMachinesApi.setMachineActive(row.id, row.status !== 'active'); onLogAudit?.('CHANGE_FACTORY_MACHINE_STATUS', `${row.machine_code}: ${row.status}`, row.id, 'factory_machines'); await load(); }
    catch (e: any) { setError(e.message || String(e)); }
  };

  return <div className="space-y-4" dir={ar ? 'rtl' : 'ltr'}>
    <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4">
      <div className="flex items-center gap-3"><span className="rounded-xl bg-indigo-50 p-3 text-indigo-700"><Factory className="h-5 w-5" /></span><div><h2 className="font-black text-slate-900">{ar ? 'سجل الماكينات وقدرات التشغيل' : 'Machine Master & Capabilities'}</h2><p className="mt-1 text-[11px] text-slate-500">{ar ? 'بيانات فعلية من Supabase فقط. لا تُنشأ معدلات أو ورديات افتراضية.' : 'Live Supabase records only. No default capacity or shift values are fabricated.'}</p></div></div>
      <button onClick={() => void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-bold"><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />{ar ? 'تحديث' : 'Refresh'}</button>
    </header>
    {error && <div className="flex gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900"><AlertTriangle className="h-4 w-4 shrink-0" />{error}</div>}
    {notice && <div className="flex gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800"><CheckCircle2 className="h-4 w-4" />{notice}</div>}
    <div className="grid gap-4 xl:grid-cols-[0.8fr_1.2fr]">
      <section className="space-y-3 rounded-2xl border bg-white p-4">
        <div className="flex items-center justify-between"><h3 className="text-sm font-black">{ar ? 'الماكينات المسجلة' : 'Registered machines'} <span className="text-slate-400">({machines.length})</span></h3>{canEdit && <button onClick={() => { setEditingId(null); setMachineForm(emptyMachine); }} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white"><Plus className="h-4 w-4" />{ar ? 'إضافة ماكينة' : 'Add machine'}</button>}</div>
        <div className="max-h-[440px] space-y-2 overflow-auto">{machines.map(row => <div key={row.id} className={`rounded-xl border p-3 ${selectedId === row.id ? 'border-emerald-500 bg-emerald-50/50' : 'border-slate-200'}`}><div className="flex items-start justify-between gap-2"><button onClick={() => setSelectedId(row.id)} className="min-w-0 flex-1 text-start"><div className="font-bold text-slate-800">{row.machine_code} · {row.name_ar}</div><div className="mt-1 text-[10px] text-slate-500">{departments.find(d => d[0] === row.department_code)?.[ar ? 1 : 2] || row.department_code} · {row.production_line_type} · {row.status} · {row.source_reference || (ar?'بلا مرجع':'No source')}</div></button><div className="flex gap-1">{canEdit && <button title={ar ? 'تعديل' : 'Edit'} onClick={() => editMachine(row)} className="rounded-md border p-1.5"><Pencil className="h-3.5 w-3.5" /></button>}{canEdit && <button title={ar ? 'تفعيل/تعطيل' : 'Activate/deactivate'} disabled={!['active','inactive'].includes(row.status)} onClick={() => void toggleActive(row)} className="rounded-md border p-1.5 disabled:opacity-30"><Power className="h-3.5 w-3.5" /></button>}</div></div></div>)}{!loading && !machines.length && <p className="rounded-lg bg-slate-50 p-4 text-center text-xs text-slate-500">{ar ? 'لا توجد ماكينات مسجلة. أضف بيانات الماكينات المعتمدة من المصنع.' : 'No machines registered. Add factory-confirmed machine records.'}</p>}</div>
      </section>
      <div className="space-y-4">
        {(editingId || machineForm !== emptyMachine) && canEdit && <form onSubmit={saveMachine} className="space-y-3 rounded-2xl border bg-white p-4"><div className="flex items-center justify-between"><h3 className="font-black">{editingId ? (ar ? 'تعديل ماكينة' : 'Edit machine') : (ar ? 'ماكينة جديدة' : 'New machine')}</h3><button type="button" onClick={() => { setEditingId(null); setMachineForm(emptyMachine); }} className="text-xs text-slate-500">{ar ? 'إلغاء' : 'Cancel'}</button></div><div className="grid gap-3 md:grid-cols-2">
          <label><span className={label}>{ar ? 'كود الماكينة' : 'Machine code'}</span><input className={field} value={machineForm.machine_code} onChange={e => setMachineForm({ ...machineForm, machine_code: e.target.value })} /></label>
          <label><span className={label}>{ar ? 'الاسم العربي' : 'Arabic name'}</span><input className={field} value={machineForm.name_ar} onChange={e => setMachineForm({ ...machineForm, name_ar: e.target.value })} /></label>
          <label><span className={label}>{ar ? 'الاسم الإنجليزي' : 'English name'}</span><input className={field} value={machineForm.name_en} onChange={e => setMachineForm({ ...machineForm, name_en: e.target.value })} /></label>
          <label><span className={label}>{ar ? 'القسم' : 'Department'}</span><select className={field} value={machineForm.department_code} onChange={e => setMachineForm({ ...machineForm, department_code: e.target.value })}><option value="">{ar?'اختر القسم':'Select department'}</option>{departments.map(d => <option key={d[0]} value={d[0]}>{d[ar ? 1 : 2]}</option>)}</select></label>
          <label><span className={label}>{ar ? 'نوع خط الإنتاج' : 'Production line type'}</span><select className={field} value={machineForm.production_line_type} onChange={e => setMachineForm({ ...machineForm, production_line_type: e.target.value })}><option value="">{ar?'اختر نوع الخط':'Select line type'}</option><option value="both">both</option><option value="manual">manual</option><option value="automatic">automatic</option></select></label>
          <label><span className={label}>{ar ? 'الحالة' : 'Status'}</span><select className={field} value={machineForm.status} onChange={e => setMachineForm({ ...machineForm, status: e.target.value })}>{['active','inactive','maintenance','blocked'].map(v => <option key={v}>{v}</option>)}</select></label>
          <label><span className={label}>{ar ? 'مجموعة الماكينة' : 'Machine group'}</span><input className={field} value={machineForm.machine_group} onChange={e => setMachineForm({ ...machineForm, machine_group: e.target.value })} /></label>
          <label><span className={label}>{ar ? 'مرجع مصدر الماكينة' : 'Machine source reference'}</span><input className={field} value={machineForm.source_reference} onChange={e => setMachineForm({ ...machineForm, source_reference: e.target.value })} /></label>
          <label><span className={label}>{ar ? 'الموقع' : 'Location'}</span><input className={field} value={machineForm.location} onChange={e => setMachineForm({ ...machineForm, location: e.target.value })} /></label>
          <label><span className={label}>{ar ? 'تاريخ التشغيل' : 'Commissioning date'}</span><input type="date" className={field} value={machineForm.commissioning_date} onChange={e => setMachineForm({ ...machineForm, commissioning_date: e.target.value })} /></label>
          <label className="md:col-span-2"><span className={label}>{ar ? 'ملاحظات / مرجع' : 'Notes / reference'}</span><textarea className={field} rows={2} value={machineForm.notes} onChange={e => setMachineForm({ ...machineForm, notes: e.target.value })} /></label>
        </div><button disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white"><Save className="h-4 w-4" />{ar ? 'حفظ الماكينة' : 'Save machine'}</button></form>}
        {selectedId && <>
          <section className="space-y-3 rounded-2xl border bg-white p-4"><div className="flex items-center gap-2"><Wrench className="h-4 w-4 text-indigo-600" /><h3 className="font-black">{ar ? 'قدرات وعمليات الماكينة' : 'Machine capabilities'}</h3></div><div className="space-y-2">{capabilities.map(c => <div key={c.id} className="flex flex-wrap justify-between gap-2 rounded-lg bg-slate-50 p-2 text-xs"><span className="font-bold">{c.operation_code} · {c.operation_name_ar}</span><span className="text-slate-500">{c.production_line_type}</span></div>)}{!capabilities.length && <p className="text-xs text-slate-500">{ar ? 'لم تسجل قدرات لهذه الماكينة بعد.' : 'No capabilities recorded.'}</p>}</div>{canEdit && <form onSubmit={saveCapability} className="grid gap-2 border-t pt-3 md:grid-cols-2"><input className={field} placeholder={ar ? 'كود العملية' : 'Operation code'} value={capForm.operation_code} onChange={e => setCapForm({ ...capForm, operation_code: e.target.value })} /><input className={field} placeholder={ar ? 'اسم العملية بالعربية' : 'Operation name (Arabic)'} value={capForm.operation_name_ar} onChange={e => setCapForm({ ...capForm, operation_name_ar: e.target.value })} /><input className={field} placeholder={ar ? 'الاسم الإنجليزي' : 'English name'} value={capForm.operation_name_en} onChange={e => setCapForm({ ...capForm, operation_name_en: e.target.value })} /><select className={field} value={capForm.production_line_type} onChange={e => setCapForm({ ...capForm, production_line_type: e.target.value })}><option value="">{ar?'اختر نوع الخط':'Select line type'}</option><option value="both">both</option><option value="manual">manual</option><option value="automatic">automatic</option></select><input className={`${field} md:col-span-2`} placeholder={ar ? 'مرجع إثبات القدرة' : 'Capability source reference'} value={capForm.source_reference} onChange={e => setCapForm({ ...capForm, source_reference: e.target.value })} /><button disabled={saving} className="rounded-lg bg-indigo-600 px-3 py-2 text-xs font-bold text-white md:col-span-2"><Plus className="mr-1 inline h-3.5 w-3.5" />{ar ? 'إضافة قدرة' : 'Add capability'}</button></form>}</section>
          <section className="space-y-3 rounded-2xl border bg-white p-4"><div className="flex items-center gap-2"><Gauge className="h-4 w-4 text-emerald-600" /><h3 className="font-black">{ar ? 'معدلات الطاقة والسريان' : 'Capacity rates & validity'}</h3></div><div className="space-y-2">{rates.map(r => <div key={r.id} className="rounded-lg bg-slate-50 p-3 text-xs"><div className="font-bold">{r.operation_code ? `${r.operation_code} · ` : ''}{r.capacity_unit} · {r.output_per_hour ? `${r.output_per_hour}/hour` : r.output_per_cycle ? `${r.output_per_cycle}/cycle` : `${r.cycle_minutes} min/cycle`}</div><div className="mt-1 text-[10px] text-slate-500">{r.effective_from} – {r.effective_to || 'open'} · {ar ? 'الإعداد' : 'Setup'}: {r.setup_minutes} · {ar ? 'الكفاءة' : 'Efficiency'}: {r.efficiency_factor} · {r.source_reference || (ar ? 'دون مرجع' : 'No source')}</div></div>)}{!rates.length && <p className="text-xs text-slate-500">{ar ? 'لا توجد معدلات طاقة معتمدة. لا يفترض النظام معدلًا افتراضيًا.' : 'No capacity rates. No default rate is assumed.'}</p>}</div>{canEdit && <form onSubmit={saveRate} className="grid gap-2 border-t pt-3 md:grid-cols-2"><select className={field} value={rateForm.operation_code} onChange={e=>setRateForm({...rateForm,operation_code:e.target.value})}><option value="">{ar?'معدل عام للماكينة':'Machine-wide rate'}</option>{capabilities.map(c=><option key={c.operation_code} value={c.operation_code}>{c.operation_code} · {c.operation_name_ar}</option>)}</select><input className={field} placeholder={ar ? 'وحدة الطاقة (مثال: مرتبة/ساعة)' : 'Capacity unit (e.g. mattress/hour)'} value={rateForm.capacity_unit} onChange={e => setRateForm({ ...rateForm, capacity_unit: e.target.value })} /><input className={field} type="number" min="0.00001" step="any" placeholder={ar ? 'إنتاج/ساعة' : 'Output/hour'} value={rateForm.output_per_hour} onChange={e => setRateForm({ ...rateForm, output_per_hour: e.target.value })} /><input className={field} type="number" min="0.00001" step="any" placeholder={ar ? 'إنتاج/دورة' : 'Output/cycle'} value={rateForm.output_per_cycle} onChange={e => setRateForm({ ...rateForm, output_per_cycle: e.target.value })} /><input className={field} type="number" min="0.00001" step="any" placeholder={ar ? 'دقائق/دورة' : 'Minutes/cycle'} value={rateForm.cycle_minutes} onChange={e => setRateForm({ ...rateForm, cycle_minutes: e.target.value })} /><input className={field} type="number" min="0" step="any" placeholder={ar ? 'زمن الإعداد بالدقائق' : 'Setup minutes'} value={rateForm.setup_minutes} onChange={e => setRateForm({ ...rateForm, setup_minutes: e.target.value })} /><input className={field} type="number" min="0.0001" max="1.5" step="0.0001" placeholder={ar ? 'معامل الكفاءة' : 'Efficiency factor'} value={rateForm.efficiency_factor} onChange={e => setRateForm({ ...rateForm, efficiency_factor: e.target.value })} /><input className={field} type="date" value={rateForm.effective_from} onChange={e => setRateForm({ ...rateForm, effective_from: e.target.value })} /><input className={field} type="date" value={rateForm.effective_to} onChange={e => setRateForm({ ...rateForm, effective_to: e.target.value })} /><input className={field} placeholder={ar ? 'مرجع معدل الطاقة' : 'Capacity source reference'} value={rateForm.source_reference} onChange={e => setRateForm({ ...rateForm, source_reference: e.target.value })} /><button disabled={saving} className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white md:col-span-2"><Plus className="mr-1 inline h-3.5 w-3.5" />{ar ? 'إضافة معدل موثق' : 'Add sourced rate'}</button></form>}</section>
          <section className="space-y-3 rounded-2xl border bg-white p-4"><div className="flex items-center gap-2"><Gauge className="h-4 w-4 text-sky-600"/><h3 className="font-black">{ar?'ورديات الماكينة':'Machine shifts'}</h3></div><div className="space-y-1">{shifts.map(row=><div key={row.id} className="rounded-lg bg-slate-50 p-2 text-[11px]">{row.shift_code} · {['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'][row.weekday]} · {row.shift_start}–{row.shift_end} · {ar?'راحة':'Break'} {row.break_minutes} {ar?'دقيقة':'min'} · {row.effective_from}–{row.effective_to||'∞'}</div>)}{!shifts.length&&<p className="text-xs text-slate-500">{ar?'لا توجد ورديات مسجلة.':'No shifts recorded.'}</p>}</div>{canEdit&&<form onSubmit={saveShift} className="grid gap-2 border-t pt-3 md:grid-cols-2"><input className={field} placeholder={ar?'كود الوردية':'Shift code'} value={shiftForm.shift_code} onChange={e=>setShiftForm({...shiftForm,shift_code:e.target.value})}/><select className={field} value={shiftForm.weekday} onChange={e=>setShiftForm({...shiftForm,weekday:e.target.value})}><option value="">{ar?'اختر يوم العمل':'Select weekday'}</option>{(ar?['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت']:['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday']).map((d,i)=><option key={i} value={i}>{d}</option>)}</select><input className={field} type="time" value={shiftForm.shift_start} onChange={e=>setShiftForm({...shiftForm,shift_start:e.target.value})}/><input className={field} type="time" value={shiftForm.shift_end} onChange={e=>setShiftForm({...shiftForm,shift_end:e.target.value})}/><input className={field} type="number" min="0" placeholder={ar?'دقائق الراحة':'Break minutes'} value={shiftForm.break_minutes} onChange={e=>setShiftForm({...shiftForm,break_minutes:e.target.value})}/><input className={field} type="date" value={shiftForm.effective_from} onChange={e=>setShiftForm({...shiftForm,effective_from:e.target.value})}/><input className={field} type="date" value={shiftForm.effective_to} onChange={e=>setShiftForm({...shiftForm,effective_to:e.target.value})}/><label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={shiftForm.is_active} onChange={e=>setShiftForm({...shiftForm,is_active:e.target.checked})}/>{ar?'تفعيل الوردية بعد التحقق':'Activate shift after verification'}</label><button disabled={saving} className="rounded-lg bg-sky-700 px-3 py-2 text-xs font-bold text-white md:col-span-2"><Plus className="mr-1 inline h-3.5 w-3.5"/>{ar?'إضافة وردية':'Add shift'}</button></form>}</section>
          <section className="space-y-3 rounded-2xl border bg-white p-4"><div className="flex items-center gap-2"><Wrench className="h-4 w-4 text-amber-600"/><h3 className="font-black">{ar?'سجل التوقفات':'Downtime register'}</h3></div><div className="space-y-1">{downtime.map(row=><div key={row.id} className="rounded-lg bg-slate-50 p-2 text-[11px]">{row.downtime_type} · {new Date(row.starts_at).toLocaleString()} – {new Date(row.ends_at).toLocaleString()} · {row.status}<p className="mt-1 text-slate-500">{row.reason}</p></div>)}{!downtime.length&&<p className="text-xs text-slate-500">{ar?'لا توجد توقفات مسجلة.':'No downtime recorded.'}</p>}</div>{canEdit&&<form onSubmit={saveDowntime} className="grid gap-2 border-t pt-3 md:grid-cols-2"><select className={field} value={downtimeForm.downtime_type} onChange={e=>setDowntimeForm({...downtimeForm,downtime_type:e.target.value})}><option value="">{ar?'اختر نوع التوقف':'Select downtime type'}</option>{['planned_maintenance','unplanned_breakdown','setup','holiday','other'].map(v=><option key={v}>{v}</option>)}</select><select className={field} value={downtimeForm.status} onChange={e=>setDowntimeForm({...downtimeForm,status:e.target.value})}>{['scheduled','in_progress','completed','cancelled'].map(v=><option key={v}>{v}</option>)}</select><input className={field} type="datetime-local" value={downtimeForm.starts_at} onChange={e=>setDowntimeForm({...downtimeForm,starts_at:e.target.value})}/><input className={field} type="datetime-local" value={downtimeForm.ends_at} onChange={e=>setDowntimeForm({...downtimeForm,ends_at:e.target.value})}/><input className={`${field} md:col-span-2`} placeholder={ar?'سبب التوقف':'Downtime reason'} value={downtimeForm.reason} onChange={e=>setDowntimeForm({...downtimeForm,reason:e.target.value})}/><input className={`${field} md:col-span-2`} placeholder={ar?'مرجع الصيانة / البلاغ':'Maintenance / incident reference'} value={downtimeForm.source_reference} onChange={e=>setDowntimeForm({...downtimeForm,source_reference:e.target.value})}/><button disabled={saving} className="rounded-lg bg-amber-700 px-3 py-2 text-xs font-bold text-white md:col-span-2"><Plus className="mr-1 inline h-3.5 w-3.5"/>{ar?'تسجيل توقف':'Record downtime'}</button></form>}</section>
        </>}
      </div>
    </div>
    {!canEdit && <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">{ar ? 'وضع قراءة فقط. إضافة وتعديل الماكينات والقدرات ومعدلات الطاقة متاحان لمدير الإنتاج والمسؤول فقط.' : 'Read-only. Machine, capability and capacity-rate maintenance is restricted to Production Manager and Administrator.'}</p>}
  </div>;
}
