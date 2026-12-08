import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, Database, RefreshCw, Search } from 'lucide-react';
import { Language } from '../utils/translations.ts';
import { manufacturingEngineeringApi } from '../api/manufacturingEngineeringApi.ts';

interface Props { lang: Language; currentRole: string; }
type Dataset = 'raw_materials' | 'bom_components' | 'operating_times' | 'model_review' | 'construction_sections';
const datasets: { id: Dataset; ar: string; en: string }[] = [
  { id: 'raw_materials', ar: 'الخامات', en: 'Raw materials' },
  { id: 'bom_components', ar: 'مكونات BOM', en: 'BOM components' },
  { id: 'operating_times', ar: 'أزمنة التشغيل', en: 'Operating times' },
  { id: 'model_review', ar: 'مراجعة الموديلات', en: 'Model review' },
  { id: 'construction_sections', ar: 'تركيب الطبقات', en: 'Construction layers' }
];
const inputClass = 'w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs text-slate-800 outline-none focus:border-emerald-500';
const cardClass = 'rounded-2xl border border-slate-200 bg-white p-4 shadow-sm';
const roleAllowed = (role: string) => ['Administrator', 'Production Manager'].includes(role);
const safe = (value: any) => value === null || value === undefined || value === '' ? '—' : String(value);

