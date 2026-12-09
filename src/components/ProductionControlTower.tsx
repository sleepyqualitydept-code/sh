import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity, AlertTriangle, Boxes, CalendarClock, CheckCircle2, Clock3,
  Factory, RefreshCw, Scale, TrendingUp, Wrench,
} from 'lucide-react';
import { productionExecutionApi } from '../api/productionExecutionApi.ts';
import { supplyChainApi } from '../api/supplyChainApi.ts';

type TowerLanguage = 'ar' | 'en';

const n = (value: unknown) => Number.isFinite(Number(value)) ? Number(value) : 0;
const localDate = (value: string | Date) => {
  const date = new Date(value);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};
const todayLocal = () => localDate(new Date());
const formatNumber = (value: number, ar: boolean) => new Intl.NumberFormat(ar ? 'ar-EG' : 'en-GB', { maximumFractionDigits: 2 }).format(value);
const formatTime = (value: string, ar: boolean) => new Intl.DateTimeFormat(ar ? 'ar-EG' : 'en-GB', { hour: '2-digit', minute: '2-digit' }).format(new Date(value));

const eventLabel = (type: string, ar: boolean) => ({
  processed: ar ? 'تشغيل / معالجة' : 'Processed',
  good_output: ar ? 'إنتاج جيد' : 'Good output',
  defect: ar ? 'عيب مسجل' : 'Defect reported',
  rework: ar ? 'إعادة تشغيل' : 'Rework',
  scrap: ar ? 'هالك' : 'Scrap',
}[type] || type || (ar ? 'حدث تشغيل' : 'Production event'));

function TowerMetric({ label, value, note, icon: Icon, tone }: {
  label: string; value: number | string; note: string; icon: React.ElementType; tone: 'teal' | 'blue' | 'amber' | 'red';
}) {
  return <article className={`erp-tower-metric is-${tone}`}>
    <div className="erp-tower-metric-top"><span>{label}</span><Icon className="h-4 w-4" /></div>
    <b>{value}</b>
    <small>{note}</small>
  </article>;
}

