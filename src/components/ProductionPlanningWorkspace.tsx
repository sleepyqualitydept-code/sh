import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity, AlertCircle, AlertTriangle, ArrowUpRight, CalendarDays,
  ChevronLeft, ChevronRight, Clock3, Factory, Gauge,
  Layers3, ListChecks, Package, RefreshCw, Search, Settings2, ShieldAlert,
  Wrench,
} from 'lucide-react';
import { productionPlanningBoardApi, type ProductionPlanningSnapshot } from '../api/productionPlanningBoardApi.ts';
import { findMachineScheduleOverlaps } from '../utils/productionScheduleAudit.js';
import type { Language } from '../utils/translations.ts';

const emptySnapshot: ProductionPlanningSnapshot = {
  plans: [], planLines: [], machines: [], scheduleSlots: [], machineShifts: [], machineDowntime: [], warnings: [], fetchedAt: '',
};

const numberValue = (value: unknown) => {
  const result = Number(value);
  return Number.isFinite(result) ? result : 0;
};

const startOfWeek = (value: Date) => {
  const next = new Date(value);
  next.setHours(0, 0, 0, 0);
  const weekday = (next.getDay() + 6) % 7;
  next.setDate(next.getDate() - weekday);
  return next;
};

const addDays = (value: Date, days: number) => {
  const next = new Date(value);
  next.setDate(next.getDate() + days);
  return next;
};

