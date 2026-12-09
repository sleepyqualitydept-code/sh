/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { 
  FileBarChart2, 
  Download, 
  Filter, 
  Layers, 
  Activity, 
  CheckCircle2, 
  PhoneCall, 
  TrendingUp,
  Sliders,
  RefreshCw,
  Printer,
  ShieldCheck
} from 'lucide-react';
import { Language, translations } from '../utils/translations.ts';
import { downloadXlsx } from '../utils/xlsxExport.js';
import { printJobsApi, PrintJob } from '../api/printJobsApi.ts';
import { 
  Brand, 
  ProductModel, 
  Serial, 
  ServiceCase, 
  ProductionOrder,
  ReplacementCase
} from '../utils/store.ts';

interface ReportsViewProps {
  orders: ProductionOrder[];
  serials: Serial[];
  cases: ServiceCase[];
  replacements: ReplacementCase[];
  currentRole: string;
  brands: Brand[];
  models: ProductModel[];
  lang: Language;
}

export default function ReportsView({
  orders,
  serials,
  cases,
  replacements,
  currentRole,
  brands,
  models,
  lang
}: ReportsViewProps) {
  const t = translations[lang];
  const navigate = useNavigate();
  const location = useLocation();

  const currentSubTab = location.pathname.split('/')[2] || 'production';

  // Filters state
  const [selectedBrandFilter, setSelectedBrandFilter] = useState<string>('all');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>('all');
  const [printJobs, setPrintJobs] = useState<PrintJob[]>([]);
  const [printJobsLoading, setPrintJobsLoading] = useState(false);
  const [printJobsError, setPrintJobsError] = useState('');

  const reportTabRoles: Record<string, string[]> = {
    production: ['Administrator', 'Production Manager'],
    warranty: ['Administrator', 'Customer Service User', 'Warranty Manager', 'Read Only User'],
    service: ['Administrator', 'Customer Service User', 'Warranty Manager'],
    replacement: ['Administrator', 'Customer Service User'],
    printing: ['Administrator', 'Production Manager', 'Printing Operator', 'Customer Service User', 'Warranty Manager', 'Read Only User'],
    management: ['Administrator', 'Production Manager']
  };
  const isCurrentTabAllowed = (reportTabRoles[currentSubTab] || []).includes(currentRole);
  const reportTabs = [
    { id: 'production', label: lang === 'ar' ? 'الإنتاج' : 'Production', icon: Layers },
    { id: 'warranty', label: lang === 'ar' ? 'الضمان' : 'Warranty', icon: ShieldCheck },
    { id: 'service', label: lang === 'ar' ? 'الخدمة' : 'Service', icon: PhoneCall },
    { id: 'replacement', label: lang === 'ar' ? 'الاستبدال' : 'Replacement', icon: RefreshCw },
    { id: 'printing', label: lang === 'ar' ? 'الطباعة' : 'Printing', icon: Printer },
    { id: 'management', label: lang === 'ar' ? 'الإدارة' : 'Management', icon: TrendingUp }
  ].filter((tab) => (reportTabRoles[tab.id] || []).includes(currentRole));

  useEffect(() => {
    let active = true;
    if (currentSubTab !== 'printing' || !isCurrentTabAllowed) return () => { active = false; };
    setPrintJobsLoading(true);
    setPrintJobsError('');
    printJobsApi.getAll()
      .then((rows) => { if (active) setPrintJobs(rows); })
      .catch((error) => {
        console.error('[REPORTS] Print job export load failed.', error);
        if (active) setPrintJobsError(error instanceof Error ? error.message : (lang === 'ar' ? 'تعذر تحميل مهام الطباعة.' : 'Could not load print jobs.'));
      })
      .finally(() => { if (active) setPrintJobsLoading(false); });
    return () => { active = false; };
  }, [currentSubTab, currentRole, lang, isCurrentTabAllowed]);

  // Filtered lists
  const filteredOrders = orders.filter(o => {
    const lines = Array.isArray(o.production_order_lines) ? o.production_order_lines : [];
    const matchBrand = selectedBrandFilter === 'all' || o.brandId === selectedBrandFilter || lines.some((line: any) => line.brand_id === selectedBrandFilter);
    const matchCat = selectedCategoryFilter === 'all' || o.category === selectedCategoryFilter || lines.some((line: any) => models.find((model) => model.id === line.model_id)?.category === selectedCategoryFilter);
    return matchBrand && matchCat;
  });

  const filteredSerials = serials.filter(s => {
    const matchBrand = selectedBrandFilter === 'all' || s.brandId === selectedBrandFilter;
    const matchCat = selectedCategoryFilter === 'all' || s.category === selectedCategoryFilter;
    return matchBrand && matchCat;
  });

  const filteredCases = cases.filter((item) => {
    const relatedSerial = serials.find((serial) => serial.id === item.serialId || serial.serialNumber === item.serialId);
    const matchBrand = selectedBrandFilter === 'all' || (!!relatedSerial && relatedSerial.brandId === selectedBrandFilter);
    const matchCat = selectedCategoryFilter === 'all' || (!!relatedSerial && relatedSerial.category === selectedCategoryFilter);
    return matchBrand && matchCat;
  });

  const filteredReplacements = replacements.filter((replacement) => {
    const original = serials.find((serial) => serial.id === replacement.originalSerialId || serial.id === replacement.serial_id);
    const matchBrand = selectedBrandFilter === 'all' || (!!original && original.brandId === selectedBrandFilter);
    const matchCat = selectedCategoryFilter === 'all' || (!!original && original.category === selectedCategoryFilter);
    return matchBrand && matchCat;
  });

  const filteredPrintJobs = printJobs.filter((job) => {
    if (selectedBrandFilter === 'all' && selectedCategoryFilter === 'all') return true;
    const batch = job.production_batches || {};
    const batchLines = Array.isArray(batch.production_batch_lines) ? batch.production_batch_lines : [];
    const orderLines = Array.isArray(batch.production_orders?.production_order_lines) ? batch.production_orders.production_order_lines : [];
    const linkedLines = [...batchLines.map((line: any) => line.production_order_lines).filter(Boolean), ...orderLines];
    return linkedLines.some((line: any) =>
      (selectedBrandFilter === 'all' || line.brand_id === selectedBrandFilter) &&
      (selectedCategoryFilter === 'all' || models.find((model) => model.id === line.model_id)?.category === selectedCategoryFilter)
    );
  });

  // Export helper: role-gated reports in CSV, real OOXML XLSX or JSON.
  const triggerReportDownload = (dataType: 'production' | 'warranty' | 'cs' | 'replacement' | 'printing', format: 'csv' | 'xlsx' | 'json' = 'csv') => {
    const permissionKey = dataType === 'cs' ? 'service' : dataType;
    if (!reportTabRoles[permissionKey]?.includes(currentRole)) return;
    let headers: string[] = [];
    let rows: string[][] = [];
    let filename = '';

    if (dataType === 'production') {
      filename = `sleepee-production-orders-${new Date().getFullYear()}.${format}`;
      headers = ['Order ID', 'Type', 'Category', 'Brand', 'Model', 'Size', 'Qty', 'Status', 'Date'];
      rows = filteredOrders.flatMap((o: any) => {
        const lines = Array.isArray(o.production_order_lines) ? o.production_order_lines : [];
        const date = o.created_at || o.createdAt;
        if (lines.length === 0) {
          return [[o.order_number || o.orderNumber || o.id, '', '', '', '', '', '', o.status || '', date ? new Date(date).toLocaleDateString() : '']];
        }
        return lines.map((line: any) => {
          const brand = brands.find(b => b.id === line.brand_id);
          const model = models.find(m => m.id === line.model_id);
          const size = line.width_cm && line.length_cm ? `${line.width_cm}×${line.length_cm} cm` : '';
          return [
            o.order_number || o.orderNumber || o.id,
            line.project_name ? 'project' : '',
            model?.category || line.category_id || '',
            brand?.nameEn || brand?.name_en || line.brand_id || '',
            model?.nameEn || model?.name_en || model?.name || line.model_id || '',
            size,
            Number(line.quantity || 0).toString(),
            o.status || '',
            date ? new Date(date).toLocaleDateString() : ''
          ];
        });
      });
    } else if (dataType === 'warranty') {
      filename = `sleepee-warranty-registry-${new Date().getFullYear()}.${format}`;
      headers = ['Serial ID', 'Category', 'Brand', 'Model', 'Size', 'Status', 'Active', 'Duration (Years)', 'Start', 'End'];
      // Reports are available to read-only and operational roles. Never export customer PII here.
      rows = filteredSerials.map(s => [
        s.id,
        s.category,
        brands.find(b => b.id === s.brandId)?.nameEn || s.brandId,
        models.find(m => m.id === s.modelId)?.name || s.modelId,
        s.size,
        s.status,
        s.warrantyActive ? 'YES' : 'NO',
        s.warrantyDurationYears?.toString() || '-',
        s.warrantyStart || '-',
        s.warrantyEnd || '-'
      ]);
    } else if (dataType === 'cs') {
      filename = `sleepee-support-cases-${new Date().getFullYear()}.${format}`;
      headers = ['Case ID', 'Serial ID', 'Type', 'Status', 'Assignee', 'Date'];
      rows = filteredCases.map(c => [c.caseNumber || c.id, c.serialId, c.type, c.status, c.assignee, c.createdAt ? new Date(c.createdAt).toLocaleDateString() : '']);
    } else if (dataType === 'replacement') {
      filename = `sleepee-replacement-requests-${new Date().getFullYear()}.${format}`;
      headers = ['Request Number', 'Service Case', 'Original Serial', 'Replacement Serial', 'Status', 'Created At'];
      rows = filteredReplacements.map((item) => [
        item.request_number || item.id, item.caseNumber || item.caseId || '',
        item.originalSerialNumber || item.originalSerialId || '', item.newSerialNumber || '',
        item.status, item.createdAt ? new Date(item.createdAt).toLocaleDateString() : ''
      ]);
    } else {
      filename = `sleepee-print-jobs-${new Date().getFullYear()}.${format}`;
      headers = ['Job Number', 'Batch ID', 'Printer', 'Copies', 'Status', 'Total Labels', 'Printed Labels', 'Failed Labels', 'Reprint', 'Created At'];
      rows = filteredPrintJobs.map((job) => [
        job.job_number, job.batch_id, job.printer_name, String(job.copies), job.status,
        String(job.total_labels), String(job.printed_labels), String(job.failed_labels),
        job.is_reprint ? 'YES' : 'NO', job.created_at ? new Date(job.created_at).toLocaleDateString() : ''
      ]);
    }

    if (format === 'json') {
      const records = rows.map((row) => Object.fromEntries(headers.map((header, index) => [header, row[index]])));
      const blob = new Blob([JSON.stringify(records, null, 2)], { type: 'application/json;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url; link.download = filename; document.body.appendChild(link); link.click(); document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      return;
    }

    if (format === 'xlsx') {
      const numericColumns = dataType === 'production' ? [6] : dataType === 'warranty' ? [7] : dataType === 'printing' ? [3,5,6,7] : [];
      const xlsxRows = [headers, ...rows].map((row, rowIndex) => row.map((value, colIndex) => {
        if (rowIndex === 0 || !numericColumns.includes(colIndex)) return value;
        const parsed = Number(value);
        return String(value).trim() !== '' && Number.isFinite(parsed) ? parsed : value;
      }));
      const sheetName = dataType === 'cs' ? 'Service Cases' : dataType === 'warranty' ? 'Warranty' : dataType === 'replacement' ? 'Replacements' : dataType === 'printing' ? 'Print Jobs' : 'Production';
      downloadXlsx({ sheets: [{ name: sheetName, rows: xlsxRows }], filename, creator: 'Sleepee Platform' });
      return;
    }

    // Process raw CSV rows with BOM for proper Excel Arabic rendering
    const csvContent = '\uFEFF' + [
      headers.join(','),
      ...rows.map(r => r.map(val => `"${String(val ?? '').replace(/"/g, '""')}"`).join(','))
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  // Aggregation of orders by Brand
  const brandVolumes = brands.map(b => {
    const qty = orders.reduce((sum, order: any) => {
      const lines = Array.isArray(order.production_order_lines) ? order.production_order_lines : [];
      if (lines.length > 0) {
        return sum + lines.filter((line: any) => line.brand_id === b.id).reduce((lineSum: number, line: any) => lineSum + Number(line.quantity || 0), 0);
      }
      return sum + (order.brandId === b.id ? Number(order.quantity || 0) : 0);
    }, 0);
    return { name: lang === 'ar' ? b.nameAr : b.nameEn, qty };
  });

  const maxVolume = Math.max(...brandVolumes.map(bv => bv.qty), 1);

  // Aggregation of complaints reasons
  const complaintReasons = [
    { labelAr: 'هبوط بالمرتبة', labelEn: 'Sinking', count: cases.filter(c => String(c.notes || '').includes('هبوط')).length },
    { labelAr: 'كسر السوست', labelEn: 'Broken Spring', count: cases.filter(c => String(c.notes || '').includes('سوست') || String(c.notes || '').includes('كسر')).length },
    { labelAr: 'تلف القماش الخارجي', labelEn: 'Fabric wear', count: cases.filter(c => String(c.notes || '').includes('قماش') || String(c.notes || '').includes('تلف')).length },
    { labelAr: 'أخرى واستفسار', labelEn: 'Other / Inquiries', count: cases.filter(c => c.type === 'inquiry' || c.type === 'other').length },
  ];

  const maxReason = Math.max(...complaintReasons.map(r => r.count), 1);

  if (!isCurrentTabAllowed) {
    return <section className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-xs text-amber-900">{lang === 'ar' ? 'هذا التقرير غير متاح للدور الحالي.' : 'This report is not available for the current role.'}</section>;
  }

  return (
    <div id="sleepee-report-print-root" className="erp-reports-center space-y-5">
      {/* Header & Sub-Tabs */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
        <div>
          <h2 className="text-xl font-bold text-slate-800 tracking-tight flex items-center gap-2">
            <FileBarChart2 className="w-6 h-6 text-emerald-600" />
            {t.reports}
          </h2>
          <p className="text-xs text-slate-500 mt-1">{t.reporting_engine}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => window.print()} className="sleepee-report-no-print inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">
            <Printer className="h-4 w-4" />{lang === 'ar' ? 'طباعة / حفظ PDF' : 'Print / Save PDF'}
          </button>
          <div className="sleepee-report-no-print flex items-center gap-1 bg-slate-100 p-1 rounded-xl w-fit overflow-x-auto">
          {reportTabs.map(st => (
            <button
              key={st.id}
              onClick={() => navigate(`/reports/${st.id}`)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 whitespace-nowrap ${
                currentSubTab === st.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <st.icon className="w-3.5 h-3.5" />
              <span>{st.label}</span>
            </button>
          ))}
          </div>
        </div>
      </div>

      {/* Filter Toolbar (Visible on all analytical sub-tabs) */}
      {currentSubTab !== 'management' && (
        <div className="sleepee-report-no-print backdrop-blur-md bg-white/70 border border-white/40 p-5 rounded-2xl shadow-sm flex flex-wrap gap-4 items-center">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-600">
            <Filter className="w-4 h-4 text-emerald-600" />
            <span>{t.filter_by}:</span>
          </div>

          {/* Brand selection */}
          <div className="flex items-center gap-1.5 text-xs">
            <label className="text-slate-400">{t.brand_label}:</label>
            <select
              value={selectedBrandFilter}
              onChange={(e) => setSelectedBrandFilter(e.target.value)}
              className="bg-white border border-slate-200/80 rounded-lg p-1.5 text-slate-700 outline-none"
            >
              <option value="all">{lang === 'ar' ? 'جميع العلامات' : 'All Brands'}</option>
              {brands.map(b => (
                <option key={b.id} value={b.id}>{lang === 'ar' ? b.nameAr : b.nameEn}</option>
              ))}
            </select>
          </div>

          {/* Category selection */}
          <div className="flex items-center gap-1.5 text-xs">
            <label className="text-slate-400">{t.category}:</label>
            <select
              value={selectedCategoryFilter}
              onChange={(e) => setSelectedCategoryFilter(e.target.value)}
              className="bg-white border border-slate-200/80 rounded-lg p-1.5 text-slate-700 outline-none"
            >
              <option value="all">{lang === 'ar' ? 'جميع الفئات' : 'All Categories'}</option>
              <option value="Mattresses">{lang === 'ar' ? 'مراتب' : 'Mattresses'}</option>
              <option value="Pillows">{lang === 'ar' ? 'مخدات' : 'Pillows'}</option>
              <option value="Cushions">{lang === 'ar' ? 'خداديات' : 'Cushions'}</option>
              <option value="Protective Covers">{lang === 'ar' ? 'أغطية واقية' : 'Protective Covers'}</option>
              <option value="Accessories">{lang === 'ar' ? 'إكسسوارات' : 'Accessories'}</option>
              <option value="Beds">{lang === 'ar' ? 'أسرة' : 'Beds'}</option>
            </select>
          </div>
        </div>
      )}

      {/* Analytical Visualizations */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Graph 1: Production Run Volumes by Brand */}
        {(currentSubTab === 'production' || currentSubTab === 'management') && (
          <div className="backdrop-blur-md bg-white/70 border border-white/40 p-5 rounded-2xl shadow-sm space-y-4">
            <h3 className="text-xs font-bold text-slate-800 border-b border-slate-100 pb-2">
              {t.chart_production_volume}
            </h3>
            <div className="space-y-3 pt-2">
              {brandVolumes.map((bv, idx) => {
                const percentage = Math.round((bv.qty / maxVolume) * 100);
                return (
                  <div key={idx} className="space-y-1 text-xs">
                    <div className="flex justify-between font-medium">
                      <span className="text-slate-700">{bv.name}</span>
                      <span className="font-mono text-slate-500">{bv.qty} {lang === 'ar' ? 'قطعة' : 'pcs'}</span>
                    </div>
                    <div className="w-full bg-slate-100 h-3 rounded-full overflow-hidden">
                      <div className="bg-emerald-600 h-full rounded-full transition-all duration-500" style={{ width: `${percentage}%` }}></div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Graph 2: Complaints & CS Quality Triggers */}
        {(currentSubTab === 'service' || (currentSubTab === 'management' && currentRole === 'Administrator')) && (
          <div className="backdrop-blur-md bg-white/70 border border-white/40 p-5 rounded-2xl shadow-sm space-y-4">
            <h3 className="text-xs font-bold text-slate-800 border-b border-slate-100 pb-2">
              {t.chart_complaint_reasons}
            </h3>
            <div className="space-y-3 pt-2">
              {complaintReasons.map((cr, idx) => {
                const percentage = Math.round((cr.count / maxReason) * 100);
                return (
                  <div key={idx} className="space-y-1 text-xs">
                    <div className="flex justify-between font-medium">
                      <span className="text-slate-700">{lang === 'ar' ? cr.labelAr : cr.labelEn}</span>
                      <span className="font-mono text-slate-500">{cr.count} {lang === 'ar' ? 'شكوى' : 'cases'}</span>
                    </div>
                    <div className="w-full bg-slate-100 h-3 rounded-full overflow-hidden">
                      <div className="bg-rose-500 h-full rounded-full transition-all duration-500" style={{ width: `${percentage}%` }}></div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Export Desk Panel: every card is gated by the matching report permission. */}
      {(currentSubTab === 'production' || currentSubTab === 'warranty' || currentSubTab === 'service' || currentSubTab === 'replacement' || currentSubTab === 'printing') && (
        <div className="sleepee-report-no-print backdrop-blur-md bg-white/70 border border-white/40 p-6 rounded-2xl shadow-sm space-y-4">
          <h3 className="text-sm font-bold text-slate-800 border-b border-slate-100 pb-2 flex items-center gap-1.5">
            <Download className="w-4.5 h-4.5 text-emerald-600" />
            <span>{lang === 'ar' ? 'تصدير التقارير التشغيلية بصيغ CSV وXLSX وJSON' : 'Export operational reports as CSV, XLSX or JSON'}</span>
          </h3>
          <p className="text-xs text-slate-500">
            {lang === 'ar' ? 'تتضمن الملفات الحقول التشغيلية اللازمة فقط، ولا تتضمن الاسم أو الهاتف أو العنوان الشخصي للعملاء.' : 'Exports contain operational fields only and exclude customer names, phone numbers and personal addresses.'}
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {currentSubTab === 'production' && reportTabRoles.production.includes(currentRole) && (
              <div className="border border-slate-150 p-4 rounded-xl space-y-3 bg-white/50 flex flex-col justify-between">
                <div><h4 className="text-xs font-bold text-slate-800 flex items-center gap-1.5"><Layers className="w-4 h-4 text-emerald-600" /><span>سجل أوامر الإنتاج</span></h4><p className="text-[10px] text-slate-400 mt-1">تصدير أوامر التخطيط والتشغيل المسجلة</p></div>
                <button onClick={() => triggerReportDownload('production', 'csv')} className="w-full py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl">تنزيل CSV</button>
                <button onClick={() => triggerReportDownload('production', 'xlsx')} className="w-full py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold rounded-xl">تنزيل Excel XLSX</button>
                <button onClick={() => triggerReportDownload('production', 'json')} className="w-full py-2 bg-sky-50 hover:bg-sky-100 text-sky-800 text-xs font-semibold rounded-xl">تنزيل JSON</button>
              </div>
            )}
            {currentSubTab === 'warranty' && reportTabRoles.warranty.includes(currentRole) && (
              <div className="border border-slate-150 p-4 rounded-xl space-y-3 bg-white/50 flex flex-col justify-between">
                <div><h4 className="text-xs font-bold text-slate-800 flex items-center gap-1.5"><ShieldCheck className="w-4 h-4 text-emerald-600" /><span>قاعدة بيانات الضمانات</span></h4><p className="text-[10px] text-slate-400 mt-1">أرقام المنتجات وحالة الضمان دون بيانات العملاء الشخصية</p></div>
                <button onClick={() => triggerReportDownload('warranty', 'csv')} className="w-full py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl">تنزيل CSV</button>
                <button onClick={() => triggerReportDownload('warranty', 'xlsx')} className="w-full py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold rounded-xl">تنزيل Excel XLSX</button>
                <button onClick={() => triggerReportDownload('warranty', 'json')} className="w-full py-2 bg-sky-50 hover:bg-sky-100 text-sky-800 text-xs font-semibold rounded-xl">تنزيل JSON</button>
              </div>
            )}
            {currentSubTab === 'service' && reportTabRoles.service.includes(currentRole) && (
              <div className="border border-slate-150 p-4 rounded-xl space-y-3 bg-white/50 flex flex-col justify-between">
                <div><h4 className="text-xs font-bold text-slate-800 flex items-center gap-1.5"><PhoneCall className="w-4 h-4 text-emerald-600" /><span>سجل تذاكر الصيانة والشكاوى</span></h4><p className="text-[10px] text-slate-400 mt-1">بيانات الحالة التشغيلية دون ملاحظات خاصة أو بيانات شخصية</p></div>
                <button onClick={() => triggerReportDownload('cs', 'csv')} className="w-full py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl">تنزيل CSV</button>
                <button onClick={() => triggerReportDownload('cs', 'xlsx')} className="w-full py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold rounded-xl">تنزيل Excel XLSX</button>
                <button onClick={() => triggerReportDownload('cs', 'json')} className="w-full py-2 bg-sky-50 hover:bg-sky-100 text-sky-800 text-xs font-semibold rounded-xl">تنزيل JSON</button>
              </div>
            )}
            {currentSubTab === 'replacement' && reportTabRoles.replacement.includes(currentRole) && (
              <div className="border border-slate-150 p-4 rounded-xl space-y-3 bg-white/50 flex flex-col justify-between">
                <div><h4 className="text-xs font-bold text-slate-800 flex items-center gap-1.5"><RefreshCw className="w-4 h-4 text-emerald-600" /><span>طلبات الاستبدال</span></h4><p className="text-[10px] text-slate-400 mt-1">{filteredReplacements.length} طلبًا؛ دون تصدير الأسباب أو بيانات العميل</p></div>
                <button onClick={() => triggerReportDownload('replacement', 'csv')} className="w-full py-2 bg-slate-100 text-slate-700 text-xs font-semibold rounded-xl">تنزيل CSV</button>
                <button onClick={() => triggerReportDownload('replacement', 'xlsx')} className="w-full py-2 bg-emerald-50 text-emerald-800 text-xs font-semibold rounded-xl">تنزيل XLSX</button>
                <button onClick={() => triggerReportDownload('replacement', 'json')} className="w-full py-2 bg-sky-50 text-sky-800 text-xs font-semibold rounded-xl">تنزيل JSON</button>
              </div>
            )}
            {currentSubTab === 'printing' && reportTabRoles.printing.includes(currentRole) && (
              <div className="border border-slate-150 p-4 rounded-xl space-y-3 bg-white/50 flex flex-col justify-between">
                <div><h4 className="text-xs font-bold text-slate-800 flex items-center gap-1.5"><Printer className="w-4 h-4 text-emerald-600" /><span>مهام الطباعة</span></h4><p className="text-[10px] text-slate-400 mt-1">{filteredPrintJobs.length} مهمة حسب الفلاتر الحالية</p></div>
                {printJobsLoading && <p className="text-xs text-slate-500">جارٍ تحميل مهام الطباعة...</p>}
                {printJobsError && <p role="alert" className="text-xs text-rose-700">{printJobsError}</p>}
                <button disabled={printJobsLoading || !!printJobsError} onClick={() => triggerReportDownload('printing', 'csv')} className="w-full py-2 bg-slate-100 text-slate-700 text-xs font-semibold rounded-xl disabled:opacity-50">تنزيل CSV</button>
                <button disabled={printJobsLoading || !!printJobsError} onClick={() => triggerReportDownload('printing', 'xlsx')} className="w-full py-2 bg-emerald-50 text-emerald-800 text-xs font-semibold rounded-xl disabled:opacity-50">تنزيل XLSX</button>
                <button disabled={printJobsLoading || !!printJobsError} onClick={() => triggerReportDownload('printing', 'json')} className="w-full py-2 bg-sky-50 text-sky-800 text-xs font-semibold rounded-xl disabled:opacity-50">تنزيل JSON</button>
              </div>
            )}
          </div>
        </div>
      )}

      {currentSubTab === 'printing' && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
          <h3 className="text-sm font-bold text-slate-800">{lang === 'ar' ? 'سجل مهام الطباعة' : 'Print job register'}</h3>
          {printJobsLoading ? <p className="text-xs text-slate-500">{lang === 'ar' ? 'جارٍ تحميل المهام...' : 'Loading jobs...'}</p> : printJobsError ? <p role="alert" className="text-xs text-rose-700">{printJobsError}</p> : filteredPrintJobs.length === 0 ? <p className="text-xs text-slate-400">{lang === 'ar' ? 'لا توجد مهام مطابقة.' : 'No matching print jobs.'}</p> : (
            <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-right text-xs"><thead><tr className="border-b border-slate-100 text-[10px] text-slate-400"><th className="p-2">رقم المهمة</th><th className="p-2">الدفعة</th><th className="p-2">الطابعة</th><th className="p-2">الحالة</th><th className="p-2">الإجمالي</th><th className="p-2">ناجح</th><th className="p-2">فاشل</th><th className="p-2">التاريخ</th></tr></thead><tbody>{filteredPrintJobs.map((job) => <tr key={job.id} className="border-b border-slate-50"><td className="p-2 font-mono">{job.job_number}</td><td className="p-2 font-mono">{job.production_batches?.batch_number || job.batch_id || '—'}</td><td className="p-2">{job.printer_name}</td><td className="p-2">{job.status}</td><td className="p-2">{job.total_labels}</td><td className="p-2">{job.printed_labels}</td><td className="p-2">{job.failed_labels}</td><td className="p-2">{job.created_at ? new Date(job.created_at).toLocaleDateString() : '—'}</td></tr>)}</tbody></table></div>
          )}
        </section>
      )}

      {currentSubTab === 'replacement' && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
          <h3 className="text-sm font-bold text-slate-800">{lang === 'ar' ? 'ملخص حالات الاستبدال' : 'Replacement status summary'}</h3>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-2">{(['requested','under_review','approved','issued','completed'] as ReplacementCase['status'][]).map((status) => <div key={status} className="rounded-xl bg-slate-50 p-3"><span className="block text-[10px] text-slate-500">{lang === 'ar' ? ({ requested: 'مطلوب', under_review: 'قيد المراجعة', approved: 'معتمد', issued: 'تم إصدار البديل', completed: 'مكتمل' } as Record<ReplacementCase['status'], string>)[status] : status}</span><strong className="text-lg text-slate-800">{filteredReplacements.filter((item) => item.status === status).length}</strong></div>)}</div>
          <h4 className="text-xs font-bold text-slate-700">{lang === 'ar' ? 'سجل طلبات الاستبدال' : 'Replacement request register'}</h4>
          {filteredReplacements.length === 0 ? <p className="text-xs text-slate-400">{lang === 'ar' ? 'لا توجد طلبات استبدال مطابقة للفلاتر.' : 'No replacement requests match the current filters.'}</p> : (
            <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-right text-xs"><thead><tr className="border-b border-slate-100 text-[10px] text-slate-400"><th className="p-2">رقم الطلب</th><th className="p-2">رقم الحالة</th><th className="p-2">السيريال الأصلي</th><th className="p-2">السيريال البديل</th><th className="p-2">الحالة</th><th className="p-2">التاريخ</th></tr></thead><tbody>{filteredReplacements.map((item) => <tr key={item.id} className="border-b border-slate-50"><td className="p-2 font-mono">{item.request_number || item.id}</td><td className="p-2 font-mono">{item.caseNumber || item.caseId || '—'}</td><td className="p-2 font-mono">{item.originalSerialNumber || '—'}</td><td className="p-2 font-mono">{item.newSerialNumber || '—'}</td><td className="p-2">{item.status}</td><td className="p-2">{item.createdAt ? new Date(item.createdAt).toLocaleDateString() : '—'}</td></tr>)}</tbody></table></div>
          )}
        </section>
      )}

    </div>
  );
}