export default function ProductionControlTower({ orders, batches, lang }: { orders: any[]; batches: any[]; lang: TowerLanguage }) {
  const ar = lang === 'ar';
  const [events, setEvents] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [orderId, setOrderId] = useState('');
  const [materials, setMaterials] = useState<any[]>([]);
  const [materialLoading, setMaterialLoading] = useState(false);
  const [materialError, setMaterialError] = useState('');

  const refresh = async () => {
    setLoading(true);
    setError('');
    try {
      const lines = (batches || []).flatMap((batch: any) => batch.production_batch_lines || []);
      setEvents(await productionExecutionApi.getBatchLinesEvents(lines.map((line: any) => line.id)));
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : (ar ? 'تعذر تحميل سجلات تنفيذ الإنتاج.' : 'Unable to load production execution events.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void refresh(); }, [batches]);

  const daily = useMemo(() => {
    const date = todayLocal();
    const rows = events.filter((event) => localDate(event.created_at) === date);
    const sum = (type: string) => rows.filter((event) => event.event_type === type).reduce((acc, event) => acc + n(event.quantity), 0);
    const departments = new Map<string, number>();
    rows.forEach((event) => {
      const relation = event.manufacturing_routing_steps;
      const step = Array.isArray(relation) ? relation[0] : relation;
      const department = step?.department_code || 'UNASSIGNED';
      departments.set(department, (departments.get(department) || 0) + n(event.quantity));
    });
    return {
      rows,
      processed: sum('processed'),
      good: sum('good_output'),
      defects: sum('defect'),
      rework: sum('rework'),
      departments: [...departments.entries()].sort((a, b) => b[1] - a[1]),
    };
  }, [events]);

  const recentEvents = useMemo(() => [...daily.rows].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).slice(0, 8), [daily.rows]);
  const maxDepartmentQuantity = Math.max(1, ...daily.departments.map(([, quantity]) => quantity));

  const loadMaterials = async (id: string) => {
    setOrderId(id);
    setMaterialError('');
    setMaterials([]);
    if (!id) return;
    setMaterialLoading(true);
    try {
      setMaterials(await supplyChainApi.getProductionMaterialReconciliation(id));
    } catch (cause: unknown) {
      setMaterialError(cause instanceof Error ? cause.message : (ar ? 'تعذر تحميل مطابقة الخامات.' : 'Unable to load material reconciliation.'));
    } finally {
      setMaterialLoading(false);
    }
  };

  const unmapped = materials.filter((row) => row.mapping_status !== 'MAPPED');
  const over = materials.filter((row) => n(row.variance_quantity) > 0.00001);
  const todayLabel = new Intl.DateTimeFormat(ar ? 'ar-EG' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());

  return <section className="erp-control-tower" dir={ar ? 'rtl' : 'ltr'}>
    <header className="erp-tower-header">
      <div className="flex min-w-0 items-start gap-3">
        <div className="erp-tower-brand-icon"><Factory className="h-5 w-5" /></div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2"><span className="erp-tower-eyebrow">SLEEPEE · SHOP FLOOR</span><span className="erp-tower-date"><CalendarClock className="h-3 w-3" />{todayLabel}</span></div>
          <h3>{ar ? 'مركز مراقبة المصنع' : 'Factory Control Tower'}</h3>
          <p>{ar ? 'مؤشرات التنفيذ الفعلي، حركة الأقسام، آخر أحداث التشغيل ومطابقة الخامات.' : 'Actual execution indicators, department activity, latest shop-floor events and material reconciliation.'}</p>
        </div>
      </div>
      <button type="button" onClick={() => void refresh()} disabled={loading} className="erp-tower-refresh"><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />{ar ? 'تحديث السجل' : 'Refresh events'}</button>
    </header>

    {error && <div role="alert" className="erp-tower-alert"><AlertTriangle className="h-4 w-4 shrink-0" /><span>{error}</span></div>}

    <div className="erp-tower-metrics">
      <TowerMetric label={ar ? 'أحداث مسجلة اليوم' : 'Events recorded today'} value={daily.rows.length} note={ar ? 'سجل التنفيذ المحمل للدفعات الحالية' : 'Loaded execution records for current batches'} icon={Activity} tone="teal" />
      <TowerMetric label={ar ? 'كمية معالجة' : 'Processed quantity'} value={formatNumber(daily.processed, ar)} note={ar ? 'حركات المراحل المسجلة اليوم' : 'Recorded routing-stage processing events'} icon={TrendingUp} tone="blue" />
      <TowerMetric label={ar ? 'إنتاج جيد مسجل' : 'Good output posted'} value={formatNumber(daily.good, ar)} note={ar ? 'ترحيل قبول الجودة فقط' : 'Explicitly posted accepted output'} icon={CheckCircle2} tone="teal" />
      <TowerMetric label={ar ? 'عيوب / إعادة تشغيل' : 'Defects / rework'} value={`${formatNumber(daily.defects, ar)} / ${formatNumber(daily.rework, ar)}`} note={ar ? 'كميات مسجلة وليست تقديرات' : 'Recorded quantities, not estimates'} icon={AlertTriangle} tone={daily.defects > 0 ? 'red' : 'amber'} />
    </div>

    <div className="erp-tower-grid">
      <section className="erp-tower-panel">
        <div className="erp-tower-panel-heading"><div><span className="erp-tower-eyebrow">DEPARTMENT FLOW</span><h4>{ar ? 'حركة الأقسام اليوم' : 'Department activity today'}</h4></div><span className="erp-tower-count">{daily.departments.length} {ar ? 'أقسام' : 'departments'}</span></div>
        {daily.departments.length ? <div className="erp-tower-department-list">{daily.departments.map(([department, quantity]) => <article key={department} className="erp-tower-department-row">
          <div className="flex min-w-0 items-center justify-between gap-2"><b>{department}</b><strong>{formatNumber(quantity, ar)}</strong></div>
          <div className="erp-tower-bar"><span style={{ width: `${(quantity / maxDepartmentQuantity) * 100}%` }} /></div>
        </article>)}</div> : <div className="erp-tower-empty"><Factory className="h-5 w-5" /><p>{ar ? 'لا توجد أحداث تشغيل مسجلة اليوم.' : 'No production events recorded today.'}</p></div>}
        <div className="erp-tower-note"><Wrench className="h-3.5 w-3.5" /><span>{ar ? `إعادة التشغيل المسجلة: ${formatNumber(daily.rework, ar)}. لا تجمع كميات المراحل المختلفة باعتبارها إنتاجًا نهائيًا.` : `Rework recorded: ${formatNumber(daily.rework, ar)}. Do not aggregate quantities across routing stages as finished output.`}</span></div>
      </section>

      <section className="erp-tower-panel">
        <div className="erp-tower-panel-heading"><div><span className="erp-tower-eyebrow">LATEST EXECUTION EVENTS</span><h4>{ar ? 'آخر حركات التشغيل' : 'Latest shop-floor events'}</h4></div><span className="erp-tower-count">{recentEvents.length} / {daily.rows.length}</span></div>
        {recentEvents.length ? <div className="erp-tower-event-list">{recentEvents.map((event) => {
          const relation = event.manufacturing_routing_steps;
          const step = (Array.isArray(relation) ? relation[0] : relation) || {};
          const operation = ar ? step.operation_name_ar || step.operation_name_en : step.operation_name_en || step.operation_name_ar;
          return <article key={event.id} className="erp-tower-event-row">
            <span className={`erp-tower-event-dot is-${event.event_type || 'other'}`} />
            <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center justify-between gap-2"><b>{operation || eventLabel(event.event_type, ar)}</b><time>{formatTime(event.created_at, ar)}</time></div><p>{step.department_code || 'UNASSIGNED'} · {eventLabel(event.event_type, ar)}</p></div>
            <strong>{formatNumber(n(event.quantity), ar)}</strong>
          </article>;
        })}</div> : <div className="erp-tower-empty"><Clock3 className="h-5 w-5" /><p>{ar ? 'لا توجد أحداث جديدة لهذا اليوم ضمن الدفعات المحملة.' : 'No events for today in the loaded production batches.'}</p></div>}
      </section>
    </div>

    <section className="erp-tower-panel erp-tower-materials">
      <div className="erp-tower-panel-heading"><div><span className="erp-tower-eyebrow">MATERIAL CONTROL</span><h4><Scale className="inline h-4 w-4 text-emerald-700" /> {ar ? 'مطابقة استهلاك الخامات مع BOM' : 'BOM vs actual material reconciliation'}</h4><p>{ar ? 'مقارنة الكمية المخططة مع الصرف والهالك والمرتجع من السجل المحاسبي للمخزون.' : 'Compare BOM-planned quantities with issued, waste and returned quantities from the inventory ledger.'}</p></div></div>
      <div className="erp-tower-material-filter"><label htmlFor="tower-order-select">{ar ? 'أمر الإنتاج' : 'Production order'}</label><select id="tower-order-select" value={orderId} onChange={(event) => void loadMaterials(event.target.value)}><option value="">{ar ? 'اختر أمر إنتاج' : 'Select a production order'}</option>{(orders || []).map((order: any) => <option key={order.id} value={order.id}>{order.orderNumber || order.order_number || order.id}</option>)}</select></div>
      {materialLoading && <p className="erp-tower-loading">{ar ? 'جارٍ تحميل المطابقة...' : 'Loading reconciliation...'}</p>}
      {materialError && <p role="alert" className="erp-tower-alert is-warning">{materialError}</p>}
      {materials.length > 0 && <>
        <div className="erp-tower-material-stats"><div><b>{materials.length}</b><span>{ar ? 'مكونات' : 'Components'}</span></div><div><b>{unmapped.length}</b><span>{ar ? 'غير مربوطة' : 'Unmapped'}</span></div><div><b>{over.length}</b><span>{ar ? 'تجاوز المخطط' : 'Over plan'}</span></div></div>
        <div className="overflow-x-auto"><table className="erp-tower-material-table"><thead><tr><th>{ar ? 'الخامة' : 'Material'}</th><th>{ar ? 'المخطط' : 'Planned'}</th><th>{ar ? 'الصرف' : 'Issued'}</th><th>{ar ? 'الهالك' : 'Waste'}</th><th>{ar ? 'المرتجع' : 'Returned'}</th><th>{ar ? 'الانحراف' : 'Variance'}</th></tr></thead><tbody>{materials.map((row: any, index: number) => <tr key={`${row.production_order_line_id}-${row.material_id || index}`}><td><b>{row.material_code || 'UNMAPPED'}</b><small>{row.material_name || row.bom_component_name}</small></td><td>{formatNumber(n(row.planned_quantity), ar)}</td><td>{formatNumber(n(row.gross_issued_quantity), ar)}</td><td>{formatNumber(n(row.waste_quantity), ar)}</td><td>{formatNumber(n(row.returned_quantity), ar)}</td><td className={n(row.variance_quantity) > 0 ? 'is-variance-high' : 'is-variance-normal'}>{formatNumber(n(row.variance_quantity), ar)}</td></tr>)}</tbody></table></div>
      </>}
      {!materialLoading && !materialError && orderId && !materials.length && <p className="erp-tower-empty compact"><Boxes className="h-4 w-4" />{ar ? 'لا توجد مكونات مطابقة أو بيانات BOM/صرف لهذا الأمر.' : 'No matching components or BOM/issue records were returned for this order.'}</p>}
    </section>

    <p className="erp-tower-footnote">{ar ? 'حدود البيانات: مؤشرات اليوم تعتمد على أحداث التنفيذ المحملة للدفعات الظاهرة، ولا تمثل حضورًا أو ساعات عمل أو إنتاجًا نهائيًا معتمدًا. مطابقة المواد تعتمد على RPC الإصدار 024 وبيانات BOM المعتمدة.' : 'Data limits: daily indicators use execution events loaded for the visible batches. They do not represent attendance, labor hours or certified finished goods. Material reconciliation depends on RPC 024 and approved BOM data.'}</p>
  </section>;
}