const dateKey = (value: Date) => `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
const dateOnly = (value: unknown) => {
  if (!value) return '';
  const parsed = new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? String(value).slice(0, 10) : dateKey(parsed);
};
const asDate = (value: unknown) => value ? new Date(String(value)) : null;
const localeFor = (lang: Language) => lang === 'ar' ? 'ar-EG' : 'en-GB';
const displayDay = (value: Date, lang: Language) => new Intl.DateTimeFormat(localeFor(lang), { weekday: 'short', day: 'numeric', month: 'short' }).format(value);
const displayTime = (value: unknown, lang: Language) => {
  const date = asDate(value);
  return date && !Number.isNaN(date.getTime()) ? new Intl.DateTimeFormat(localeFor(lang), { hour: '2-digit', minute: '2-digit' }).format(date) : '—';
};
const displayDateTime = (value: unknown, lang: Language) => {
  const date = asDate(value);
  return date && !Number.isNaN(date.getTime()) ? new Intl.DateTimeFormat(localeFor(lang), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(date) : '—';
};
const statusLabel = (status: string, ar: boolean) => ({
  scheduled: ar ? 'مجدول' : 'Scheduled',
  released: ar ? 'محرر للتشغيل' : 'Released',
  in_progress: ar ? 'قيد التشغيل' : 'In progress',
  blocked: ar ? 'متوقف / محجوب' : 'Blocked',
  completed: ar ? 'مكتمل' : 'Completed',
  draft: ar ? 'مسودة' : 'Draft',
  approved: ar ? 'معتمد' : 'Approved',
  active: ar ? 'نشطة' : 'Active',
  inactive: ar ? 'غير نشطة' : 'Inactive',
}[status] || status || '—');
const statusClass = (status: string) => ({
  scheduled: 'bg-sky-500', released: 'bg-indigo-500', in_progress: 'bg-emerald-500', blocked: 'bg-rose-500', completed: 'bg-slate-500',
}[status] || 'bg-slate-400');
const statusTextClass = (status: string) => ({
  scheduled: 'text-sky-700 bg-sky-50 border-sky-100',
  released: 'text-indigo-700 bg-indigo-50 border-indigo-100',
  in_progress: 'text-emerald-700 bg-emerald-50 border-emerald-100',
  blocked: 'text-rose-700 bg-rose-50 border-rose-100',
  completed: 'text-slate-700 bg-slate-100 border-slate-200',
}[status] || 'text-slate-600 bg-slate-50 border-slate-200');

function MetricCard({ label, value, detail, icon: Icon, tone = 'emerald' }: {
  label: string; value: string | number; detail: string; icon: React.ElementType; tone?: 'emerald' | 'blue' | 'amber' | 'rose';
}) {
  const tones = {
    emerald: 'bg-emerald-50 text-emerald-700 ring-emerald-100',
    blue: 'bg-blue-50 text-blue-700 ring-blue-100',
    amber: 'bg-amber-50 text-amber-700 ring-amber-100',
    rose: 'bg-rose-50 text-rose-700 ring-rose-100',
  };
  return <article className="erp-metric-card">
    <div className={`erp-metric-icon ${tones[tone]}`}><Icon className="h-5 w-5" /></div>
    <div className="min-w-0"><p className="erp-eyebrow">{label}</p><p className="mt-1 text-2xl font-black tracking-tight text-slate-900 tabular-nums">{value}</p><p className="mt-1 truncate text-[11px] text-slate-500">{detail}</p></div>
  </article>;
}

function EmptyPanel({ title, detail, action, onAction }: { title: string; detail: string; action?: string; onAction?: () => void }) {
  return <div className="flex min-h-48 flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 px-6 py-8 text-center">
    <div className="mb-3 rounded-2xl bg-white p-3 text-slate-400 shadow-sm"><CalendarDays className="h-6 w-6" /></div>
    <h4 className="text-sm font-bold text-slate-800">{title}</h4><p className="mt-1 max-w-lg text-xs leading-6 text-slate-500">{detail}</p>
    {action && onAction && <button type="button" onClick={onAction} className="mt-4 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 transition hover:border-emerald-300 hover:text-emerald-700">{action}</button>}
  </div>;
}

export default function ProductionPlanningWorkspace({ lang, orders }: { lang: Language; orders: any[] }) {
  const ar = lang === 'ar';
  const navigate = useNavigate();
  const [snapshot, setSnapshot] = useState<ProductionPlanningSnapshot>(emptySnapshot);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedDepartment, setSelectedDepartment] = useState('all');
  const [view, setView] = useState<'schedule' | 'backlog' | 'exceptions'>('schedule');
  const [selectedMachineId, setSelectedMachineId] = useState<string | null>(null);
  const [week, setWeek] = useState(() => startOfWeek(new Date()));
  const [refreshError, setRefreshError] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true);
    setRefreshError('');
    try {
      const next = await productionPlanningBoardApi.getSnapshot();
      setSnapshot(next);
    } catch (error: unknown) {
      setRefreshError(error instanceof Error ? error.message : String(error));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const weekEnd = useMemo(() => addDays(week, 7), [week]);
  const weekDays = useMemo(() => Array.from({ length: 7 }, (_, index) => addDays(week, index)), [week]);
  const rangeStart = week.getTime();
  const rangeEnd = weekEnd.getTime();
  const rangeDuration = rangeEnd - rangeStart;

  const visibleSlots = useMemo(() => snapshot.scheduleSlots.filter((slot: any) => {
    const start = asDate(slot.scheduled_start)?.getTime() ?? 0;
    const end = asDate(slot.scheduled_end)?.getTime() ?? 0;
    return start < rangeEnd && end > rangeStart;
  }), [snapshot.scheduleSlots, rangeStart, rangeEnd]);

  const overlapAudit = useMemo(() => findMachineScheduleOverlaps(visibleSlots), [visibleSlots]);

  const shiftSummary = useMemo(() => {
    const byMachine = new Map<string, number>();
    snapshot.machineShifts.forEach((shift: any) => {
      if (!shift.is_active) return;
      const weekday = Number(shift.weekday);
      const activeOnWeek = weekDays.some((day) => {
        const key = dateKey(day);
        return day.getDay() === weekday && String(shift.effective_from || '') <= key && (!shift.effective_to || String(shift.effective_to) >= key);
      });
      if (activeOnWeek) byMachine.set(String(shift.machine_id), (byMachine.get(String(shift.machine_id)) || 0) + 1);
    });
    return byMachine;
  }, [snapshot.machineShifts, weekDays]);

  const downtimeSummary = useMemo(() => {
    const byMachine = new Map<string, number>();
    snapshot.machineDowntime.forEach((window: any) => {
      const start = asDate(window.starts_at)?.getTime() ?? 0;
      const end = asDate(window.ends_at)?.getTime() ?? 0;
      if (start < rangeEnd && end > rangeStart) byMachine.set(String(window.machine_id), (byMachine.get(String(window.machine_id)) || 0) + 1);
    });
    return byMachine;
  }, [snapshot.machineDowntime, rangeStart, rangeEnd]);

  const exceptionItems = useMemo(() => {
    const rows: Array<{ id: string; kind: 'overlap' | 'blocked' | 'machine'; title: string; detail: string; machine?: any; slot?: any }> = [];
    overlapAudit.conflicts.forEach((conflict, index) => {
      const machine = snapshot.machines.find((item: any) => String(item.id) === conflict.machineId);
      const planNumber = (slot: any) => {
        const line = Array.isArray(slot.production_plan_lines) ? slot.production_plan_lines[0] : slot.production_plan_lines;
        const plan = Array.isArray(line?.production_plans) ? line.production_plans[0] : line?.production_plans;
        return `${plan?.plan_number || '—'} / ${ar ? 'سطر' : 'Line'} ${line?.line_no || '—'}`;
      };
      rows.push({ id: `overlap-${index}`, kind: 'overlap', title: ar ? 'تعارض زمني على ماكينة' : 'Machine time overlap', detail: `${planNumber(conflict.first)} ↔ ${planNumber(conflict.second)} · ${conflict.overlapMinutes} ${ar ? 'دقيقة' : 'min'}`, machine });
    });
    visibleSlots.filter((slot: any) => slot.status === 'blocked').forEach((slot: any) => {
      const line = Array.isArray(slot.production_plan_lines) ? slot.production_plan_lines[0] : slot.production_plan_lines;
      const plan = Array.isArray(line?.production_plans) ? line.production_plans[0] : line?.production_plans;
      const machine = snapshot.machines.find((item: any) => String(item.id) === String(slot.machine_id));
      rows.push({ id: `blocked-${slot.id}`, kind: 'blocked', title: ar ? 'فتحة تشغيل محجوبة' : 'Blocked schedule slot', detail: `${plan?.plan_number || '—'} · ${displayDateTime(slot.scheduled_start, lang)} · ${numberValue(slot.scheduled_quantity).toLocaleString(localeFor(lang))} ${slot.capacity_unit || ''}`, machine, slot });
    });
    visibleSlots.forEach((slot: any) => {
      const machine = snapshot.machines.find((item: any) => String(item.id) === String(slot.machine_id));
      if (machine && machine.status !== 'active' && slot.status !== 'completed') {
        rows.push({ id: `machine-${slot.id}`, kind: 'machine', title: ar ? 'جدولة على ماكينة غير نشطة' : 'Slot assigned to a non-active machine', detail: `${machine.machine_code || '—'} · ${statusLabel(machine.status, ar)} · ${displayDateTime(slot.scheduled_start, lang)}`, machine, slot });
      }
    });
    return rows;
  }, [overlapAudit, snapshot.machines, visibleSlots, ar, lang]);

  const departmentOptions = useMemo(() => [...new Set(snapshot.machines.map((machine: any) => String(machine.department_code || 'UNASSIGNED')))].sort(), [snapshot.machines]);
  const filteredMachines = useMemo(() => snapshot.machines.filter((machine: any) => {
    if (selectedDepartment !== 'all' && String(machine.department_code || 'UNASSIGNED') !== selectedDepartment) return false;
    const machineText = `${machine.machine_code || ''} ${machine.name_ar || ''} ${machine.department_code || ''}`.toLowerCase();
    if (search && !machineText.includes(search.toLowerCase()) && !visibleSlots.some((slot: any) => slot.machine_id === machine.id && `${slot.production_plan_lines?.production_plans?.plan_number || ''} ${slot.production_plan_lines?.line_no || ''}`.toLowerCase().includes(search.toLowerCase()))) return false;
    return true;
  }), [snapshot.machines, selectedDepartment, search, visibleSlots]);

  const backlog = useMemo(() => {
    const scheduledIds = new Set(snapshot.scheduleSlots.map((slot: any) => slot.plan_line_id));
    return snapshot.planLines.filter((line: any) => {
      if (!['approved', 'scheduled', 'in_progress', 'partially_completed'].includes(String(line.status))) return false;
      if (scheduledIds.has(line.id)) return false;
      const model = Array.isArray(line.models) ? line.models[0] : line.models;
      const plan = Array.isArray(line.production_plans) ? line.production_plans[0] : line.production_plans;
      const text = `${plan?.plan_number || ''} ${plan?.plan_name || ''} ${line.line_no || ''} ${model?.name_ar || ''} ${model?.name_en || ''}`.toLowerCase();
      return !search || text.includes(search.toLowerCase());
    }).sort((a: any, b: any) => String(a.planned_start || '').localeCompare(String(b.planned_start || '')));
  }, [snapshot.planLines, snapshot.scheduleSlots, search]);

  const scheduledMachineIds = useMemo(() => new Set(visibleSlots.map((slot: any) => slot.machine_id)), [visibleSlots]);
  const departmentSummary = useMemo(() => {
    const groups = new Map<string, { department: string; machineCount: number; activeMachines: number; slots: number; bookedHours: number; bookedQuantity: number; downtimeWindows: number }>();
    snapshot.machines.forEach((machine: any) => {
      const department = String(machine.department_code || 'UNASSIGNED');
      if (!groups.has(department)) groups.set(department, { department, machineCount: 0, activeMachines: 0, slots: 0, bookedHours: 0, bookedQuantity: 0, downtimeWindows: 0 });
      const group = groups.get(department)!;
      group.machineCount += 1;
      if (machine.status === 'active') group.activeMachines += 1;
    });
    visibleSlots.forEach((slot: any) => {
      const machine = snapshot.machines.find((item: any) => String(item.id) === String(slot.machine_id));
      const department = String(machine?.department_code || 'UNASSIGNED');
      if (!groups.has(department)) groups.set(department, { department, machineCount: 0, activeMachines: 0, slots: 0, bookedHours: 0, bookedQuantity: 0, downtimeWindows: 0 });
      const group = groups.get(department)!;
      group.slots += 1;
      group.bookedQuantity += numberValue(slot.scheduled_quantity);
      const start = asDate(slot.scheduled_start)?.getTime();
      const end = asDate(slot.scheduled_end)?.getTime();
      if (start && end && end > start) group.bookedHours += (end - start) / 3600000;
    });
    snapshot.machineDowntime.forEach((window: any) => {
      const machine = snapshot.machines.find((item: any) => String(item.id) === String(window.machine_id));
      if (!machine) return;
      const department = String(machine.department_code || 'UNASSIGNED');
      const start = asDate(window.starts_at)?.getTime() ?? 0;
      const end = asDate(window.ends_at)?.getTime() ?? 0;
      if (start < rangeEnd && end > rangeStart) groups.get(department)!.downtimeWindows += 1;
    });
    return [...groups.values()].sort((a, b) => b.bookedHours - a.bookedHours || a.department.localeCompare(b.department));
  }, [snapshot.machines, snapshot.machineDowntime, visibleSlots, rangeStart, rangeEnd]);
  const totalDepartmentHours = departmentSummary.reduce((sum, row) => sum + row.bookedHours, 0);
  const selectedMachine = snapshot.machines.find((machine: any) => String(machine.id) === String(selectedMachineId)) || null;
  const selectedMachineSlots = selectedMachine ? visibleSlots.filter((slot: any) => String(slot.machine_id) === String(selectedMachine.id)) : [];
  const blockedCount = visibleSlots.filter((slot: any) => slot.status === 'blocked').length;
  const definedShiftCount = [...shiftSummary.values()].reduce((sum, count) => sum + count, 0);
  const activeCount = visibleSlots.filter((slot: any) => slot.status === 'in_progress').length;
  const machineHours = visibleSlots.reduce((total: number, slot: any) => {
    const start = asDate(slot.scheduled_start)?.getTime();
    const end = asDate(slot.scheduled_end)?.getTime();
    if (!start || !end || end <= start) return total;
    return total + (end - start) / 3600000;
  }, 0);
  const openOrders = orders.filter((order: any) => ['approved', 'in_production', 'partially_completed'].includes(order.status));
  const hasSourceWarnings = Boolean(refreshError) || snapshot.warnings.length > 0;
  const sourceStatusText = loading && !snapshot.fetchedAt
    ? (ar ? 'جارٍ تحميل بيانات التخطيط' : 'Loading planning sources')
    : hasSourceWarnings
      ? (ar ? 'بيانات جزئية — راجع التنبيهات' : 'Partial data — review warnings')
      : (ar ? 'مصادر التخطيط مقروءة من Supabase' : 'Planning sources read from Supabase');

  const navigateTo = (path: string) => navigate(path);

  return <div className="erp-planner space-y-5" dir={ar ? 'rtl' : 'ltr'}>
    <section className="erp-planner-hero">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="erp-planner-hero-icon"><Factory className="h-6 w-6" /></div>
          <div>
            <div className="mb-1 flex flex-wrap items-center gap-2"><span className="erp-eyebrow-light">SLEEPEE · MANUFACTURING OPERATIONS</span><span className={`erp-live-pill ${hasSourceWarnings ? 'is-warning' : ''}`}><span />{sourceStatusText}</span></div>
            <h1 className="text-2xl font-black tracking-tight text-white md:text-3xl">{ar ? 'مركز تخطيط وجدولة الإنتاج' : 'Production Planning & Scheduling'}</h1>
            <p className="mt-2 max-w-3xl text-xs leading-6 text-slate-300 md:text-sm">{ar ? 'عرض موحد لأحمال الماكينات، فتحات الجدولة، وخطوط الخطة غير المجدولة. كل الأرقام المعروضة مأخوذة من سجلات قاعدة البيانات.' : 'A unified view of machine load, persisted schedule slots and production-plan lines that have not yet been scheduled. All displayed figures come from database records.'}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => void refresh()} disabled={loading} className="erp-hero-button"><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />{ar ? 'تحديث البيانات' : 'Refresh data'}</button>
          <button type="button" onClick={() => navigateTo('/production/wizard')} className="erp-primary-button"><Package className="h-4 w-4" />{ar ? 'إنشاء أمر إنتاج' : 'New production order'}</button>
        </div>
      </div>
      <div className="mt-5 grid grid-cols-2 gap-2 border-t border-white/10 pt-4 text-xs sm:grid-cols-4">
        <div><p className="text-slate-400">{ar ? 'أوامر معتمدة / جارية' : 'Approved / active orders'}</p><p className="mt-1 text-xl font-black text-white tabular-nums">{openOrders.length}</p></div>
        <div><p className="text-slate-400">{ar ? 'فتحات الجدولة هذا الأسبوع' : 'Schedule slots this week'}</p><p className="mt-1 text-xl font-black text-white tabular-nums">{visibleSlots.length}</p></div>
        <div><p className="text-slate-400">{ar ? 'ماكينات عليها تحميل' : 'Machines with allocated slots'}</p><p className="mt-1 text-xl font-black text-white tabular-nums">{scheduledMachineIds.size}</p></div>
        <div><p className="text-slate-400">{ar ? 'ساعات تشغيل محجوزة' : 'Booked machine hours'}</p><p className="mt-1 text-xl font-black text-white tabular-nums">{machineHours.toLocaleString(localeFor(lang), { maximumFractionDigits: 1 })}</p></div>
      </div>
    </section>

    {(refreshError || snapshot.warnings.length > 0) && <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
      <div className="flex items-start gap-2"><ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" /><div className="min-w-0"><p className="text-xs font-black text-amber-900">{ar ? 'بعض مصادر التخطيط غير متاحة' : 'Some planning data sources are unavailable'}</p>
        <p className="mt-1 text-[11px] leading-5 text-amber-800">{refreshError || (ar ? 'تم تحميل المصادر المتاحة فقط. لا تعتبر البيانات غير المحملة صفرًا تشغيليًا.' : 'Only available sources were loaded. Missing sources must not be interpreted as zero operational activity.')}</p>
        {snapshot.warnings.map((warning) => <p key={warning.resource} className="mt-1 break-words text-[10px] text-amber-800"><b>{warning.resource}:</b> {warning.message}</p>)}
      </div></div>
    </section>}

    <section className="grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-5">
      <MetricCard label={ar ? 'فتحات مجدولة' : 'Scheduled slots'} value={visibleSlots.length} detail={ar ? 'داخل النطاق الزمني المحدد' : 'Within selected date range'} icon={CalendarDays} tone="blue" />
      <MetricCard label={ar ? 'قيد التشغيل' : 'In progress'} value={activeCount} detail={ar ? 'فتحات حالتها قيد التشغيل' : 'Slots currently in progress'} icon={Activity} />
      <MetricCard label={ar ? 'تحتاج تدخل' : 'Blocked slots'} value={blockedCount} detail={ar ? 'فتحات محجوبة محفوظة' : 'Persisted blocked slots'} icon={AlertCircle} tone={blockedCount ? 'rose' : 'amber'} />
      <MetricCard label={ar ? 'تعارضات زمنية' : 'Time overlaps'} value={overlapAudit.conflicts.length} detail={ar ? 'بين فتحات غير مكتملة للماكينة نفسها' : 'Between active slots on the same machine'} icon={AlertTriangle} tone={overlapAudit.conflicts.length ? 'rose' : 'emerald'} />
      <MetricCard label={ar ? 'تعريفات الورديات' : 'Shift definitions'} value={definedShiftCount} detail={ar ? 'أنماط ورديات سارية خلال الأسبوع' : 'Shift patterns effective this week'} icon={Clock3} tone="blue" />
    </section>

    <section className="grid gap-3 2xl:grid-cols-[1.25fr_.75fr]">
      <div className="erp-planner-panel erp-department-load-panel">
        <div className="flex items-center justify-between border-b border-slate-100 p-4">
          <div><p className="erp-eyebrow">{ar ? 'توزيع عبء التشغيل' : 'WORKLOAD DISTRIBUTION'}</p><h2 className="mt-1 text-sm font-black text-slate-900">{ar ? 'التحميل المحفوظ حسب القسم' : 'Persisted load by department'}</h2></div>
          <span className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[10px] font-bold text-slate-600">{departmentSummary.length} {ar ? 'أقسام' : 'departments'}</span>
        </div>
        {departmentSummary.length === 0 ? <div className="p-4"><EmptyPanel title={ar ? 'لا توجد موارد مصنع معرّفة' : 'No factory resources defined'} detail={ar ? 'ستظهر الأقسام عند وجود ماكينات فعلية مرتبطة بها في قاعدة البيانات.' : 'Departments appear when actual machine records are assigned to them in the database.'} action={ar ? 'فتح إدارة الماكينات' : 'Open machine master'} onAction={() => navigateTo('/manufacturing-engineering')} /></div> : <div className="grid gap-2 p-3 sm:grid-cols-2 xl:grid-cols-3">{departmentSummary.map((row) => {
          const share = totalDepartmentHours > 0 ? row.bookedHours / totalDepartmentHours * 100 : 0;
          return <article key={row.department} className="erp-department-card">
            <div className="flex items-start justify-between gap-2"><b className="truncate text-xs text-slate-800">{row.department}</b><span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[9px] font-bold text-slate-600">{row.activeMachines}/{row.machineCount} {ar ? 'نشطة' : 'active'}</span></div>
            <div className="mt-3 flex items-end justify-between"><div><b className="text-xl font-black tabular-nums text-slate-900">{row.bookedHours.toLocaleString(localeFor(lang), { maximumFractionDigits: 1 })}</b><span className="ms-1 text-[9px] text-slate-500">h</span></div><span className="text-[9px] font-bold text-slate-500">{row.slots} {ar ? 'فتحة' : 'slots'}</span></div>
            <div className="erp-department-bar mt-2"><span style={{ width: `${share}%` }} /></div>
            <div className="mt-2 flex items-center justify-between text-[9px] text-slate-500"><span>{share.toLocaleString(localeFor(lang), { maximumFractionDigits: 0 })}% {ar ? 'من الساعات المحجوزة' : 'of booked hours'}</span><span>{row.downtimeWindows} {ar ? 'توقف' : 'downtime'}</span></div>
          </article>;
        })}</div>}
        <p className="border-t border-slate-100 px-4 py-2.5 text-[9px] leading-5 text-slate-400">{ar ? 'النسبة تعكس توزيع ساعات الجدولة المحفوظة بين الأقسام فقط، وليست نسبة استغلال الطاقة الإنتاجية.' : 'Percentages show the distribution of persisted scheduled hours across departments, not rated-capacity utilization.'}</p>
      </div>
      <div className="erp-planner-panel erp-resource-summary">
        <div className="border-b border-slate-100 p-4"><p className="erp-eyebrow">{ar ? 'جاهزية الموارد' : 'RESOURCE READINESS'}</p><h2 className="mt-1 text-sm font-black text-slate-900">{ar ? 'ملخص الماكينات والورديات' : 'Machines & shift summary'}</h2></div>
        <div className="grid grid-cols-2 gap-2 p-4">
          <div className="erp-resource-stat"><span>{ar ? 'إجمالي الماكينات' : 'Machine count'}</span><b>{snapshot.machines.length}</b></div>
          <div className="erp-resource-stat"><span>{ar ? 'ماكينات نشطة' : 'Active machines'}</span><b>{snapshot.machines.filter((machine: any) => machine.status === 'active').length}</b></div>
          <div className="erp-resource-stat"><span>{ar ? 'أنماط ورديات' : 'Shift patterns'}</span><b>{definedShiftCount}</b></div>
          <div className="erp-resource-stat"><span>{ar ? 'نوافذ توقف' : 'Downtime windows'}</span><b>{[...downtimeSummary.values()].reduce((sum, count) => sum + count, 0)}</b></div>
        </div>
        <div className="mx-4 mb-4 rounded-xl border border-indigo-100 bg-indigo-50/70 p-3"><div className="flex items-center gap-2 text-indigo-800"><ShieldAlert className="h-4 w-4"/><b className="text-[10px]">{ar ? 'بوابات الجاهزية قبل الإطلاق' : 'Release readiness gates'}</b></div><p className="mt-1 text-[10px] leading-5 text-indigo-800">{ar ? 'لا يُطلق أمر إنتاج دون نسخة هندسية معتمدة، BOM قابل للتتبع، مواد متاحة، ومسار تصنيع متوافق مع قدرات الماكينة.' : 'Do not release an order without an approved engineering version, traceable BOM, available materials and routing compatible with machine capabilities.'}</p></div>
      </div>
    </section>

    <section className="erp-planner-panel">
      <div className="flex flex-col gap-3 border-b border-slate-100 p-4 lg:flex-row lg:items-center lg:justify-between">
        <div><div className="flex items-center gap-2"><Layers3 className="h-5 w-5 text-emerald-600" /><h2 className="text-sm font-black text-slate-900">{ar ? 'لوحة الجدولة حسب الماكينة' : 'Machine resource schedule'}</h2></div><p className="mt-1 text-[11px] text-slate-500">{ar ? 'كل شريط يمثل فتحة جدولة محفوظة في production_schedule_slots، وليس تقديرًا بصريًا.' : 'Each bar represents a persisted production_schedule_slots record, not a visual estimate.'}</p></div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-xl border border-slate-200 bg-slate-50 p-1">
            <button type="button" title={ar ? 'الأسبوع السابق' : 'Previous week'} onClick={() => setWeek(addDays(week, -7))} className="rounded-lg p-2 text-slate-600 hover:bg-white"><ChevronRight className="h-4 w-4" /></button>
            <button type="button" onClick={() => setWeek(startOfWeek(new Date()))} className="rounded-lg px-3 py-2 text-[11px] font-bold text-slate-700 hover:bg-white">{ar ? 'هذا الأسبوع' : 'This week'}</button>
            <button type="button" title={ar ? 'الأسبوع التالي' : 'Next week'} onClick={() => setWeek(addDays(week, 7))} className="rounded-lg p-2 text-slate-600 hover:bg-white"><ChevronLeft className="h-4 w-4" /></button>
          </div>
          <div className="flex min-w-44 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2"><Search className="h-3.5 w-3.5 text-slate-400" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={ar ? 'بحث ماكينة أو خطة...' : 'Search machine or plan...'} className="w-full border-0 bg-transparent text-[11px] text-slate-800 outline-none placeholder:text-slate-400" /></div>
          <select value={selectedDepartment} onChange={(event) => setSelectedDepartment(event.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px] font-semibold text-slate-700 outline-none"><option value="all">{ar ? 'كل الأقسام' : 'All departments'}</option>{departmentOptions.map((department) => <option key={department} value={department}>{department}</option>)}</select>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="text-xs font-black text-slate-700">{displayDay(week, lang)} — {displayDay(addDays(week, 6), lang)}</div>
        <div className="flex flex-wrap items-center gap-3 text-[10px] text-slate-500">{[['scheduled', ar ? 'مجدول' : 'Scheduled'], ['released', ar ? 'محرر' : 'Released'], ['in_progress', ar ? 'قيد التشغيل' : 'In progress'], ['blocked', ar ? 'محجوب' : 'Blocked'], ['completed', ar ? 'مكتمل' : 'Completed']].map(([key, label]) => <span key={key} className="flex items-center gap-1.5"><i className={`h-2 w-2 rounded-full ${statusClass(String(key))}`} />{label}</span>)}</div>
      </div>

      {loading && snapshot.machines.length === 0 ? <div className="flex min-h-64 items-center justify-center gap-2 text-xs text-slate-500"><RefreshCw className="h-4 w-4 animate-spin" />{ar ? 'تحميل موارد وجدولة المصنع...' : 'Loading factory resources and schedule...'}</div> : filteredMachines.length === 0 ? <div className="px-4 pb-4"><EmptyPanel title={ar ? 'لا توجد ماكينات متاحة للعرض' : 'No machines available'} detail={ar ? 'لم يتم إرجاع سجلات من جدول factory_machines، أو لا توجد نتائج تطابق البحث والقسم. لا يتم إنشاء ماكينات افتراضية.' : 'No records were returned from factory_machines, or no machines match the search and department filter. No virtual machines are created.'} action={ar ? 'فتح إدارة الماكينات' : 'Open machine management'} onAction={() => navigateTo('/manufacturing-engineering')} /></div> : <div className="overflow-x-auto px-4 pb-4">
        <div className="erp-gantt min-w-[900px]">
          <div className="erp-gantt-header">
            <div className="erp-gantt-resource-head" dir={ar ? 'rtl' : 'ltr'}>{ar ? 'مورد الإنتاج' : 'Production resource'}</div>
            <div className="erp-gantt-days" dir="ltr">{weekDays.map((day) => <div key={dateKey(day)} className={`erp-gantt-day ${dateKey(day) === dateKey(new Date()) ? 'is-today' : ''}`}><span>{new Intl.DateTimeFormat(localeFor(lang), { weekday: 'short' }).format(day)}</span><b>{new Intl.DateTimeFormat(localeFor(lang), { day: '2-digit', month: 'short' }).format(day)}</b></div>)}</div>
          </div>
          {filteredMachines.map((machine: any) => {
            const machineSlots = visibleSlots.filter((slot: any) => slot.machine_id === machine.id).sort((a: any, b: any) => String(a.scheduled_start).localeCompare(String(b.scheduled_start)));
            return <div key={machine.id} className="erp-gantt-row">
              <button type="button" onClick={() => setSelectedMachineId(String(selectedMachineId) === String(machine.id) ? null : String(machine.id))} className={`erp-gantt-resource ${String(selectedMachineId) === String(machine.id) ? 'is-selected' : ''}`} dir={ar ? 'rtl' : 'ltr'}><div className="flex min-w-0 items-center gap-2"><span className={`erp-machine-status ${machine.status === 'active' ? 'is-active' : ''}`} /><div className="min-w-0 text-start"><b className="block truncate text-xs text-slate-800">{machine.name_ar || machine.machine_code || '—'}</b><span className="mt-0.5 block truncate text-[10px] text-slate-500">{machine.machine_code || '—'} · {machine.department_code || (ar ? 'قسم غير محدد' : 'Unassigned department')}</span></div></div><div className="flex shrink-0 flex-col items-end gap-1"><span className="text-[9px] text-slate-400">{machineSlots.length} {ar ? 'فتحة' : 'slots'}</span><span className="text-[9px] text-slate-500">{(shiftSummary.get(String(machine.id)) || 0)} {ar ? 'وردية' : 'shifts'}</span>{(downtimeSummary.get(String(machine.id)) || 0) > 0 && <span className="rounded-full bg-amber-50 px-1.5 py-0.5 text-[8px] font-bold text-amber-700">{downtimeSummary.get(String(machine.id))} {ar ? 'توقف' : 'downtime'}</span>}</div><ChevronLeft className="h-3.5 w-3.5 shrink-0 text-slate-300" /></button>
              <div className="erp-gantt-track" dir="ltr">
                {weekDays.map((day) => <div key={dateKey(day)} className={`erp-gantt-cell ${dateKey(day) === dateKey(new Date()) ? 'is-today' : ''}`} />)}
                {machineSlots.map((slot: any) => {
                  const slotStart = asDate(slot.scheduled_start)?.getTime() ?? rangeStart;
                  const slotEnd = asDate(slot.scheduled_end)?.getTime() ?? slotStart;
                  const clippedStart = Math.max(rangeStart, slotStart);
                  const clippedEnd = Math.min(rangeEnd, slotEnd);
                  const left = Math.max(0, (clippedStart - rangeStart) / rangeDuration * 100);
                  const width = Math.max(1.2, (clippedEnd - clippedStart) / rangeDuration * 100);
                  const plan = Array.isArray(slot.production_plan_lines?.production_plans) ? slot.production_plan_lines.production_plans[0] : slot.production_plan_lines?.production_plans;
                  const planLine = Array.isArray(slot.production_plan_lines) ? slot.production_plan_lines[0] : slot.production_plan_lines;
                  const title = `${plan?.plan_number || '—'} · ${ar ? 'السطر' : 'Line'} ${planLine?.line_no || '—'} · ${numberValue(slot.scheduled_quantity).toLocaleString(localeFor(lang))} ${slot.capacity_unit || ''} · ${statusLabel(slot.status, ar)} · ${displayDateTime(slot.scheduled_start, lang)} → ${displayDateTime(slot.scheduled_end, lang)}`;
                  return <div key={slot.id} title={title} className={`erp-gantt-slot ${slot.status === 'blocked' ? 'is-blocked' : slot.status === 'in_progress' ? 'is-progress' : slot.status === 'released' ? 'is-released' : slot.status === 'completed' ? 'is-completed' : ''} ${overlapAudit.conflictSlotIds.has(String(slot.id)) ? 'has-conflict' : ''}`} style={{ left: `${left}%`, width: `${width}%` }}>
                    <span className="block truncate text-[9px] font-black">{plan?.plan_number || (ar ? 'خطة' : 'Plan')} · {numberValue(slot.scheduled_quantity).toLocaleString(localeFor(lang))}</span><span className="block truncate text-[8px] opacity-80">{displayTime(slot.scheduled_start, lang)}–{displayTime(slot.scheduled_end, lang)}</span>
                  </div>;
                })}
                {machineSlots.length === 0 && <span className="erp-gantt-no-load">{ar ? 'لا توجد فتحات محفوظة في هذا الأسبوع' : 'No persisted slots this week'}</span>}
              </div>
            </div>;
          })}
        </div>
        <p className="mt-3 text-[10px] leading-5 text-slate-400">{ar ? 'المخطط يعرض الحجوزات الزمنية المحفوظة فقط. لا يعيد حساب الورديات أو التوقفات أو الطاقة الاسمية ولا يسمح بسحب الفتحات أو تغييرها من الواجهة قبل توفير معاملة جدولة ذرية ومراجعة سياسات RLS.' : 'This chart shows persisted time reservations only. It does not recalculate shifts, downtime or rated capacity, and does not allow drag/reschedule until an atomic scheduling transaction and RLS policies are in place.'}</p>
        {selectedMachine && <div className="erp-machine-detail mt-4"><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="erp-eyebrow">{ar ? 'تفاصيل مورد الإنتاج' : 'RESOURCE DETAIL'}</p><h3 className="mt-1 text-sm font-black text-slate-900">{selectedMachine.name_ar || selectedMachine.machine_code}</h3><p className="mt-1 text-[10px] text-slate-500">{selectedMachine.machine_code} · {selectedMachine.department_code || '—'}</p></div><button type="button" onClick={() => setSelectedMachineId(null)} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[10px] font-bold text-slate-600">{ar ? 'إغلاق التفاصيل' : 'Close detail'}</button></div><div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4"><div><span>{ar ? 'حجوزات الفترة' : 'Period slots'}</span><b>{selectedMachineSlots.length}</b></div><div><span>{ar ? 'ساعات محجوزة' : 'Booked hours'}</span><b>{selectedMachineSlots.reduce((sum: number, slot: any) => { const start = asDate(slot.scheduled_start)?.getTime(); const end = asDate(slot.scheduled_end)?.getTime(); return start && end && end > start ? sum + (end-start)/3600000 : sum; }, 0).toLocaleString(localeFor(lang), { maximumFractionDigits: 1 })}</b></div><div><span>{ar ? 'حالة الماكينة' : 'Machine status'}</span><b>{statusLabel(selectedMachine.status, ar)}</b></div><div><span>{ar ? 'توقفات الفترة' : 'Period downtime'}</span><b>{downtimeSummary.get(String(selectedMachine.id)) || 0}</b></div></div></div>}
      </div>}
    </section>

    <section className="erp-planner-panel">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
        <div><div className="flex items-center gap-2"><ListChecks className="h-5 w-5 text-emerald-600" /><h2 className="text-sm font-black text-slate-900">{ar ? 'قائمة الأعمال التي تحتاج تخطيطًا' : 'Planning work queue'}</h2></div><p className="mt-1 text-[11px] text-slate-500">{ar ? 'أسطر خطط الإنتاج التي لا ترتبط بها أي فتحة جدولة محفوظة.' : 'Production-plan lines that have no persisted schedule slot linked to them.'}</p></div>
        <div className="flex rounded-xl border border-slate-200 bg-slate-50 p-1"><button type="button" onClick={() => setView('schedule')} className={`rounded-lg px-3 py-2 text-[10px] font-bold ${view === 'schedule' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>{ar ? 'الجدول' : 'Schedule'}</button><button type="button" onClick={() => setView('backlog')} className={`rounded-lg px-3 py-2 text-[10px] font-bold ${view === 'backlog' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>{ar ? 'قائمة التخطيط' : 'Backlog'}</button><button type="button" onClick={() => setView('exceptions')} className={`rounded-lg px-3 py-2 text-[10px] font-bold ${view === 'exceptions' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>{ar ? 'الاستثناءات' : 'Exceptions'} <span className="ms-1 rounded-full bg-rose-100 px-1.5 py-0.5 text-[9px] text-rose-700">{exceptionItems.length}</span></button></div>
      </div>
      {view === 'schedule' ? <div className="grid gap-4 p-4 lg:grid-cols-[1.2fr_0.8fr]">
        <div className="space-y-3">
          <div className="flex items-center justify-between"><h3 className="text-xs font-black text-slate-800">{ar ? 'الفتحات خلال الفترة' : 'Slots in selected period'}</h3><span className="text-[10px] text-slate-400">{visibleSlots.length} {ar ? 'فتحة' : 'slots'}</span></div>
          {visibleSlots.length === 0 ? <EmptyPanel title={ar ? 'لا توجد جدولة محفوظة لهذه الفترة' : 'No schedule slots in this period'} detail={ar ? 'قد تكون جداول الخطط أو الماكينات لم تُنشر على قاعدة Supabase، أو لا توجد حجوزات للفترة المحددة.' : 'Planning or machine tables may not be deployed in Supabase yet, or no reservations exist in this date range.'} action={ar ? 'فتح خطط وسلسلة الإمداد' : 'Open plans & supply chain'} onAction={() => navigateTo('/supply-chain')} /> : visibleSlots.slice(0, 12).map((slot: any) => {
            const planLine = Array.isArray(slot.production_plan_lines) ? slot.production_plan_lines[0] : slot.production_plan_lines;
            const plan = Array.isArray(planLine?.production_plans) ? planLine.production_plans[0] : planLine?.production_plans;
            const machine = Array.isArray(slot.factory_machines) ? slot.factory_machines[0] : slot.factory_machines;
            return <article key={slot.id} className="erp-slot-row"><div className={`h-9 w-1 rounded-full ${statusClass(slot.status)}`} /><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><b className="text-xs text-slate-800">{plan?.plan_number || (ar ? 'خطة غير معرفة' : 'Unidentified plan')} · {ar ? 'سطر' : 'Line'} {planLine?.line_no || '—'}</b><span className={`rounded-full border px-2 py-0.5 text-[9px] font-bold ${statusTextClass(slot.status)}`}>{statusLabel(slot.status, ar)}</span></div><p className="mt-1 text-[10px] text-slate-500">{machine?.name_ar || machine?.machine_code || '—'} · {machine?.department_code || '—'} · {numberValue(slot.scheduled_quantity).toLocaleString(localeFor(lang))} {slot.capacity_unit || ''}</p><p className="mt-1 text-[10px] text-slate-400">{displayDateTime(slot.scheduled_start, lang)} — {displayDateTime(slot.scheduled_end, lang)}</p></div><Clock3 className="h-4 w-4 shrink-0 text-slate-300" /></article>;
          })}
        </div>
        <div className="space-y-3">
          <h3 className="text-xs font-black text-slate-800">{ar ? 'حالة موارد المصنع' : 'Factory resource status'}</h3>
          {snapshot.machines.length === 0 ? <EmptyPanel title={ar ? 'لا توجد بيانات ماكينات' : 'No machine master data'} detail={ar ? 'لا توجد سجلات مؤكدة في factory_machines.' : 'No confirmed records were returned from factory_machines.'} action={ar ? 'إدارة هندسة المصنع' : 'Factory engineering'} onAction={() => navigateTo('/manufacturing-engineering')} /> : <div className="space-y-2">{snapshot.machines.slice(0, 10).map((machine: any) => {
            const count = visibleSlots.filter((slot: any) => slot.machine_id === machine.id).length;
            return <div key={machine.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2"><div className="min-w-0"><b className="block truncate text-[11px] text-slate-800">{machine.name_ar || machine.machine_code}</b><span className="text-[9px] text-slate-500">{machine.department_code || '—'} · {statusLabel(machine.status, ar)}</span></div><div className="text-end"><b className="block text-sm tabular-nums text-slate-800">{count}</b><span className="text-[9px] text-slate-400">{ar ? 'فتحات' : 'slots'}</span></div></div>;
          })}</div>}
          <div className="rounded-xl border border-indigo-100 bg-indigo-50/60 p-3"><div className="flex items-center gap-2 text-indigo-800"><Gauge className="h-4 w-4" /><b className="text-[11px]">{ar ? 'بوابات إطلاق الإنتاج' : 'Production release gates'}</b></div><p className="mt-1 text-[10px] leading-5 text-indigo-800">{ar ? 'اعتماد النسخة الهندسية، ربط BOM، جاهزية الخامات، صلاحية الماكينة وتوفر نافذة تشغيل يجب أن تكون مثبتة قبل إطلاق الأمر. هذه الشاشة لا تتجاوز أي بوابة.' : 'Approved engineering version, mapped BOM, material readiness, machine capability and a valid operating window must be proven before order release. This board does not bypass any gate.'}</p><button type="button" onClick={() => navigateTo('/engineering-review')} className="mt-2 inline-flex items-center gap-1 text-[10px] font-black text-indigo-800 hover:underline">{ar ? 'مراجعة البيانات الهندسية' : 'Review engineering data'} <ArrowUpRight className="h-3 w-3" /></button></div>
        </div>
      </div> : view === 'backlog' ? <div className="p-4">{backlog.length === 0 ? <EmptyPanel title={ar ? 'قائمة التخطيط فارغة' : 'Planning queue is empty'} detail={ar ? 'لا توجد أسطر خطة غير مرتبطة بجدولة محفوظة، أو لم يتم تحميل مصدر أسطر الخطط.' : 'No unscheduled plan lines were found, or the plan-line source is not available.'} /> : <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-start text-xs"><thead className="border-b border-slate-200 bg-slate-50 text-[10px] text-slate-500"><tr><th className="p-3 text-start">{ar ? 'الخطة / السطر' : 'Plan / line'}</th><th className="p-3 text-start">{ar ? 'الموديل' : 'Model'}</th><th className="p-3 text-center">{ar ? 'الكمية' : 'Quantity'}</th><th className="p-3 text-center">{ar ? 'بداية مخططة' : 'Planned start'}</th><th className="p-3 text-center">{ar ? 'نهاية مخططة' : 'Planned finish'}</th><th className="p-3 text-center">{ar ? 'النسخة الهندسية' : 'Engineering version'}</th><th className="p-3 text-center">{ar ? 'الحالة' : 'Status'}</th></tr></thead><tbody>{backlog.map((line: any) => { const model = Array.isArray(line.models) ? line.models[0] : line.models; const plan = Array.isArray(line.production_plans) ? line.production_plans[0] : line.production_plans; const version = Array.isArray(line.production_versions) ? line.production_versions[0] : line.production_versions; const approved = version?.status === 'approved'; return <tr key={line.id} className="border-b border-slate-100 transition hover:bg-emerald-50/40"><td className="p-3"><b className="text-slate-800">{plan?.plan_number || '—'}</b><span className="ms-2 text-slate-400">#{line.line_no || '—'}</span></td><td className="p-3"><span className="font-semibold text-slate-700">{ar ? model?.name_ar || model?.name_en : model?.name_en || model?.name_ar || '—'}</span></td><td className="p-3 text-center font-mono font-bold">{numberValue(line.planned_quantity).toLocaleString(localeFor(lang))}</td><td className="p-3 text-center text-slate-500">{dateOnly(line.planned_start) || '—'}</td><td className="p-3 text-center text-slate-500">{dateOnly(line.planned_finish) || '—'}</td><td className="p-3 text-center"><span className={`rounded-full border px-2 py-1 text-[9px] font-bold ${approved ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-rose-200 bg-rose-50 text-rose-700'}`}>{version?.version_code || (ar ? 'غير محددة' : 'Not assigned')} · {version ? statusLabel(version.status, ar) : (ar ? 'لا توجد نسخة' : 'No version')}</span></td><td className="p-3 text-center"><span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-1 text-[9px] font-bold text-amber-800">{statusLabel(line.status, ar)}</span></td></tr>; })}</tbody></table></div>}</div> : <div className="space-y-3 p-4">{exceptionItems.length === 0 ? <EmptyPanel title={ar ? 'لا توجد استثناءات مسجلة في هذا الأسبوع' : 'No schedule exceptions found this week'} detail={ar ? 'لا توجد تداخلات زمنية بين الفتحات النشطة أو فتحات محجوبة أو حجوزات على ماكينات غير نشطة في البيانات المحملة.' : 'No time overlaps, blocked slots or active reservations on non-active machines were found in the loaded data.'} /> : exceptionItems.map((item) => <article key={item.id} className={`flex items-start gap-3 rounded-xl border p-3 ${item.kind === 'overlap' ? 'border-rose-200 bg-rose-50/60' : item.kind === 'blocked' ? 'border-amber-200 bg-amber-50/60' : 'border-orange-200 bg-orange-50/60'}`}><div className="rounded-lg bg-white p-2 text-rose-600 shadow-sm">{item.kind === 'overlap' ? <AlertTriangle className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}</div><div className="min-w-0 flex-1"><b className="block text-xs text-slate-900">{item.title}</b><p className="mt-1 text-[11px] text-slate-600">{item.detail}</p><p className="mt-1 text-[10px] text-slate-500">{item.machine?.name_ar || item.machine?.machine_code || (ar ? 'ماكينة غير محددة' : 'Unknown machine')} · {item.machine?.department_code || '—'}</p></div><span className="shrink-0 rounded-full bg-white px-2 py-1 text-[9px] font-bold text-rose-700">{item.kind === 'overlap' ? (ar ? 'تعارض' : 'Overlap') : item.kind === 'blocked' ? (ar ? 'محجوب' : 'Blocked') : (ar ? 'مورد غير متاح' : 'Resource unavailable')}</span></article>)}</div>}
    </section>

    <section className="grid gap-3 md:grid-cols-3">
      <button type="button" onClick={() => navigateTo('/manufacturing-engineering')} className="erp-quick-link"><Wrench className="h-5 w-5 text-emerald-600" /><span><b>{ar ? 'هندسة المنتج وBOM وRouting' : 'Product engineering'}</b><small>{ar ? 'الإصدارات الهندسية ومسارات التصنيع' : 'BOM, routing and production versions'}</small></span><ArrowUpRight className="ms-auto h-4 w-4 text-slate-300" /></button>
      <button type="button" onClick={() => navigateTo('/supply-chain')} className="erp-quick-link"><Settings2 className="h-5 w-5 text-blue-600" /><span><b>{ar ? 'الخامات والمخازن والمشتريات' : 'Materials & supply chain'}</b><small>{ar ? 'MRP والتوافر والحجز والصرف' : 'MRP, availability, reservations and issue'}</small></span><ArrowUpRight className="ms-auto h-4 w-4 text-slate-300" /></button>
      <button type="button" onClick={() => navigateTo('/production/orders')} className="erp-quick-link"><ListChecks className="h-5 w-5 text-indigo-600" /><span><b>{ar ? 'أوامر الإنتاج والدفعات' : 'Orders & batches'}</b><small>{ar ? 'اعتماد الأوامر وتوزيع دفعات التشغيل' : 'Order approval and batch allocation'}</small></span><ArrowUpRight className="ms-auto h-4 w-4 text-slate-300" /></button>
    </section>

    <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400"><span>{ar ? 'آخر تحديث:' : 'Last refreshed:'} {snapshot.fetchedAt ? displayDateTime(snapshot.fetchedAt, lang) : '—'}</span><span>{ar ? 'واجهة قراءة تشغيلية · التعديلات لا تحفظ دون RPC معتمد' : 'Operational read model · changes are not written without an approved RPC'}</span></div>
  </div>;
}
