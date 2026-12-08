import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ClipboardList, PackageCheck, Truck, Warehouse, RefreshCw } from 'lucide-react';
import { supplyChainApi } from '../api/supplyChainApi';
import { buildReservationPickOptions, getReservationOutstanding } from '../utils/inventoryPickPlanning.js';

type Props = { lang: 'ar' | 'en'; data: any; onRefresh: () => Promise<void> };
type PickTicket = {
  id: string; ticket_number: string; reservation_id: string; production_order_id: string;
  production_order_line_id: string; warehouse_id: string; material_id: string;
  routing_step_id: string; department_code: string; quantity_requested: number;
  quantity_picked: number; quantity_dispatched: number; quantity_received: number; quantity_short_reported: number;
  status: 'draft' | 'picked' | 'dispatched' | 'partially_received' | 'received' | 'cancelled';
  reason: string; created_at: string;
};

const label = (ar: boolean, arabic: string, english: string) => ar ? arabic : english;
const field = 'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm disabled:bg-slate-100';
const button = 'inline-flex items-center justify-center gap-1 rounded-lg px-3 py-2 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-40';
const positiveNumber = (raw: string): number => {
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : 0;
};

export default function MaterialDepartmentHandoffPanel({ lang, data, onRefresh }: Props) {
  const ar = lang === 'ar';
  const [tickets, setTickets] = useState<PickTicket[]>([]);
  const [hasMoreTickets, setHasMoreTickets] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reservationId, setReservationId] = useState('');
  const [routingStepId, setRoutingStepId] = useState('');
  const [bucketKey, setBucketKey] = useState('');
  const [quantity, setQuantity] = useState('');
  const [reason, setReason] = useState('');
  const [actionNotes, setActionNotes] = useState('');
  const [pickedQty, setPickedQty] = useState<Record<string, string>>({});
  const [receiveQty, setReceiveQty] = useState<Record<string, string>>({});
  const [shortageQty, setShortageQty] = useState<Record<string, string>>({});
  const requestSequence = useRef(0);
  const operationLock = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; requestSequence.current += 1; };
  }, []);

  const reservations = Array.isArray(data?.reservations) ? data.reservations : [];
  const productionOrders = Array.isArray(data?.productionOrders) ? data.productionOrders : [];
  const routingStepsData = Array.isArray(data?.routingSteps) ? data.routingSteps : [];
  const inventoryTransactions = Array.isArray(data?.inventoryTransactions) ? data.inventoryTransactions : [];
  const locations = Array.isArray(data?.locations) ? data.locations : [];
  const lots = Array.isArray(data?.lots) ? data.lots : [];

  const selected = useMemo(() => reservations.find((row: any) => row.id === reservationId) || null, [reservations, reservationId]);
  const orderLines = useMemo(() => productionOrders.flatMap((order: any) =>
    (Array.isArray(order?.production_order_lines) ? order.production_order_lines : []).map((line: any) => ({
      ...line,
      order_number: order.order_number,
      order_status: order.status,
    })),
  ), [productionOrders]);
  const orderLine = useMemo(() => orderLines.find((line: any) => line.id === selected?.production_order_line_id) || null, [orderLines, selected]);
  const routingSteps = useMemo(() => {
    const productionVersion = Array.isArray(orderLine?.production_versions)
      ? orderLine.production_versions[0]
      : orderLine?.production_versions;
    const routingVersionId = productionVersion?.routing_version_id;
    return routingVersionId
      ? routingStepsData.filter((step: any) => step.routing_version_id === routingVersionId && step.is_optional !== true)
      : [];
  }, [orderLine, routingStepsData]);
  const buckets = useMemo(() => selected ? buildReservationPickOptions({
    reservation: selected,
    transactions: inventoryTransactions,
    locations,
    lots,
  }) : [], [selected, inventoryTransactions, locations, lots]);
  const selectedBucket = useMemo(() => buckets.find((bucket: any) =>
    `${bucket.location_id || ''}:${bucket.lot_id || ''}` === bucketKey,
  ) || null, [buckets, bucketKey]);

  const load = useCallback(async () => {
    const sequence = ++requestSequence.current;
    setLoading(true);
    try {
      const result = await supplyChainApi.getMaterialPickTickets(0, 200);
      if (mounted.current && sequence === requestSequence.current) {
        setTickets(Array.isArray(result?.rows) ? result.rows : []);
        setHasMoreTickets(Boolean(result?.hasMore));
        setError('');
      }
    } catch (cause: unknown) {
      const message = cause instanceof Error ? cause.message : 'Failed to load material pick tickets';
      if (mounted.current && sequence === requestSequence.current) setError(message);
      throw cause;
    } finally {
      if (mounted.current && sequence === requestSequence.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load().catch(() => undefined);
  }, [load]);

  const loadMore = useCallback(async () => {
    if (loading || !hasMoreTickets || !mounted.current) return;
    const sequence = ++requestSequence.current;
    setLoading(true);
    try {
      const result = await supplyChainApi.getMaterialPickTickets(tickets.length, 200);
      if (mounted.current && sequence === requestSequence.current) {
        setTickets((current) => {
          const existing = new Set(current.map((ticket) => ticket.id));
          return [...current, ...(result.rows || []).filter((ticket: PickTicket) => !existing.has(ticket.id))];
        });
        setHasMoreTickets(Boolean(result.hasMore));
        setError('');
      }
    } catch (cause: unknown) {
      const message = cause instanceof Error ? cause.message : 'Failed to load older material pick tickets';
      if (mounted.current && sequence === requestSequence.current) setError(message);
    } finally {
      if (mounted.current && sequence === requestSequence.current) setLoading(false);
    }
  }, [hasMoreTickets, loading, tickets.length]);

  const execute = useCallback(async (operation: () => Promise<unknown>, successMessage: string) => {
    if (operationLock.current) return;
    operationLock.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await operation();
      if (!mounted.current) return;
      setNotice(successMessage);
      try {
        await Promise.all([load(), onRefresh()]);
      } catch (refreshCause: unknown) {
        const detail = refreshCause instanceof Error ? refreshCause.message : 'Refresh failed';
        if (mounted.current) setError(label(ar, `تم تنفيذ العملية، لكن تعذر تحديث العرض: ${detail}`, `Operation succeeded, but the view could not refresh: ${detail}`));
      }
    } catch (cause: unknown) {
      const message = cause instanceof Error ? cause.message : 'Operation failed';
      if (mounted.current) setError(message);
    } finally {
      operationLock.current = false;
      if (mounted.current) setBusy(false);
    }
  }, [ar, load, onRefresh]);

  const resetSelection = () => {
    setReservationId('');
    setRoutingStepId('');
    setBucketKey('');
    setQuantity('');
    setReason('');
  };

  const create = () => {
    const requested = positiveNumber(quantity);
    const outstanding = selected ? getReservationOutstanding(selected) : 0;
    if (!selected || !routingStepId || !selectedBucket || !requested || requested > outstanding || requested > Number(selectedBucket.quantity) || reason.trim().length < 3 || reason.trim().length > 500) {
      setError(label(ar, 'راجع الحجز والمرحلة والموقع واللوط والكمية والسبب. يجب ألا تتجاوز الكمية المتاح بالحجز أو رصيد الموقع/اللوط.', 'Validate reservation, routing step, location/lot, quantity and reason. Quantity must not exceed reservation outstanding or bucket stock.'));
      return;
    }
    void execute(async () => {
      await supplyChainApi.createMaterialPickTicket({
        reservation_id: reservationId,
        quantity: requested,
        location_id: selectedBucket.location_id || null,
        lot_id: selectedBucket.lot_id || null,
        routing_step_id: routingStepId,
        reason: reason.trim(),
      });
      resetSelection();
    }, label(ar, 'تم إنشاء طلب التجهيز وربطه بأمر الإنتاج ومرحلة التصنيع.', 'Pick ticket created and linked to the production order and routing step.'));
  };

  const confirm = (ticket: PickTicket) => {
    const actualPicked = positiveNumber(pickedQty[ticket.id] ?? String(ticket.quantity_requested));
    if (actualPicked > Number(ticket.quantity_requested)) {
      setError(label(ar, 'كمية الالتقاط الفعلية لا يجوز أن تتجاوز الكمية المطلوبة.', 'Actual picked quantity cannot exceed requested quantity.'));
      return;
    }
    void execute(
      () => supplyChainApi.confirmMaterialPick(ticket.id, actualPicked, actionNotes.trim() || 'Physical pick verified'),
      label(ar, 'تم اعتماد كمية الالتقاط الفعلية.', 'Actual picked quantity confirmed.'),
    );
  };

  const dispatch = (ticket: PickTicket) => void execute(
    () => supplyChainApi.dispatchMaterialToDepartment(ticket.id, actionNotes.trim() || 'Warehouse dispatch'),
    label(ar, 'تم ترحيل الصرف والتسليم للقسم وتسجيل عهدة التسليم.', 'Stock issue, department dispatch and custody handoff posted.'),
  );

  const cancelDraft = (ticket: PickTicket) => {
    const confirmed = window.confirm(label(ar, 'إلغاء طلب التجهيز قبل الالتقاط الفعلي؟', 'Cancel this ticket before physical picking?'));
    if (!confirmed) return;
    void execute(
      () => supplyChainApi.cancelDraftMaterialPickTicket(ticket.id, actionNotes.trim() || 'Cancelled before physical pick'),
      label(ar, 'تم إلغاء طلب التجهيز وإتاحة الكمية للحجز مرة أخرى.', 'Draft pick ticket cancelled; reservation quantity is available for a new ticket.'),
    );
  };

  const receive = (ticket: PickTicket) => {
    const received = positiveNumber(receiveQty[ticket.id] || '');
    const outstanding = Number(ticket.quantity_dispatched) - Number(ticket.quantity_received) - Number(ticket.quantity_short_reported || 0);
    if (!received || received > outstanding) {
      setError(label(ar, 'كمية الاستلام يجب أن تكون أكبر من صفر وألا تتجاوز الكمية المتبقية للتسليم.', 'Receipt quantity must be positive and cannot exceed the outstanding dispatched quantity.'));
      return;
    }
    void execute(async () => {
      await supplyChainApi.receiveMaterialAtDepartment(ticket.id, received, actionNotes.trim() || 'Department receipt confirmed');
      setReceiveQty((current) => ({ ...current, [ticket.id]: '' }));
    }, label(ar, 'تم إثبات استلام القسم وتحديث العهدة.', 'Department receipt recorded and custody updated.'));
  };

  const reportShortage = (ticket: PickTicket) => {
    const quantityToReport = positiveNumber(shortageQty[ticket.id] || '');
    const outstanding = Number(ticket.quantity_dispatched) - Number(ticket.quantity_received) - Number(ticket.quantity_short_reported || 0);
    if (!quantityToReport || quantityToReport > outstanding) {
      setError(label(ar, 'كمية العجز يجب أن تكون أكبر من صفر ولا تتجاوز الكمية غير المستلمة وغير المسجلة كعجز.', 'Shortage must be positive and cannot exceed the quantity neither received nor previously reported short.'));
      return;
    }
    void execute(async () => {
      await supplyChainApi.reportDepartmentMaterialShortage(ticket.id, quantityToReport, actionNotes.trim() || 'Department reported material shortage');
      setShortageQty((current) => ({ ...current, [ticket.id]: '' }));
    }, label(ar, 'تم تسجيل عجز عهدة القسم وربطه بطلب التسليم.', 'Department custody shortage recorded against the dispatch ticket.'));
  };

  const department = (code: string) => ({
    wire_chassis: label(ar, 'السلك والسست', 'Wire / chassis'),
    quilting_tailoring: label(ar, 'التطريز والتفصيل', 'Quilting / tailoring'),
    upholstery_assembly: label(ar, 'التنجيد والتجميع', 'Upholstery / assembly'),
    tape_edge: label(ar, 'شريط الحواف', 'Tape / edge'),
    packaging: label(ar, 'التغليف', 'Packaging'),
  } as Record<string, string>)[code] || code;

  return (
    <section className="space-y-4 rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4">
      <header className="flex items-center gap-2">
        <Warehouse className="h-5 w-5 text-indigo-700" />
        <div>
          <h3 className="font-bold">{label(ar, 'دورة تجهيز وصرف وتسليم الخامات للأقسام', 'Material picking, dispatch and department custody')}</h3>
          <p className="text-xs text-slate-600">{label(ar, 'طلب تجهيز ← اعتماد الالتقاط الفعلي ← ترحيل الصرف والتسليم ← إثبات الاستلام أو تسجيل العجز', 'Pick request → actual pick confirmation → stock issue and dispatch → department receipt or shortage report')}</p>
          <p className="text-xs text-amber-700">{label(ar, 'تسجيل العجز يثبت فرق العهدة فقط؛ ولا ينشئ حركة مخزون أو اعتماد خردة تلقائيًا.', 'Shortage reporting records a custody variance only; it does not post an inventory adjustment or approve scrap.')}</p>
        </div>
      </header>

      {error && <p role="alert" className="rounded-lg bg-rose-100 p-2 text-xs text-rose-800">{error}</p>}
      {notice && <p role="status" className="rounded-lg bg-emerald-100 p-2 text-xs text-emerald-800">{notice}</p>}

      <div className="grid gap-2 md:grid-cols-2">
        <select className={field} value={reservationId} disabled={busy} onChange={(event) => {
          setReservationId(event.target.value);
          setRoutingStepId('');
          setBucketKey('');
          setQuantity('');
        }}>
          <option value="">{label(ar, 'اختر حجز خامة مرتبطًا ببند أمر إنتاج', 'Select an order-line material reservation')}</option>
          {reservations.filter((row: any) => row.production_order_line_id && ['reserved', 'partially_issued'].includes(row.status) && getReservationOutstanding(row) > 0).map((row: any) => (
            <option key={row.id} value={row.id}>{row.raw_materials?.material_code || row.material_id} · {row.warehouses?.warehouse_code || row.warehouse_id} · {getReservationOutstanding(row)} {row.raw_materials?.base_uom || ''}</option>
          ))}
        </select>
        <select className={field} value={routingStepId} disabled={busy || !selected} onChange={(event) => setRoutingStepId(event.target.value)}>
          <option value="">{label(ar, 'اختر مرحلة التصنيع والقسم المستلم', 'Select manufacturing operation / receiving department')}</option>
          {routingSteps.map((step: any) => <option key={step.id} value={step.id}>{step.step_sequence}. {step.operation_name_ar || step.operation_name_en} — {department(step.department_code)}</option>)}
        </select>
        <select className={field} value={bucketKey} disabled={busy || !selected} onChange={(event) => setBucketKey(event.target.value)}>
          <option value="">{label(ar, 'اختر موقع التخزين واللوط المطابقين', 'Select matching location and lot bucket')}</option>
          {buckets.map((bucket: any) => {
            const key = `${bucket.location_id || ''}:${bucket.lot_id || ''}`;
            return <option key={key} value={key}>{bucket.location?.location_code || label(ar, 'بدون موقع', 'No location')} · {bucket.lot?.lot_number || label(ar, 'بدون Lot', 'No lot')} · {bucket.quantity}</option>;
          })}
        </select>
        <input className={field} type="number" min="0.00001" step="0.00001" max={Math.min(getReservationOutstanding(selected), Number(selectedBucket?.quantity || 0)) || undefined} value={quantity} disabled={busy || !selectedBucket} onChange={(event) => setQuantity(event.target.value)} placeholder={label(ar, 'كمية التجهيز', 'Pick quantity')} />
        <input className={field} value={reason} disabled={busy} maxLength={500} onChange={(event) => setReason(event.target.value)} placeholder={label(ar, 'سبب طلب التجهيز', 'Pick request reason')} />
      </div>
      <button type="button" disabled={busy || !selected || !routingStepId || !selectedBucket || !positiveNumber(quantity) || reason.trim().length < 3} onClick={create} className={`${button} bg-indigo-700`}>
        <ClipboardList className="h-4 w-4" />{label(ar, 'إنشاء طلب تجهيز', 'Create pick ticket')}
      </button>

      <div className="grid gap-2 md:grid-cols-[1fr_auto]">
        <input className={field} value={actionNotes} disabled={busy} maxLength={500} onChange={(event) => setActionNotes(event.target.value)} placeholder={label(ar, 'ملاحظات الالتقاط / التسليم / الاستلام', 'Pick / dispatch / receipt notes')} />
        <button type="button" onClick={() => void load().catch(() => undefined)} disabled={busy || loading} className={`${button} bg-slate-600`}>
          <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />{label(ar, 'تحديث', 'Refresh')}
        </button>
      </div>

      <div className="overflow-x-auto rounded-xl border bg-white">
        <table className="w-full min-w-[980px] text-xs">
          <thead className="bg-slate-100"><tr>{[
            label(ar, 'رقم الطلب', 'Ticket'), label(ar, 'القسم', 'Department'), label(ar, 'المطلوبة', 'Requested'),
            label(ar, 'الملتقط', 'Picked'), label(ar, 'المسلّم', 'Dispatched'), label(ar, 'المستلم', 'Received'), label(ar, 'العجز', 'Shortage'),
            label(ar, 'الحالة', 'Status'), label(ar, 'الإجراء', 'Action'),
          ].map((heading) => <th key={heading} className="p-2 text-start">{heading}</th>)}</tr></thead>
          <tbody>
            {tickets.map((ticket) => <tr key={ticket.id} className="border-t align-top">
              <td className="p-2 font-bold">{ticket.ticket_number}</td>
              <td className="p-2">{department(ticket.department_code)}</td>
              <td className="p-2">{ticket.quantity_requested}</td>
              <td className="p-2">{ticket.quantity_picked}</td>
              <td className="p-2">{ticket.quantity_dispatched}</td>
              <td className="p-2">{ticket.quantity_received}</td>
              <td className="p-2">{Number(ticket.quantity_short_reported || 0)}</td>
              <td className="p-2">{ticket.status}</td>
              <td className="space-y-2 p-2">
                {ticket.status === 'draft' && <div className="flex flex-wrap items-center gap-1">
                  <input aria-label={label(ar, 'الكمية الملتقطة فعليًا', 'Actual picked quantity')} className="w-24 rounded border p-1" type="number" min="0.00001" step="0.00001" max={ticket.quantity_requested} value={pickedQty[ticket.id] ?? String(ticket.quantity_requested)} disabled={busy} onChange={(event) => setPickedQty((current) => ({ ...current, [ticket.id]: event.target.value }))} />
                  <button type="button" disabled={busy || !positiveNumber(pickedQty[ticket.id] ?? String(ticket.quantity_requested))} onClick={() => confirm(ticket)} className={`${button} bg-amber-700`}>{label(ar, 'اعتماد الالتقاط', 'Confirm pick')}</button>
                  <button type="button" disabled={busy} onClick={() => cancelDraft(ticket)} className={`${button} bg-rose-700`}>{label(ar, 'إلغاء', 'Cancel')}</button>
                </div>}
                {ticket.status === 'picked' && <button type="button" disabled={busy} onClick={() => dispatch(ticket)} className={`${button} bg-indigo-700`}><Truck className="h-3 w-3" />{label(ar, 'تسليم للقسم', 'Dispatch')}</button>}
                {['dispatched', 'partially_received'].includes(ticket.status) && <div className="space-y-2">
                  <div className="flex gap-1">
                    <input aria-label={label(ar, 'كمية الاستلام', 'Receipt quantity')} className="w-24 rounded border p-1" type="number" min="0.00001" step="0.00001" max={Math.max(0, Number(ticket.quantity_dispatched) - Number(ticket.quantity_received) - Number(ticket.quantity_short_reported || 0))} value={receiveQty[ticket.id] || ''} disabled={busy} onChange={(event) => setReceiveQty((current) => ({ ...current, [ticket.id]: event.target.value }))} placeholder={label(ar, 'استلام', 'Receive')} />
                    <button type="button" disabled={busy || !positiveNumber(receiveQty[ticket.id] || '') || positiveNumber(receiveQty[ticket.id] || '') > Number(ticket.quantity_dispatched) - Number(ticket.quantity_received) - Number(ticket.quantity_short_reported || 0)} onClick={() => receive(ticket)} className={`${button} bg-emerald-700`}><PackageCheck className="h-3 w-3" />{label(ar, 'إثبات استلام', 'Receive')}</button>
                  </div>
                  <div className="flex gap-1">
                    <input aria-label={label(ar, 'كمية العجز', 'Shortage quantity')} className="w-24 rounded border p-1" type="number" min="0.00001" step="0.00001" max={Math.max(0, Number(ticket.quantity_dispatched) - Number(ticket.quantity_received) - Number(ticket.quantity_short_reported || 0))} value={shortageQty[ticket.id] || ''} disabled={busy} onChange={(event) => setShortageQty((current) => ({ ...current, [ticket.id]: event.target.value }))} placeholder={label(ar, 'عجز', 'Short')} />
                    <button type="button" disabled={busy || !positiveNumber(shortageQty[ticket.id] || '') || positiveNumber(shortageQty[ticket.id] || '') > Number(ticket.quantity_dispatched) - Number(ticket.quantity_received) - Number(ticket.quantity_short_reported || 0)} onClick={() => reportShortage(ticket)} className={`${button} bg-rose-700`}>{label(ar, 'تسجيل عجز', 'Report shortage')}</button>
                  </div>
                </div>}
              </td>
            </tr>)}
            {!tickets.length && <tr><td colSpan={9} className="p-4 text-center text-slate-500">{label(ar, 'لا توجد طلبات تجهيز حتى الآن.', 'No pick tickets yet.')}</td></tr>}
          </tbody>
        </table>
      </div>
      {hasMoreTickets && <button type="button" onClick={() => void loadMore()} disabled={busy || loading} className={`${button} bg-slate-700`}>
        {label(ar, 'تحميل طلبات أقدم', 'Load older tickets')}
      </button>}
    </section>
  );
}
