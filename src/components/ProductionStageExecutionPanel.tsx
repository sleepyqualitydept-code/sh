/** @license SPDX-License-Identifier: Apache-2.0 */
import React, { useEffect, useMemo, useState } from 'react';
import { productionExecutionApi } from '../api/productionExecutionApi.ts';

const eventLabels: Record<string, string> = {
  processed: 'تمت المعالجة', good_output: 'إنتاج جيد', defect: 'عيوب', rework: 'إعادة تشغيل'
};

export default function ProductionStageExecutionPanel({ batch, currentRole, lang }: { batch: any; currentRole: string; lang: 'ar' | 'en' }) {
  const [contexts, setContexts] = useState<Record<string, any>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [serialCoverage, setSerialCoverage] = useState<any>(null);
  const [drafts, setDrafts] = useState<Record<string, { stepId: string; eventType: string; quantity: string; notes: string }>>({});
  const [dispositionDrafts, setDispositionDrafts] = useState<Record<string, { disposition: 'rework_required' | 'scrap'; quantity: string; reason: string }>>({});
  const [reworkDrafts, setReworkDrafts] = useState<Record<string, { quantity: string; notes: string }>>({});
  const [qcDrafts, setQcDrafts] = useState<Record<string, { result: 'qc_accepted' | 'qc_rejected'; quantity: string; notes: string }>>({});
  const [serialChoices, setSerialChoices] = useState<Record<string, any[]>>({});
  const [serialSelections, setSerialSelections] = useState<Record<string, string[]>>({});
  const [serialAssigned, setSerialAssigned] = useState<Record<string, any[]>>({});
  const [scrapDrafts, setScrapDrafts] = useState<Record<string, { reference: string; notes: string }>>({});
  const readOnly = ['Printing Operator', 'Warranty Manager', 'Customer Service User', 'Read Only User'].includes(currentRole);
  const canApproveQc = ['Administrator', 'Production Manager'].includes(currentRole);
  const lines = useMemo(() => batch?.production_batch_lines || [], [batch]);
  const stageSummary = useMemo(() => {
    const grouped: Record<string, any> = {};
    for (const allocation of lines) {
      const context = contexts[allocation.id];
      for (const event of context?.events || []) {
        const key = `${allocation.id}:${event.routing_step_id}`;
        if (!grouped[key]) grouped[key] = { key, allocationId: allocation.id, stepId: event.routing_step_id, step: event.manufacturing_routing_steps, allocated: Number(allocation.quantity || 0), processed: 0, good: 0, defect: 0, rework: 0 };
        if (event.event_type === 'processed') grouped[key].processed += Number(event.quantity || 0);
        if (event.event_type === 'good_output') grouped[key].good += Number(event.quantity || 0);
        if (event.event_type === 'defect') grouped[key].defect += Number(event.quantity || 0);
        if (event.event_type === 'rework') grouped[key].rework += Number(event.quantity || 0);
      }
    }
    return Object.values(grouped).sort((a: any, b: any) => (a.step?.step_sequence || 0) - (b.step?.step_sequence || 0));
  }, [lines, contexts]);

  const load = async () => {
    setError('');
    try {
      const next: Record<string, any> = {};
      await Promise.all(lines.map(async (allocation: any) => {
        const line = allocation.production_order_lines;
        const [steps, events] = await Promise.all([
          productionExecutionApi.getApprovedRoutingSteps(line?.production_version_id),
          productionExecutionApi.getBatchLineEvents(allocation.id)
        ]);
        const [dispositions, reworkEvents, scrapExecutions] = await Promise.all([productionExecutionApi.getDefectDispositions(allocation.id), productionExecutionApi.getReworkEvents(allocation.id), productionExecutionApi.getScrapExecutions(allocation.id)]);
        next[allocation.id] = { steps, events, dispositions, reworkEvents, scrapExecutions, line };
      }));
      setContexts(next);
      setSerialCoverage(await productionExecutionApi.getBatchSerialCoverage(batch.id, lines));
    } catch (e: any) { setError(e?.message || 'تعذر تحميل سجل تنفيذ المراحل'); }
  };
  useEffect(() => { void load(); }, [batch?.id]);

  const recordDisposition = async (eventId: string, allocationId: string) => {
    const draft = dispositionDrafts[eventId]; if (!draft) return;
    setBusy(true); setError(''); setNotice('');
    try {
      await productionExecutionApi.recordDefectDisposition({ defectEventId: eventId, disposition: draft.disposition, quantity: Number(draft.quantity), reason: draft.reason });
      setNotice(lang === 'ar' ? 'تم حفظ قرار معالجة العيب في السجل.' : 'Defect disposition saved.');
      setDispositionDrafts(current => ({ ...current, [eventId]: { ...current[eventId], quantity: '', reason: '' } }));
      await load();
    } catch (e: any) { setError(e?.message || 'تعذر حفظ قرار العيب'); } finally { setBusy(false); }
  };

  const recordScrapExecution = async (dispositionId: string, allocationId: string) => {
    const draft = scrapDrafts[dispositionId]; if (!draft) return;
    setBusy(true); setError(''); setNotice('');
    try {
      await productionExecutionApi.recordScrapExecution({ dispositionId, reference: draft.reference, notes: draft.notes });
      setNotice(lang === 'ar' ? 'تم تسجيل تنفيذ الإعدام الفعلي. لم يتم ترحيل حركة مخزنية.' : 'Physical scrap execution recorded. No inventory transaction was posted.');
      setScrapDrafts(v => ({ ...v, [dispositionId]: { reference: '', notes: '' } })); await load();
    } catch (e: any) { setError(e?.message || 'تعذر تسجيل تنفيذ الإعدام'); } finally { setBusy(false); }
  };

  const recordRework = async (dispositionId: string, allocationId: string) => {
    const draft = reworkDrafts[dispositionId]; if (!draft) return;
    setBusy(true); setError(''); setNotice('');
    try {
      await productionExecutionApi.recordReworkExecution({ dispositionId, quantity: Number(draft.quantity), notes: draft.notes });
      setNotice(lang === 'ar' ? 'تم تسجيل تنفيذ إعادة التشغيل.' : 'Rework execution recorded.');
      setReworkDrafts(v => ({ ...v, [dispositionId]: { quantity: '', notes: '' } })); await load();
    } catch (e: any) { setError(e?.message || 'تعذر تسجيل إعادة التشغيل'); } finally { setBusy(false); }
  };
  const recordQc = async (dispositionId: string, allocationId: string) => {
    const draft = qcDrafts[dispositionId]; if (!draft) return;
    setBusy(true); setError(''); setNotice('');
    try {
      await productionExecutionApi.recordReworkQc({ dispositionId, result: draft.result, quantity: Number(draft.quantity), notes: draft.notes });
      setNotice(lang === 'ar' ? 'تم تسجيل نتيجة فحص الجودة.' : 'Rework QC result recorded.');
      setQcDrafts(v => ({ ...v, [dispositionId]: { ...v[dispositionId], quantity: '', notes: '' } })); await load();
    } catch (e: any) { setError(e?.message || 'تعذر تسجيل نتيجة الجودة'); } finally { setBusy(false); }
  };

  const postQcGoodOutput = async (qcEventId: string, allocationId: string) => {
    setBusy(true); setError(''); setNotice('');
    try {
      await productionExecutionApi.postQcAcceptedGoodOutput(qcEventId);
      setNotice(lang === 'ar' ? 'تم ترحيل الكمية المقبولة إلى الإنتاج الجيد مرة واحدة.' : 'QC-accepted quantity posted to good output exactly once.');
      await load();
    } catch (e: any) { setError(e?.message || 'تعذر ترحيل الإنتاج الجيد'); }
    finally { setBusy(false); }
  };

  const loadAssignableSerials = async (qcEventId: string, allocation: any) => {
    setBusy(true); setError('');
    try {
      const [available, assigned] = await Promise.all([
        productionExecutionApi.getAssignableBatchSerials(batch.id, allocation.production_order_lines?.model_id),
        productionExecutionApi.getQcAssignedSerials(qcEventId)
      ]);
      const alreadyAssigned = new Set(assigned.map((row: any) => row.serial_id));
      setSerialChoices(v => ({ ...v, [qcEventId]: available.filter((row: any) => !alreadyAssigned.has(row.id)) }));
      setSerialAssigned(v => ({ ...v, [qcEventId]: assigned }));
      setSerialSelections(v => ({ ...v, [qcEventId]: [] }));
    } catch (e: any) { setError(e?.message || 'تعذر تحميل السيريالات المتاحة'); }
    finally { setBusy(false); }
  };

  const assignSerials = async (qcEventId: string) => {
    const ids = serialSelections[qcEventId] || [];
    setBusy(true); setError(''); setNotice('');
    try {
      const count = await productionExecutionApi.assignQcAcceptedSerials(qcEventId, ids);
      setNotice(lang === 'ar' ? `تم ربط ${count} سيريال بالإنتاج المقبول.` : `${count} serials assigned to accepted output.`);
      await load();
    } catch (e: any) { setError(e?.message || 'تعذر ربط السيريالات'); }
    finally { setBusy(false); }
  };

  const record = async (allocationId: string) => {
    const draft = drafts[allocationId];
    if (!draft) return;
    setBusy(true); setError(''); setNotice('');
    try {
      await productionExecutionApi.recordStageEvent({ batchLineId: allocationId, routingStepId: draft.stepId, eventType: draft.eventType as any, quantity: Number(draft.quantity), notes: draft.notes });
      setNotice(lang === 'ar' ? 'تم تسجيل الحدث في سجل التنفيذ.' : 'Execution event recorded.');
      setDrafts(current => ({ ...current, [allocationId]: { ...current[allocationId], quantity: '', notes: '' } }));
      await load();
    } catch (e: any) { setError(e?.message || 'تعذر تسجيل الحدث'); }
    finally { setBusy(false); }
  };

  return <section className="space-y-4 rounded-2xl border border-indigo-100 bg-indigo-50/30 p-4">
    <div><h4 className="text-sm font-black text-slate-800">{lang === 'ar' ? 'تشغيل مراحل الإنتاج الفعلي' : 'Production Stage Execution'}</h4><p className="mt-1 text-[11px] text-slate-500">{lang === 'ar' ? 'التسجيل مرتبط بتخصيص بند الدفعة ونسخة Routing المعتمدة. لا يتم إنشاء سيريالات أو اعتماد إنتاج نهائي تلقائياً.' : 'Events are bound to the batch allocation and approved routing. No serials or final completion are generated automatically.'}</p></div>
    {error && <div className="rounded-lg bg-red-50 p-2 text-xs text-red-700">{error}</div>}{notice && <div className="rounded-lg bg-emerald-50 p-2 text-xs text-emerald-700">{notice}</div>}
    <div className="rounded-xl border border-sky-200 bg-white p-3"><div className="mb-2 flex flex-wrap items-center justify-between gap-2"><strong className="text-xs text-slate-800">{lang==='ar'?'مطابقة السيريالات مع تخصيص الدفعة':'Serial coverage against batch allocation'}</strong><span className="text-[10px] text-slate-500">{lang==='ar'?'قراءة فقط؛ لا تعني اعتماد الجودة أو اكتمال الإنتاج':'Read-only; does not certify quality or production completion'}</span></div>{serialCoverage ? <div className="grid grid-cols-3 gap-2 text-center text-xs"><div className="rounded-lg bg-slate-50 p-2"><span className="block text-slate-500">{lang==='ar'?'المخصص':'Allocated'}</span><b>{serialCoverage.allocated}</b></div><div className="rounded-lg bg-slate-50 p-2"><span className="block text-slate-500">{lang==='ar'?'السيريالات':'Serials'}</span><b>{serialCoverage.serialCount}</b></div><div className="rounded-lg bg-slate-50 p-2"><span className="block text-slate-500">{lang==='ar'?'الفارق':'Gap'}</span><b className={serialCoverage.gap===0?'text-emerald-700':'text-amber-700'}>{serialCoverage.gap}</b></div></div> : <p className="text-xs text-slate-400">{lang==='ar'?'جارٍ تحميل مطابقة السيريالات...':'Loading serial coverage...'}</p>}</div>
    <div className="rounded-xl border border-indigo-100 bg-white p-3"><div className="mb-2 flex flex-wrap items-center justify-between gap-2"><strong className="text-xs text-slate-800">{lang === 'ar' ? 'ملخص تقدم الدفعة حسب مرحلة التشغيل' : 'Batch progress by routing stage'}</strong><span className="text-[10px] text-slate-500">{lang === 'ar' ? 'إجماليات أحداث مسجلة؛ قد تمثل القطع نفسها عبر مراحل مختلفة' : 'Logged event totals; the same units may appear across different stages'}</span></div>{stageSummary.length ? <div className="overflow-x-auto"><table className="w-full min-w-[620px] text-right text-[11px]"><thead><tr className="border-b text-slate-500"><th className="p-2">{lang==='ar'?'المرحلة':'Stage'}</th><th className="p-2">{lang==='ar'?'المعالج':'Processed'}</th><th className="p-2">{lang==='ar'?'الجيد':'Good'}</th><th className="p-2">{lang==='ar'?'العيوب':'Defects'}</th><th className="p-2">{lang==='ar'?'إعادة التشغيل':'Rework'}</th><th className="p-2">{lang==='ar'?'تخصيص البند':'Line allocation'}</th></tr></thead><tbody>{stageSummary.map((row:any) => <tr key={row.key} className="border-b last:border-0"><td className="p-2 font-bold">{row.step?.step_sequence ? `${row.step.step_sequence}. ` : ''}{row.step?.operation_name_ar || row.stepId.slice(0,8)}<div className="font-normal text-slate-400">{String(row.allocationId).slice(0,8)}</div></td><td className="p-2">{row.processed}</td><td className="p-2 font-bold text-emerald-700">{row.good}</td><td className="p-2 text-rose-700">{row.defect}</td><td className="p-2 text-amber-700">{row.rework}</td><td className="p-2">{row.allocated}</td></tr>)}</tbody></table></div> : <p className="text-xs text-slate-400">{lang==='ar'?'سيظهر ملخص المراحل بعد تسجيل أول حدث تشغيل.':'Stage summary appears after the first execution event.'}</p>}</div>
    {lines.map((allocation: any) => {
      const ctx = contexts[allocation.id]; const draft = drafts[allocation.id] || { stepId: '', eventType: 'processed', quantity: '', notes: '' };
      const events = ctx?.events || [];
      const totals = (kind: string) => events.filter((e: any) => e.event_type === kind).reduce((sum: number, e: any) => sum + Number(e.quantity || 0), 0);
      return <div key={allocation.id} className="space-y-3 rounded-xl border border-slate-200 bg-white p-3">
        <div className="flex flex-wrap justify-between gap-2"><strong className="text-xs text-slate-800">{lang === 'ar' ? 'بند الدفعة' : 'Batch line'}: {String(allocation.id).slice(0, 8)}</strong><span className="text-[11px] text-slate-500">{lang === 'ar' ? 'المخصص' : 'Allocated'}: {allocation.quantity}</span></div>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">{[['processed','معالج'],['good_output','جيد'],['defect','عيوب'],['rework','إعادة تشغيل']].map(([kind,label]) => <div key={kind} className="rounded-lg bg-slate-50 p-2"><span className="block text-[10px] text-slate-500">{lang === 'ar' ? label : eventLabels[kind]}</span><b className="text-sm">{totals(kind)}</b></div>)}</div>
        {ctx && (() => {
          const defects = events.filter((e: any) => e.event_type === 'defect');
          const defectQuantity = defects.reduce((n: number, e: any) => n + Number(e.quantity || 0), 0);
          const dispositions = ctx.dispositions || [];
          const dispositionQuantity = dispositions.reduce((n: number, d: any) => n + Number(d.quantity || 0), 0);
          const scrapDecisions = dispositions.filter((d: any) => d.disposition === 'scrap');
          const scrapExecuted = (ctx.scrapExecutions || []).reduce((n: number, r: any) => n + Number(r.executed_quantity || 0), 0);
          const reworkDecisions = dispositions.filter((d: any) => d.disposition === 'rework_required');
          const reworkDecisionQuantity = reworkDecisions.reduce((n: number, d: any) => n + Number(d.quantity || 0), 0);
          const reworkRows = (ctx.reworkEvents || []).filter((r: any) => reworkDecisions.some((d: any) => d.id === r.disposition_id));
          const reworkExecuted = reworkRows.filter((r: any) => r.event_type === 'executed').reduce((n: number, r: any) => n + Number(r.quantity || 0), 0);
          const qcAccepted = reworkRows.filter((r: any) => r.event_type === 'qc_accepted').reduce((n: number, r: any) => n + Number(r.quantity || 0), 0);
          const qcRejected = reworkRows.filter((r: any) => r.event_type === 'qc_rejected').reduce((n: number, r: any) => n + Number(r.quantity || 0), 0);
          const qcPosted = reworkRows.filter((r: any) => r.event_type === 'qc_accepted' && r.postedToGoodOutput).reduce((n: number, r: any) => n + Number(r.quantity || 0), 0);
          const scrapDecisionQty = scrapDecisions.reduce((n: number, d: any) => n + Number(d.quantity || 0), 0);
          const metrics = [
            [lang==='ar'?'إجمالي العيوب':'Reported defects', defectQuantity],
            [lang==='ar'?'عيوب محدد مصيرها':'Dispositioned defects', dispositionQuantity],
            [lang==='ar'?'عيوب بلا قرار':'Undispositioned defects', Math.max(0, defectQuantity-dispositionQuantity)],
            [lang==='ar'?'كمية الإعدام المعتمدة':'Scrap decision qty', scrapDecisionQty],
            [lang==='ar'?'تنفيذ الإعدام المسجل':'Scrap executed', scrapExecuted],
            [lang==='ar'?'إعادة تشغيل مقررة':'Rework planned', reworkDecisionQuantity],
            [lang==='ar'?'إعادة تشغيل منفذة':'Rework executed', reworkExecuted],
            [lang==='ar'?'مقبول جودة':'QC accepted', qcAccepted],
            [lang==='ar'?'مرفوض جودة':'QC rejected', qcRejected],
            [lang==='ar'?'مُرحّل كإنتاج جيد':'Posted as good', qcPosted],
            [lang==='ar'?'مقبول غير مُرحّل':'Accepted not posted', Math.max(0,qcAccepted-qcPosted)]
          ];
          const warnings = [];
          if (dispositionQuantity > defectQuantity) warnings.push(lang==='ar'?'قرارات العيوب تتجاوز الكمية المبلغ عنها.':'Disposition quantity exceeds reported defects.');
          if (scrapExecuted > scrapDecisionQty) warnings.push(lang==='ar'?'تنفيذ الإعدام يتجاوز قرارات الإعدام.':'Scrap execution exceeds scrap decisions.');
          if (reworkExecuted > reworkDecisionQuantity) warnings.push(lang==='ar'?'التنفيذ يتجاوز كمية إعادة التشغيل المقررة.':'Rework execution exceeds planned rework.');
          if (qcAccepted + qcRejected > reworkExecuted) warnings.push(lang==='ar'?'نتائج فحص الجودة تتجاوز إعادة التشغيل المنفذة.':'QC results exceed executed rework.');
          return <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3"><div className="mb-2 flex flex-wrap items-center justify-between gap-2"><strong className="text-xs text-emerald-950">{lang==='ar'?'مطابقة الإنتاج والعيوب والإعدام وإعادة التشغيل':'Production, defects, scrap and rework reconciliation'}</strong><span className="text-[10px] text-slate-500">{lang==='ar'?'قراءة فقط — على مستوى بند الدفعة':'Read-only — batch-line level'}</span></div><div className="grid grid-cols-2 gap-2 md:grid-cols-4">{metrics.map(([label,value]: any)=><div key={label} className="rounded-lg bg-white p-2"><span className="block text-[10px] text-slate-500">{label}</span><b className="text-sm">{value}</b></div>)}</div>{warnings.length>0 ? <div className="mt-2 space-y-1 rounded-lg bg-rose-50 p-2 text-[10px] font-bold text-rose-800">{warnings.map((w:string)=><p key={w}>{w}</p>)}</div> : <p className="mt-2 text-[10px] text-emerald-800">{lang==='ar'?'لا توجد تجاوزات حسابية ظاهرة في البيانات المحملة. هذه مطابقة تشغيلية وليست اعتمادًا ماليًا أو مخزنيًا.':'No arithmetic overages detected in loaded data. This is operational reconciliation, not financial or inventory approval.'}</p>}<p className="mt-1 text-[10px] text-slate-500">{lang==='ar'?'لا تجمع هذه الأرقام عبر مراحل التشغيل؛ القطعة نفسها قد تظهر في أكثر من مرحلة. ولا يُخصم الإعدام من المخزون في هذه الشاشة.':'Do not sum these metrics across routing stages; the same unit may appear at multiple stages. Scrap is not deducted from inventory here.'}</p></div>;
        })()}
        {!ctx ? <p className="text-xs text-slate-400">{lang === 'ar' ? 'جارٍ تحميل المراحل...' : 'Loading routing...'}</p> : ctx.steps.length === 0 ? <p className="text-xs text-amber-700">{lang === 'ar' ? 'لا توجد نسخة Routing معتمدة مرتبطة ببند الإنتاج. التسجيل متوقف.' : 'No approved routing is linked to this production line. Entry is blocked.'}</p> : <>
          {!readOnly && <div className="grid grid-cols-1 gap-2 md:grid-cols-5">
            <select className="rounded-lg border p-2 text-xs md:col-span-2" value={draft.stepId} onChange={e => setDrafts(v => ({...v,[allocation.id]:{...draft,stepId:e.target.value}}))}><option value="">{lang === 'ar' ? 'اختر مرحلة التشغيل' : 'Select routing step'}</option>{ctx.steps.map((step: any) => <option key={step.id} value={step.id}>{step.step_sequence}. {lang === 'ar' ? step.operation_name_ar : (step.operation_name_en || step.operation_name_ar)}</option>)}</select>
            <select className="rounded-lg border p-2 text-xs" value={draft.eventType} onChange={e => setDrafts(v => ({...v,[allocation.id]:{...draft,eventType:e.target.value}}))}>{Object.entries(eventLabels).map(([key,label]) => <option key={key} value={key}>{lang === 'ar' ? label : key.replace('_',' ')}</option>)}</select>
            <input className="rounded-lg border p-2 text-xs" type="number" min="1" step="1" placeholder={lang === 'ar' ? 'الكمية' : 'Quantity'} value={draft.quantity} onChange={e => setDrafts(v => ({...v,[allocation.id]:{...draft,quantity:e.target.value}}))}/>
            <button disabled={busy || !draft.stepId || !/^\d+$/.test(draft.quantity) || Number(draft.quantity)<=0 || draft.notes.trim().length<3} onClick={() => void record(allocation.id)} className="rounded-lg bg-indigo-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-40">{lang === 'ar' ? 'تسجيل' : 'Record'}</button>
            <input className="rounded-lg border p-2 text-xs md:col-span-5" placeholder={lang === 'ar' ? 'سبب / ملاحظات (3 إلى 500 حرف)' : 'Reason / notes (3–500 chars)'} value={draft.notes} onChange={e => setDrafts(v => ({...v,[allocation.id]:{...draft,notes:e.target.value}}))}/>
          </div>}
          {events.filter((event: any) => event.event_type === 'defect').length > 0 && <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50/50 p-3"><strong className="text-xs text-amber-900">{lang === 'ar' ? 'قرارات معالجة العيوب' : 'Defect dispositions'}</strong>{events.filter((event: any) => event.event_type === 'defect').map((event: any) => { const decisions = (ctx.dispositions || []).filter((d: any) => d.defect_event_id === event.id); const decided = decisions.reduce((sum: number, d: any) => sum + Number(d.quantity || 0), 0); const draftDecision = dispositionDrafts[event.id] || { disposition: 'rework_required' as const, quantity: '', reason: '' }; return <div key={event.id} className="rounded-lg border border-amber-100 bg-white p-2"><div className="flex flex-wrap justify-between gap-2 text-[11px]"><span>{lang === 'ar' ? 'كمية العيب' : 'Defect qty'}: <b>{event.quantity}</b></span><span>{lang === 'ar' ? 'تم تحديد مصيرها' : 'Dispositioned'}: <b>{decided}</b></span><span>{lang === 'ar' ? 'متبقي' : 'Remaining'}: <b>{Math.max(0, Number(event.quantity) - decided)}</b></span></div>{decisions.map((d: any) => <div key={d.id} className="mt-1 text-[10px] text-slate-600">{d.disposition === 'scrap' ? (lang === 'ar' ? 'إعدام' : 'Scrap') : (lang === 'ar' ? 'إعادة تشغيل مطلوبة' : 'Rework required')} — {d.quantity} — {d.reason}</div>)}{decisions.filter((d: any) => d.disposition === 'scrap').map((d: any) => { const execution = (ctx.scrapExecutions || []).find((row: any) => row.disposition_id === d.id); const scrapDraft = scrapDrafts[d.id] || { reference: '', notes: '' }; return <div key={`scrap-${d.id}`} className="mt-2 rounded border border-rose-100 bg-rose-50 p-2"><div className="text-[10px] font-bold text-rose-800">{execution ? (lang === 'ar' ? `تم تنفيذ الإعدام: ${execution.executed_quantity} — مرجع ${execution.execution_reference}` : `Scrap executed: ${execution.executed_quantity} — Ref ${execution.execution_reference}`) : (lang === 'ar' ? 'قرار إعدام بانتظار التنفيذ الفعلي' : 'Scrap decision awaiting physical execution')}</div>{execution ? <p className="mt-1 text-[10px] text-slate-600">{execution.notes}</p> : canApproveQc && <div className="mt-2 grid gap-2 md:grid-cols-3"><input className="rounded border p-2 text-xs" value={scrapDraft.reference} placeholder={lang==='ar'?'مرجع محضر الإعدام':'Scrap record reference'} onChange={e=>setScrapDrafts(v=>({...v,[d.id]:{...scrapDraft,reference:e.target.value}}))}/><input className="rounded border p-2 text-xs" value={scrapDraft.notes} placeholder={lang==='ar'?'ملاحظات التنفيذ':'Execution notes'} onChange={e=>setScrapDrafts(v=>({...v,[d.id]:{...scrapDraft,notes:e.target.value}}))}/><button disabled={busy || scrapDraft.reference.trim().length<3 || scrapDraft.notes.trim().length<3} onClick={()=>void recordScrapExecution(d.id,allocation.id)} className="rounded bg-rose-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-40">{lang==='ar'?'تأكيد تنفيذ الإعدام':'Confirm physical scrap'}</button></div>}</div>; })}{!readOnly && decided < Number(event.quantity) && <div className="mt-2 grid grid-cols-1 gap-2 md:grid-cols-4"><select className="rounded border p-2 text-xs" value={draftDecision.disposition} onChange={e => setDispositionDrafts(v => ({...v,[event.id]:{...draftDecision,disposition:e.target.value as any}}))}><option value="rework_required">{lang === 'ar' ? 'إعادة تشغيل' : 'Rework'}</option><option value="scrap">{lang === 'ar' ? 'إعدام' : 'Scrap'}</option></select><input className="rounded border p-2 text-xs" type="number" min="1" max={Number(event.quantity)-decided} value={draftDecision.quantity} placeholder={lang === 'ar' ? 'الكمية' : 'Qty'} onChange={e => setDispositionDrafts(v => ({...v,[event.id]:{...draftDecision,quantity:e.target.value}}))}/><input className="rounded border p-2 text-xs md:col-span-2" value={draftDecision.reason} placeholder={lang === 'ar' ? 'سبب القرار' : 'Disposition reason'} onChange={e => setDispositionDrafts(v => ({...v,[event.id]:{...draftDecision,reason:e.target.value}}))}/><button disabled={busy || !/^\d+$/.test(draftDecision.quantity) || Number(draftDecision.quantity)<=0 || Number(draftDecision.quantity)>Number(event.quantity)-decided || draftDecision.reason.trim().length<3} onClick={() => void recordDisposition(event.id, allocation.id)} className="rounded bg-amber-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-40">{lang === 'ar' ? 'حفظ القرار' : 'Save disposition'}</button></div>}</div>; })}</div>}
          {(ctx.dispositions || []).some((d: any) => d.disposition === 'rework_required') && <div className="space-y-2 rounded-lg border border-violet-200 bg-violet-50/40 p-3"><strong className="text-xs text-violet-900">{lang === 'ar' ? 'تنفيذ إعادة التشغيل وفحص الجودة' : 'Rework execution and quality inspection'}</strong>{(ctx.dispositions || []).filter((d: any) => d.disposition === 'rework_required').map((d: any) => { const rows = (ctx.reworkEvents || []).filter((r: any) => r.disposition_id === d.id); const executed = rows.filter((r: any) => r.event_type === 'executed').reduce((n: number, r: any) => n + Number(r.quantity), 0); const accepted = rows.filter((r: any) => r.event_type === 'qc_accepted').reduce((n: number, r: any) => n + Number(r.quantity), 0); const rejected = rows.filter((r: any) => r.event_type === 'qc_rejected').reduce((n: number, r: any) => n + Number(r.quantity), 0); const inspected = accepted + rejected; const workDraft = reworkDrafts[d.id] || { quantity: '', notes: '' }; const qualityDraft = qcDrafts[d.id] || { result: 'qc_accepted' as const, quantity: '', notes: '' }; return <div key={d.id} className="rounded-lg border border-violet-100 bg-white p-2"><div className="flex flex-wrap gap-3 text-[11px]"><span>{lang==='ar'?'مطلوب إعادة تشغيل':'Rework required'}: <b>{d.quantity}</b></span><span>{lang==='ar'?'تم التنفيذ':'Executed'}: <b>{executed}</b></span><span>{lang==='ar'?'مقبول جودة':'QC accepted'}: <b className="text-emerald-700">{accepted}</b></span><span>{lang==='ar'?'مرفوض جودة':'QC rejected'}: <b className="text-rose-700">{rejected}</b></span><span>{lang==='ar'?'بانتظار الفحص':'Awaiting QC'}: <b>{executed-inspected}</b></span></div>{rows.map((r: any) => <div key={r.id} className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500"><span>{r.event_type} — {r.quantity} — {r.notes}</span>{r.event_type === 'qc_accepted' && <div className="flex flex-wrap items-center gap-2"><span>{r.postedToGoodOutput ? <b className="text-emerald-700">{lang==='ar'?'رُحّل للإنتاج الجيد':'Posted to good output'}</b> : canApproveQc && <button disabled={busy} onClick={() => void postQcGoodOutput(r.id, allocation.id)} className="rounded bg-emerald-700 px-2 py-1 font-bold text-white disabled:opacity-40">{lang==='ar'?'ترحيل كإنتاج جيد':'Post as good output'}</button>}</span>{r.postedToGoodOutput && canApproveQc && <button disabled={busy} onClick={() => void loadAssignableSerials(r.id, allocation)} className="rounded bg-sky-700 px-2 py-1 font-bold text-white disabled:opacity-40">{lang==='ar'?'اختيار / ربط السيريالات':'Select / assign serials'}</button>}</div>}</div>)}{serialChoices[d.id] && <div className="mt-2 rounded-lg border border-sky-200 bg-sky-50 p-2"><div className="mb-2 flex flex-wrap justify-between gap-2 text-[11px]"><b>{lang==='ar'?'السيريالات المتاحة':'Available serials'}</b><span>{lang==='ar'?'المحدد':'Selected'}: {(serialSelections[d.id] || []).length} / {d.quantity} · {lang==='ar'?'مرتبط سابقًا':'Already linked'}: {(serialAssigned[d.id] || []).length}</span></div><div className="grid max-h-36 grid-cols-2 gap-1 overflow-auto md:grid-cols-4">{serialChoices[d.id].map((serial: any) => { const selected = (serialSelections[d.id] || []).includes(serial.id); return <label key={serial.id} className="flex items-center gap-1 rounded bg-white p-1 text-[10px]"><input type="checkbox" checked={selected} onChange={e => setSerialSelections(v => ({...v,[d.id]:e.target.checked ? [...(v[d.id] || []),serial.id] : (v[d.id] || []).filter(id => id !== serial.id)}))} />{serial.serial_number}</label>; })}{serialChoices[d.id].length===0 && <span className="col-span-full text-[10px] text-slate-500">{lang==='ar'?'لا توجد سيريالات متاحة غير مرتبطة':'No unassigned serials available'}</span>}</div><button disabled={busy || (serialAssigned[d.id] || []).length > 0 || (serialSelections[d.id] || []).length !== Number(d.quantity)} onClick={() => void assignSerials(d.id)} className="mt-2 rounded bg-sky-700 px-3 py-2 text-[11px] font-bold text-white disabled:opacity-40">{lang==='ar'?'تأكيد ربط السيريالات':'Confirm serial assignment'}</button><p className="mt-1 text-[10px] text-sky-900">{(serialAssigned[d.id] || []).length > 0 ? (lang==='ar'?'تم ربط السيريالات بالفعل لهذه العملية.':'Serials have already been assigned to this QC event.') : (lang==='ar'?'يجب أن يساوي عدد السيريالات المحددة كمية الجودة المقبولة. الربط نهائي وغير قابل للتكرار.':'Selected serial count must equal QC accepted quantity. Assignment is final and non-repeatable.')}</p></div>}{!readOnly && executed < Number(d.quantity) && <div className="mt-2 grid grid-cols-1 gap-2 md:grid-cols-3"><input className="rounded border p-2 text-xs" type="number" min="1" max={Number(d.quantity)-executed} placeholder={lang==='ar'?'كمية المنفذ':'Executed qty'} value={workDraft.quantity} onChange={e=>setReworkDrafts(v=>({...v,[d.id]:{...workDraft,quantity:e.target.value}}))}/><input className="rounded border p-2 text-xs" placeholder={lang==='ar'?'ملاحظات التنفيذ':'Execution notes'} value={workDraft.notes} onChange={e=>setReworkDrafts(v=>({...v,[d.id]:{...workDraft,notes:e.target.value}}))}/><button disabled={busy || !/^\d+$/.test(workDraft.quantity) || Number(workDraft.quantity)<=0 || Number(workDraft.quantity)>Number(d.quantity)-executed || workDraft.notes.trim().length<3} onClick={()=>void recordRework(d.id,allocation.id)} className="rounded bg-violet-700 p-2 text-xs font-bold text-white disabled:opacity-40">{lang==='ar'?'تسجيل التنفيذ':'Record execution'}</button></div>}{canApproveQc && executed>inspected && <div className="mt-2 grid grid-cols-1 gap-2 md:grid-cols-4"><select className="rounded border p-2 text-xs" value={qualityDraft.result} onChange={e=>setQcDrafts(v=>({...v,[d.id]:{...qualityDraft,result:e.target.value as any}}))}><option value="qc_accepted">{lang==='ar'?'مقبول جودة':'QC accepted'}</option><option value="qc_rejected">{lang==='ar'?'مرفوض جودة':'QC rejected'}</option></select><input className="rounded border p-2 text-xs" type="number" min="1" max={executed-inspected} placeholder={lang==='ar'?'كمية الفحص':'Inspected qty'} value={qualityDraft.quantity} onChange={e=>setQcDrafts(v=>({...v,[d.id]:{...qualityDraft,quantity:e.target.value}}))}/><input className="rounded border p-2 text-xs" placeholder={lang==='ar'?'ملاحظات الجودة':'QC notes'} value={qualityDraft.notes} onChange={e=>setQcDrafts(v=>({...v,[d.id]:{...qualityDraft,notes:e.target.value}}))}/><button disabled={busy || !/^\d+$/.test(qualityDraft.quantity) || Number(qualityDraft.quantity)<=0 || Number(qualityDraft.quantity)>executed-inspected || qualityDraft.notes.trim().length<3} onClick={()=>void recordQc(d.id,allocation.id)} className="rounded bg-emerald-700 p-2 text-xs font-bold text-white disabled:opacity-40">{lang==='ar'?'حفظ نتيجة الجودة':'Save QC result'}</button></div>}</div>; })}<p className="text-[10px] text-violet-800">{lang==='ar'?'بعد اعتماد الجودة يلزم ترحيل صريح للإنتاج الجيد؛ الترحيل مرة واحدة ولا ينشئ سيريالات.':'QC acceptance requires an explicit one-time good-output posting; no serials are created.'}</p></div>}
          <div className="overflow-x-auto"><table className="w-full text-right text-[11px]"><thead><tr className="border-b text-slate-500"><th className="p-2">{lang==='ar'?'المرحلة':'Stage'}</th><th className="p-2">{lang==='ar'?'الحدث':'Event'}</th><th className="p-2">{lang==='ar'?'الكمية':'Qty'}</th><th className="p-2">{lang==='ar'?'التاريخ':'Date'}</th><th className="p-2">{lang==='ar'?'ملاحظات':'Notes'}</th></tr></thead><tbody>{events.map((event:any) => <tr key={event.id} className="border-b last:border-0"><td className="p-2">{event.manufacturing_routing_steps?.operation_name_ar || event.routing_step_id.slice(0,8)}</td><td className="p-2">{lang==='ar'?(eventLabels[event.event_type]||event.event_type):event.event_type}</td><td className="p-2 font-bold">{event.quantity}</td><td className="p-2">{new Date(event.created_at).toLocaleString()}</td><td className="p-2">{event.notes}</td></tr>)}{events.length===0&&<tr><td colSpan={5} className="p-3 text-center text-slate-400">{lang==='ar'?'لا توجد أحداث مسجلة':'No events recorded'}</td></tr>}</tbody></table></div>
        </>}
      </div>;
    })}
  </section>;
}
