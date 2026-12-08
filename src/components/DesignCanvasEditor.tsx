import React, { useEffect, useMemo, useRef, useState } from 'react';

type Layout2D = { x_mm: number; y_mm: number; width_mm: number; length_mm: number; color: string };
type Props = {
  layers: any[];
  version: any;
  canEdit: boolean;
  lang: 'ar' | 'en';
  onSave: (layer: any, layout: Layout2D) => Promise<void>;
};
const palette = ['#d1fae5', '#bfdbfe', '#fde68a', '#fecaca', '#e9d5ff', '#cbd5e1', '#fed7aa'];
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export default function DesignCanvasEditor({ layers, version, canEdit, lang, onSave }: Props) {
  const ar = lang === 'ar';
  const width = Number(version?.canvas_width_mm) || 0;
  const length = Number(version?.canvas_length_mm) || 0;
  const height = Number(version?.canvas_height_mm) || 0;
  const canvasReady = width > 0 && length > 0;
  const [selectedId, setSelectedId] = useState('');
  const [layouts, setLayouts] = useState<Record<string, Layout2D>>({});
  const [history, setHistory] = useState<Record<string, Layout2D>[]>([{}]);
  const [historyIndex, setHistoryIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [drag, setDrag] = useState<any>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    const next: Record<string, Layout2D> = {};
    for (const layer of layers) {
      const saved = layer.layer_payload?.editor2d;
      if (saved && [saved.x_mm, saved.y_mm, saved.width_mm, saved.length_mm].every((v: any) => Number.isFinite(Number(v))) && Number(saved.width_mm) > 0 && Number(saved.length_mm) > 0) {
        next[layer.id] = { x_mm: Number(saved.x_mm), y_mm: Number(saved.y_mm), width_mm: Number(saved.width_mm), length_mm: Number(saved.length_mm), color: String(saved.color || palette[(Number(layer.display_order) - 1) % palette.length]) };
      }
    }
    setLayouts(next);
    setHistory([next]);
    setHistoryIndex(0);
    setSelectedId(current => layers.some(layer => layer.id === current) ? current : (layers[0]?.id || ''));
  }, [layers]);

  const selected = layers.find(layer => layer.id === selectedId) || null;
  const current = selected ? layouts[selected.id] : undefined;
  const [draft, setDraft] = useState<Layout2D>({ x_mm: 0, y_mm: 0, width_mm: 0, length_mm: 0, color: palette[0] });
  useEffect(() => {
    setDraft(current ? { ...current } : { x_mm: 0, y_mm: 0, width_mm: 0, length_mm: 0, color: palette[0] });
  }, [selectedId, current?.x_mm, current?.y_mm, current?.width_mm, current?.length_mm, current?.color]);

  const commit = (next: Record<string, Layout2D>) => {
    setLayouts(next);
    const nextHistory = history.slice(0, historyIndex + 1).concat([{ ...next }]);
    setHistory(nextHistory);
    setHistoryIndex(nextHistory.length - 1);
    setMessage('');
  };
  const updateDraft = (field: keyof Layout2D, value: string) => setDraft(prev => ({ ...prev, [field]: field === 'color' ? value : (value === '' ? 0 : Number(value)) }));
  const applyDraft = () => {
    if (!selected || !canvasReady) return;
    if (![draft.x_mm, draft.y_mm, draft.width_mm, draft.length_mm].every(Number.isFinite) || draft.x_mm < 0 || draft.y_mm < 0 || draft.width_mm <= 0 || draft.length_mm <= 0 || draft.x_mm + draft.width_mm > width || draft.y_mm + draft.length_mm > length) {
      setMessage(ar ? 'تحقق من الإحداثيات والأبعاد؛ يجب أن تبقى الطبقة داخل مساحة التصميم.' : 'Check coordinates and dimensions; the layer must remain inside the design canvas.');
      return;
    }
    commit({ ...layouts, [selected.id]: { ...draft } });
  };
  const undo = () => { if (historyIndex <= 0) return; const nextIndex = historyIndex - 1; setHistoryIndex(nextIndex); setLayouts(history[nextIndex]); };
  const redo = () => { if (historyIndex >= history.length - 1) return; const nextIndex = historyIndex + 1; setHistoryIndex(nextIndex); setLayouts(history[nextIndex]); };
  const beginDrag = (event: React.PointerEvent<SVGRectElement>, layer: any) => {
    if (!canEdit || !canvasReady || !layouts[layer.id]) return;
    event.preventDefault();
    event.stopPropagation();
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    setSelectedId(layer.id);
    setDrag({ id: layer.id, clientX: event.clientX, clientY: event.clientY, start: layouts[layer.id], rect });
  };
  const moveDrag = (event: React.PointerEvent<SVGSVGElement>) => {
    if (!drag || !svgRef.current) return;
    const deltaX = ((event.clientX - drag.clientX) / drag.rect.width) * 1000;
    const deltaY = ((event.clientY - drag.clientY) / drag.rect.height) * 500;
    const x = clamp(drag.start.x_mm + (deltaX / 1000) * width, 0, Math.max(0, width - drag.start.width_mm));
    const y = clamp(drag.start.y_mm + (deltaY / 500) * length, 0, Math.max(0, length - drag.start.length_mm));
    setLayouts(prev => ({ ...prev, [drag.id]: { ...drag.start, x_mm: x, y_mm: y } }));
  };
  const endDrag = () => {
    if (!drag) return;
    setLayouts(currentLayouts => {
      const next = { ...currentLayouts };
      const nextHistory = history.slice(0, historyIndex + 1).concat([next]);
      setHistory(nextHistory);
      setHistoryIndex(nextHistory.length - 1);
      return next;
    });
    setDrag(null);
  };
  const saveSelected = async () => {
    if (!selected || !layouts[selected.id]) return;
    setBusy(true); setMessage('');
    try { await onSave(selected, layouts[selected.id]); setMessage(ar ? 'تم حفظ موضع وأبعاد الطبقة في مسودة التصميم.' : 'Layer layout saved to the design draft.'); }
    catch (error: any) { setMessage(error?.message || (ar ? 'تعذر حفظ الطبقة.' : 'Could not save layer layout.')); }
    finally { setBusy(false); }
  };

  const placedCount = Object.keys(layouts).length;
  const thicknessComplete = layers.length > 0 && layers.every(layer => Number(layer.thickness_mm) > 0);
  const totalThickness = useMemo(() => layers.reduce((sum, layer) => sum + (Number(layer.thickness_mm) || 0), 0), [layers]);
  const canShow3d = canvasReady && height > 0 && thicknessComplete;
  const sceneLayers = useMemo(() => layers.map((layer, index) => ({ layer, index, z: layers.slice(0, index).reduce((sum, prior) => sum + Number(prior.thickness_mm || 0), 0) })), [layers]);

  if (!layers.length) return <div className="rounded-xl border border-dashed p-4 text-xs text-slate-500">{ar ? 'أضف طبقات التصميم أولًا لتفعيل محرر 2D والمعاينة التجميعية.' : 'Add design layers first to enable the 2D editor and stack preview.'}</div>;

  return <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-3" dir={ar ? 'rtl' : 'ltr'}>
    <div className="flex flex-wrap items-center justify-between gap-2"><div><b className="text-xs text-slate-900">{ar ? 'محرر CAD ثنائي الأبعاد ومعاينة طبقات' : '2D CAD layout editor & layer preview'}</b><p className="mt-1 text-[10px] text-slate-500">{ar ? `المساحة المصدرية: ${width || '—'} × ${length || '—'} مم · طبقات موضوعة: ${placedCount}/${layers.length}` : `Source canvas: ${width || '—'} × ${length || '—'} mm · placed layers: ${placedCount}/${layers.length}`}</p></div><div className="flex gap-1"><button type="button" onClick={undo} disabled={!canEdit || historyIndex <= 0} className="rounded-lg border bg-white px-2 py-1 text-[10px] disabled:opacity-40">{ar ? 'تراجع' : 'Undo'}</button><button type="button" onClick={redo} disabled={!canEdit || historyIndex >= history.length - 1} className="rounded-lg border bg-white px-2 py-1 text-[10px] disabled:opacity-40">{ar ? 'إعادة' : 'Redo'}</button></div></div>
    {!canvasReady && <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-[11px] text-amber-900">{ar ? 'أبعاد لوحة CAD غير مكتملة. أدخل العرض والطول المعتمدين في بيانات إصدار التصميم؛ لا يتم افتراض أبعاد للمرتبة.' : 'CAD canvas dimensions are missing. Enter source-confirmed width and length on the design version; no mattress dimensions are inferred.'}</div>}
    <div className="grid gap-3 xl:grid-cols-[1.2fr_0.8fr]">
      <div className="space-y-2">
        <div className="overflow-hidden rounded-xl border bg-white p-2">
          <svg ref={svgRef} viewBox="0 0 1000 500" className="h-[320px] w-full touch-none" onPointerMove={moveDrag} onPointerUp={endDrag} onPointerLeave={endDrag}>
            <rect x="0" y="0" width="1000" height="500" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="2" />
            {Array.from({ length: 11 }, (_, i) => <g key={i}><line x1={i * 100} y1="0" x2={i * 100} y2="500" stroke="#e2e8f0" strokeWidth="1"/><line x1="0" y1={i * 50} x2="1000" y2={i * 50} stroke="#e2e8f0" strokeWidth="1"/></g>)}
            {canvasReady && layers.map(layer => {
              const layout = layouts[layer.id];
              if (!layout) return null;
              const x = layout.x_mm / width * 1000; const y = layout.y_mm / length * 500;
              const w = layout.width_mm / width * 1000; const h = layout.length_mm / length * 500;
              return <g key={layer.id}><rect x={x} y={y} width={w} height={h} rx="4" fill={layout.color} fillOpacity="0.75" stroke={selectedId === layer.id ? '#047857' : '#475569'} strokeWidth={selectedId === layer.id ? 4 : 1.5} onPointerDown={event => beginDrag(event, layer)} style={{ cursor: canEdit ? 'move' : 'default' }}/><text x={x + 8} y={y + 20} fontSize="15" fill="#0f172a" pointerEvents="none">{layer.layer_name_ar}</text><text x={x + 8} y={y + 38} fontSize="11" fill="#334155" pointerEvents="none">{Math.round(layout.width_mm)} × {Math.round(layout.length_mm)} mm</text></g>;
            })}
            {!canvasReady && <text x="500" y="250" textAnchor="middle" fill="#92400e" fontSize="22">{ar ? 'أدخل أبعادًا معتمدة لتفعيل الرسم' : 'Enter confirmed dimensions to enable layout'}</text>}
          </svg>
        </div>
        <div className="flex flex-wrap gap-2">{layers.map(layer => <button key={layer.id} type="button" onClick={() => setSelectedId(layer.id)} className={`rounded-lg border px-2 py-1 text-[10px] ${selectedId === layer.id ? 'border-emerald-600 bg-emerald-50 text-emerald-900' : 'bg-white text-slate-600'}`}>{layer.display_order}. {layer.layer_name_ar}</button>)}</div>
      </div>
      <div className="space-y-2 rounded-xl border bg-white p-3">
        <b className="text-xs">{ar ? 'خصائص الطبقة المحددة' : 'Selected layer properties'}</b>
        {selected ? <>
          <div className="text-[11px] text-slate-600">{selected.layer_name_ar} · {selected.layer_type} · {selected.face_scope || '—'}</div>
          <div className="grid grid-cols-2 gap-2">{([
            ['x_mm', ar ? 'X مم' : 'X mm'], ['y_mm', ar ? 'Y مم' : 'Y mm'], ['width_mm', ar ? 'العرض مم' : 'Width mm'], ['length_mm', ar ? 'الطول مم' : 'Length mm']
          ] as [keyof Layout2D, string][]).map(([key, label]) => <label key={key} className="text-[10px] text-slate-500">{label}<input type="number" min="0" step="0.1" disabled={!canEdit || !canvasReady} value={draft[key]} onChange={event => updateDraft(key, event.target.value)} className="mt-1 w-full rounded-lg border p-2 text-xs text-slate-800"/></label>)}</div>
          <label className="block text-[10px] text-slate-500">{ar ? 'لون العرض' : 'Display color'}<select disabled={!canEdit} value={draft.color} onChange={event => updateDraft('color', event.target.value)} className="mt-1 w-full rounded-lg border p-2 text-xs">{palette.map(color => <option key={color} value={color}>{color}</option>)}</select></label>
          <button type="button" onClick={applyDraft} disabled={!canEdit || !canvasReady} className="w-full rounded-lg bg-slate-800 p-2 text-[11px] font-bold text-white disabled:opacity-40">{ar ? 'تطبيق موضع وأبعاد الطبقة' : 'Apply layer position & size'}</button>
          <button type="button" onClick={() => void saveSelected()} disabled={!canEdit || !layouts[selected.id] || busy} className="w-full rounded-lg bg-emerald-700 p-2 text-[11px] font-bold text-white disabled:opacity-40">{busy ? (ar ? 'جارٍ الحفظ...' : 'Saving...') : (ar ? 'حفظ التغييرات في المسودة' : 'Save changes to draft')}</button>
        </> : <div className="text-xs text-slate-500">{ar ? 'اختر طبقة.' : 'Select a layer.'}</div>}
        {message && <div className="rounded-lg bg-slate-50 p-2 text-[10px] text-slate-700">{message}</div>}
      </div>
    </div>
    <div className="rounded-xl border bg-white p-3 space-y-2">
      <div className="flex items-center justify-between gap-2"><b className="text-xs">{ar ? 'معاينة تجميعية شبه ثلاثية الأبعاد' : 'Schematic 3D stack preview'}</b><span className="text-[10px] text-slate-500">{canShow3d ? `${totalThickness.toFixed(2)} mm` : (ar ? 'بيانات غير مكتملة' : 'Incomplete data')}</span></div>
      {canShow3d ? <svg viewBox="0 0 760 230" className="h-52 w-full"><g transform="translate(150,25)">{sceneLayers.slice().reverse().map(({layer,z}:any,index:number)=>{const localZ = (totalThickness-z-Number(layer.thickness_mm))*1.8;const depth = Number(layer.thickness_mm)*1.8;const fill=layouts[layer.id]?.color||palette[index%palette.length];const topY=localZ;return <g key={layer.id}><polygon points={`0,${topY+50} 390,${topY+50} 455,${topY+15} 65,${topY+15}`} fill={fill} stroke="#334155" strokeWidth="1.2"/><polygon points={`390,${topY+50} 455,${topY+15} 455,${topY+15+depth} 390,${topY+50+depth}`} fill="#64748b" fillOpacity="0.55" stroke="#334155" strokeWidth="1"/><polygon points={`0,${topY+50} 390,${topY+50} 390,${topY+50+depth} 0,${topY+50+depth}`} fill="#94a3b8" fillOpacity="0.35" stroke="#334155" strokeWidth="1"/><text x="470" y={topY+38} fontSize="12" fill="#334155">{layer.layer_name_ar} ({layer.thickness_mm} mm)</text></g>;})}</g></svg> : <div className="rounded-lg bg-amber-50 p-3 text-[11px] leading-5 text-amber-900">{ar ? 'المعاينة التجميعية لا تظهر قبل إدخال العرض والطول والارتفاع، وتسجيل سُمك موجب لكل طبقة. هذا عرض تخطيطي للطبقات وليس نموذج CAD ثلاثي الأبعاد قابلًا للتصنيع.' : 'The stack preview requires width, length, height, and a positive thickness for every layer. This is a schematic layer view, not a manufacturing-ready 3D CAD model.'}</div>}
    </div>
  </div>;
}