export default function SourceDataQualityPanel({ lang, currentRole }: Props) {
  const ar = lang === 'ar';
  const [dataset, setDataset] = useState<Dataset>('raw_materials');
  const [filter, setFilter] = useState('review');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [summary, setSummary] = useState<any>(null);
  const [rows, setRows] = useState<any[]>([]);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const limit = 25;
  const canRead = roleAllowed(currentRole);

  const load = useCallback(async () => {
    if (!canRead) return;
    setLoading(true); setError('');
    try {
      const [nextSummary, nextRows] = await Promise.all([
        manufacturingEngineeringApi.getSourceQualitySummary(),
        dataset === 'bom_components' && filter === 'mapped_candidates'
          ? manufacturingEngineeringApi.getBomMappingCandidates({ search, limit, offset })
          : manufacturingEngineeringApi.getSourceQualityRows({ dataset, filter, search, limit, offset })
      ]);
      setSummary(nextSummary); setRows(nextRows);
    } catch (e: any) {
      setError(e?.message || (ar ? 'تعذر قراءة بيانات المراجعة من مخطط المصدر.' : 'Could not read source review data.'));
      setRows([]);
    } finally { setLoading(false); }
  }, [ar, canRead, dataset, filter, search, offset]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { setOffset(0); }, [dataset, filter, search]);

  const filters = useMemo(() => {
    const common = [{ id: 'review', ar: 'يحتاج مراجعة', en: 'Needs review' }, { id: 'all', ar: 'الكل', en: 'All rows' }];
    if (dataset === 'raw_materials') return [...common, { id: 'missing_arabic', ar: 'اسم عربي ناقص', en: 'Missing Arabic name' }, { id: 'duplicates', ar: 'أكواد قديمة مكررة', en: 'Duplicate old codes' }];
    if (dataset === 'bom_components') return [...common, { id: 'mapped_candidates', ar: 'مرشح SAP فريد — غير معتمد', en: 'Unique SAP candidates — not approved' }, { id: 'unmapped', ar: 'بلا مرشح SAP', en: 'No SAP candidate' }];
    if (dataset === 'operating_times') return [{ id: 'unmapped', ar: 'صف بلا اسم / غير مرتبط', en: 'Unmapped unnamed rows' }, { id: 'all', ar: 'الكل بما فيه الإجمالي', en: 'All rows incl. aggregate' }];
    if (dataset === 'model_review') return [...common, { id: 'bom_open', ar: 'BOM مفتوح', en: 'BOM open' }, { id: 'routing_open', ar: 'Routing مفتوح', en: 'Routing open' }];
    return common;
  }, [dataset]);

  const columns = useMemo(() => {
    if (dataset === 'raw_materials') return [
      ['source_row', ar ? 'صف المصدر' : 'Source row'], ['sap_material_code', ar ? 'كود SAP' : 'SAP code'], ['old_material_code', ar ? 'الكود القديم' : 'Old code'], ['source_english_description', ar ? 'الوصف الإنجليزي' : 'English description'], ['arabic_description_candidate', ar ? 'الاسم العربي المرشح' : 'Arabic candidate'], ['arabic_name_mapping_status', ar ? 'حالة الربط' : 'Mapping'], ['old_code_duplicate_flag', ar ? 'تكرار الكود' : 'Duplicate']
    ];
    if (dataset === 'bom_components') return [
      ['source_model_title', ar ? 'الموديل بالمصدر' : 'Source model'], ['source_sheet', ar ? 'الورقة' : 'Sheet'], ['source_row', ar ? 'صف المصدر' : 'Source row'], ['source_component_code', ar ? 'كود المكوّن' : 'Component code'], ['source_component_description', ar ? 'وصف المكوّن' : 'Description'], ['source_quantity', ar ? 'الكمية' : 'Qty'], ['source_uom', ar ? 'الوحدة' : 'UOM'], ['sap_material_candidate', ar ? 'مرشح SAP' : 'SAP candidate'], ['mapping_status', ar ? 'حالة الربط' : 'Mapping']
    ];
    if (dataset === 'operating_times') return [
      ['source_row', ar ? 'صف المصدر' : 'Source row'], ['source_item_name', ar ? 'الصنف' : 'Item'], ['total_production', ar ? 'الإنتاج الكلي' : 'Total production'], ['minutes_per_mattress', ar ? 'دقيقة/مرتبة' : 'Minutes/mattress'], ['mapping_status', ar ? 'حالة الربط' : 'Mapping']
    ];
    if (dataset === 'model_review') return [
      ['source_model_name', ar ? 'الموديل' : 'Model'], ['source_product_type', ar ? 'الفئة' : 'Product type'], ['bom_material_review_status', 'BOM'], ['routing_review_status', 'Routing'], ['owner_review_status', ar ? 'مراجعة المالك' : 'Owner review'], ['production_approval_text', ar ? 'نص الاعتماد بالمصدر' : 'Source approval'], ['source_height_cm', ar ? 'الارتفاع سم' : 'Height cm']
    ];
    return [
      ['source_model_name', ar ? 'الموديل' : 'Model'], ['source_sequence', ar ? 'ترتيب الطبقة' : 'Sequence'], ['source_description', ar ? 'وصف التركيب' : 'Construction description'], ['detail_descriptions', ar ? 'تفاصيل المصدر' : 'Source details']
    ];
  }, [ar, dataset]);

  const summaryCards = [
    { key: 'raw_materials', title: ar ? 'الخامات' : 'Materials', total: summary?.raw_materials?.total, issue: summary?.raw_materials ? Number(summary.raw_materials.missing_arabic || 0) + Number(summary.raw_materials.duplicate_old_codes || 0) : null, detail: ar ? `اسم عربي ناقص: ${safe(summary?.raw_materials?.missing_arabic)} · تكرار: ${safe(summary?.raw_materials?.duplicate_old_codes)}` : `Missing Arabic: ${safe(summary?.raw_materials?.missing_arabic)} · Duplicates: ${safe(summary?.raw_materials?.duplicate_old_codes)}` },
    { key: 'bom_components', title: ar ? 'مكونات BOM' : 'BOM components', total: summary?.bom_components?.total, issue: summary?.bom_components?.needs_review, detail: ar ? `مرشح SAP فريد غير معتمد: ${safe(summary?.bom_components?.unique_sap_candidate)} · يحتاج ربطًا: ${safe(summary?.bom_components?.needs_review)} · موديلات: ${safe(summary?.bom_components?.models)}` : `Unique SAP candidates (unapproved): ${safe(summary?.bom_components?.unique_sap_candidate)} · Needs mapping: ${safe(summary?.bom_components?.needs_review)} · Models: ${safe(summary?.bom_components?.models)}` },
    { key: 'operating_times', title: ar ? 'أزمنة التشغيل' : 'Operating times', total: summary?.operating_times?.total, issue: summary?.operating_times?.unmapped_rows, detail: ar ? `صف بلا اسم: ${safe(summary?.operating_times?.unmapped_rows)} · صف إجمالي: ${safe(summary?.operating_times?.aggregate_rows)}` : `Unnamed: ${safe(summary?.operating_times?.unmapped_rows)} · Aggregate: ${safe(summary?.operating_times?.aggregate_rows)}` },
    { key: 'model_review', title: ar ? 'مراجعة الموديلات' : 'Model review', total: summary?.model_review?.total, issue: summary?.model_review ? Number(summary.model_review.bom_open || 0) + Number(summary.model_review.routing_open || 0) : null, detail: ar ? `BOM مفتوح: ${safe(summary?.model_review?.bom_open)} · Routing مفتوح: ${safe(summary?.model_review?.routing_open)}` : `BOM open: ${safe(summary?.model_review?.bom_open)} · Routing open: ${safe(summary?.model_review?.routing_open)}` },
    { key: 'construction_sections', title: ar ? 'تركيب الطبقات' : 'Construction', total: summary?.construction_sections?.total, issue: null, detail: ar ? `عدد الموديلات: ${safe(summary?.construction_sections?.models)}` : `Models: ${safe(summary?.construction_sections?.models)}` }
  ];

  if (!canRead) return <div className={`${cardClass} text-xs leading-6 text-slate-600`}>{ar ? 'الوصول إلى مراجعة المصادر يقتصر على Administrator وProduction Manager.' : 'Source review is restricted to Administrator and Production Manager.'}</div>;

  return <section className="space-y-4" dir={ar ? 'rtl' : 'ltr'}>
    <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs leading-6 text-amber-950">
      <div className="flex items-center gap-2 font-black"><AlertTriangle className="h-4 w-4" />{ar ? 'مراجعة مصدر فقط — لا يتم تعديل البيانات التشغيلية' : 'Source review only — operational data is not modified'}</div>
      <p className="mt-1">{ar ? 'تعرض هذه الشاشة بيانات ملفات المصنع الموجودة في المخطط الخاص sleepee_import_staging. المرشح الفريد لـSAP يعني تطابقًا آليًا وفق خرائط المصدر فقط، ولا يعني اعتمادًا هندسيًا أو ترحيلًا إلى Material Master أو BOM أو Routing. لا يُرحّل أي صف إلى التشغيل قبل مراجعة واعتماد صريحين.' : 'This panel reads source workbook rows from private sleepee_import_staging. A unique SAP candidate is only a source-map match, not engineering approval or a promotion into Material Master, BOM or Routing. No row is promoted without explicit review and approval.'}</p>
    </div>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
      {summaryCards.map((card) => <button key={card.key} type="button" onClick={() => { setDataset(card.key as Dataset); setFilter(card.key === 'operating_times' ? 'unmapped' : 'review'); }} className={`${cardClass} text-start transition hover:border-emerald-300`}><div className="flex items-center justify-between gap-2"><span className="text-xs font-black text-slate-800">{card.title}</span><Database className="h-4 w-4 text-emerald-700" /></div><div className="mt-2 text-2xl font-black text-slate-900">{safe(card.total)}</div><div className="mt-1 text-[10px] leading-5 text-slate-500">{card.detail}</div>{card.issue !== null && <div className="mt-2 text-[10px] font-bold text-amber-700">{ar ? 'مؤشرات مراجعة' : 'Review indicators'}: {safe(card.issue)}</div>}</button>)}
    </div>
    {error && <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs leading-5 text-rose-800">{error}</div>}
    <div className={`${cardClass} space-y-3`}>
      <div className="flex flex-wrap items-center gap-2"><select value={dataset} onChange={e => { const next = e.target.value as Dataset; setDataset(next); setFilter(next === 'operating_times' ? 'unmapped' : 'review'); }} className={`${inputClass} max-w-[220px]`}>{datasets.map(d => <option key={d.id} value={d.id}>{ar ? d.ar : d.en}</option>)}</select><select value={filter} onChange={e => setFilter(e.target.value)} className={`${inputClass} max-w-[200px]`}>{filters.map(f => <option key={f.id} value={f.id}>{ar ? f.ar : f.en}</option>)}</select><div className="flex min-w-[220px] flex-1 gap-2"><input value={searchInput} onChange={e => setSearchInput(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { setOffset(0); setSearch(searchInput.trim()); } }} className={inputClass} placeholder={ar ? 'بحث بالكود أو الوصف أو الموديل' : 'Search code, description or model'} /><button type="button" onClick={() => { setOffset(0); setSearch(searchInput.trim()); }} className="rounded-xl bg-slate-900 px-3 text-white"><Search className="h-4 w-4" /></button></div><button type="button" onClick={() => void load()} disabled={loading} className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600"><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /></button></div>
      <div className="overflow-x-auto rounded-xl border border-slate-200"><table className="min-w-full border-collapse text-start text-[11px]"><thead className="bg-slate-50 text-slate-600"><tr>{columns.map(([key,label]) => <th key={key} className="whitespace-nowrap border-b border-slate-200 px-3 py-3 font-black">{label}</th>)}</tr></thead><tbody>{rows.map((row,i)=><tr key={`${row.id ?? row.sap_material_code ?? row.source_row ?? i}`} className="border-b border-slate-100 align-top last:border-0">{columns.map(([key])=><td key={key} className="max-w-[320px] whitespace-pre-wrap px-3 py-3 text-slate-700">{key === 'old_code_duplicate_flag' ? (row[key] ? (ar?'نعم':'Yes') : (ar?'لا':'No')) : safe(row[key])}</td>)}</tr>)}{!rows.length && <tr><td colSpan={columns.length} className="px-4 py-10 text-center text-xs text-slate-500">{loading ? (ar?'جارٍ التحميل…':'Loading…') : (ar?'لا توجد صفوف مطابقة لهذا الفلتر.':'No rows match this filter.')}</td></tr>}</tbody></table></div>
      <div className="flex items-center justify-between"><span className="text-[10px] text-slate-500">{ar ? `عرض ${rows.length} صفًا · الصفحة ${Math.floor(offset / limit) + 1}` : `Showing ${rows.length} rows · page ${Math.floor(offset / limit) + 1}`}</span><div className="flex gap-2"><button type="button" disabled={offset === 0 || loading} onClick={() => setOffset(Math.max(0, offset-limit))} className="rounded-lg border px-3 py-2 text-xs disabled:opacity-40"><ChevronRight className="h-4 w-4" /></button><button type="button" disabled={rows.length < limit || loading} onClick={() => setOffset(offset+limit)} className="rounded-lg border px-3 py-2 text-xs disabled:opacity-40"><ChevronLeft className="h-4 w-4" /></button></div></div>
    </div>
    <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-[11px] leading-5 text-emerald-900"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /><span>{ar ? 'المؤشرات للفرز والمراجعة وليست اعتمادًا فنيًا. لا يتم قبول BOM أو زمن أو وصف خامة أو كود SAP لمجرد ظهوره هنا.' : 'Indicators support triage only, not engineering approval. A BOM, time, material description or SAP code is not accepted merely because it appears here.'}</span></div>
  </section>;
}
