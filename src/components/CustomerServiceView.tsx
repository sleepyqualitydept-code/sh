/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { 
  PhoneCall, 
  Search, 
  Plus, 
  Clock, 
  User, 
  ShieldCheck, 
  AlertCircle,
  CheckCircle2, 
  ChevronRight, 
  FileText,
  Bookmark,
  Users
} from 'lucide-react';
import { Language, translations } from '../utils/translations.ts';
import { 
  Brand, 
  ProductModel, 
  Serial, 
  ServiceCase, 
  ProductionOrder,
  Customer
} from '../utils/store.ts';
import { customer360Api } from '../api/customer360Api.ts';
import { serviceAttachmentsApi } from '../api/serviceAttachmentsApi.ts';

interface CustomerServiceViewProps {
  serials: Serial[];
  customers: Customer[];
  cases: ServiceCase[];
  brands: Brand[];
  models: ProductModel[];
  orders: ProductionOrder[];
  lang: Language;
  currentUser: { id: string; email: string; fullName: string | null; role: string } | null;
  onAddCase: (newCase: Omit<ServiceCase, 'id' | 'createdAt' | 'timeline'>) => Promise<void>;
  onAddTimelineNote: (caseId: string, note: string, actor: string) => Promise<void>;
  onUpdateCaseStatus: (caseId: string, status: ServiceCase['status']) => Promise<void> | void;
}

export default function CustomerServiceView({
  serials,
  customers,
  cases,
  brands,
  models,
  orders,
  lang,
  currentUser,
  onAddCase,
  onAddTimelineNote,
  onUpdateCaseStatus
}: CustomerServiceViewProps) {
  const t = translations[lang];
  const navigate = useNavigate();
  const location = useLocation();

  const currentSubTab = location.pathname.split('/')[2] || 'customers';

  // Search state
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedSerial, setSelectedSerial] = useState<Serial | null>(null);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [hasSearched, setHasSearched] = useState<boolean>(false);
  const [caseListQuery, setCaseListQuery] = useState('');
  const [caseListStatus, setCaseListStatus] = useState<ServiceCase['status'] | 'all'>('all');
  
  // Case logging form
  const [showForm, setShowForm] = useState<boolean>(false);
  const [caseType, setCaseType] = useState<ServiceCase['type']>('complaint');
  const [timelineEvents, setTimelineEvents] = useState<any[]>([]);
  const [timelineLoading, setTimelineLoading] = useState<boolean>(false);
  const [caseNotes, setCaseNotes] = useState<string>('');
  const [caseSubmitting, setCaseSubmitting] = useState(false);
  const [caseSubmitError, setCaseSubmitError] = useState('');
  const [caseStatusBusyId, setCaseStatusBusyId] = useState<string | null>(null);
  const [caseActionError, setCaseActionError] = useState('');

  // Add timeline note
  const [newNoteText, setNewNoteText] = useState<string>('');
  const [activeCaseIdForNote, setActiveCaseIdForNote] = useState<string>('');
  const [noteSavingCaseId, setNoteSavingCaseId] = useState<string | null>(null);
  const [noteError, setNoteError] = useState('');
  const [uploadingCaseId, setUploadingCaseId] = useState<string>('');
  const [caseAttachments, setCaseAttachments] = useState<Record<string, any[]>>({});
  const [attachmentError, setAttachmentError] = useState('');
  const [openingAttachmentId, setOpeningAttachmentId] = useState<string | null>(null);
  const [attachmentUrls, setAttachmentUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    let cancelled = false;
    if (!selectedSerial) {
      setTimelineEvents([]);
      return;
    }
    setTimelineLoading(true);
    customer360Api.getTimeline(selectedSerial.id)
      .then(events => { if (!cancelled) setTimelineEvents(events); })
      .catch(error => console.error('[CUSTOMER 360] Timeline load failed', error))
      .finally(() => { if (!cancelled) setTimelineLoading(false); });
    return () => { cancelled = true; };
  }, [selectedSerial]);

  const handleSearch = (rawQuery = searchQuery, targetRecordId?: string) => {
    const term = rawQuery.trim();
    setHasSearched(true);
    setShowForm(false);
    if (!term && !targetRecordId) {
      setSelectedSerial(null);
      setSelectedCustomer(null);
      return;
    }

    const query = term.toUpperCase();
    const linkedCase = cases.find((item: any) =>
      (targetRecordId && item.id === targetRecordId) ||
      (targetRecordId && item.case_number === targetRecordId) ||
      (item.caseNumber || item.case_number || '').toUpperCase() === query
    );
    const customer = customers.find(c =>
      (targetRecordId && c.id === targetRecordId) ||
      c.phone === term ||
      c.alternativePhone === term ||
      c.fullName.toUpperCase() === query
    ) || (linkedCase ? customers.find(c => c.id === linkedCase.customerId || c.id === linkedCase.customer_id) || null : null);
    const found = serials.find(s =>
      (targetRecordId && s.id === targetRecordId) ||
      (linkedCase && (s.id === linkedCase.serialId || s.id === linkedCase.serial_id)) ||
      (s.serialNumber || s.serial_number || '').toUpperCase() === query ||
      s.id.toUpperCase() === query ||
      (!!customer && (s.customerId === customer.id || s.customerPhone === customer.phone))
    );
    setSelectedCustomer(customer || null);
    setSelectedSerial(found || null);
  };

  useEffect(() => {
    const state = location.state as { globalSearch?: { kind?: string; recordId?: string; query?: string } } | null;
    const seed = state?.globalSearch;
    if (!seed || !['customer', 'serial', 'service_case'].includes(seed.kind || '')) return;
    const query = seed.query || '';
    setSearchQuery(query);
    handleSearch(query, seed.recordId);
  }, [location.key]);

  // Create a support ticket
  const handleCreateCase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSerial) return;
    setCaseSubmitError('');

    const selectedCustomer = (selectedSerial.customerId ? customers.find(c => c.id === selectedSerial.customerId) : undefined) ||
      customers.find(c => c.phone === selectedSerial.customerPhone) ||
      (selectedSerial.customerName ? customers.find(c => c.fullName === selectedSerial.customerName) : undefined);
    if (!selectedCustomer || !currentUser) {
      setCaseSubmitError(lang === 'ar' ? 'لا توجد بيانات عميل موثقة لهذا المنتج. يجب اختيار عميل حقيقي ومستخدم مسجل قبل فتح التذكرة.' : 'A verified customer and authenticated user are required before opening a service case.');
      return;
    }
    if (!caseNotes.trim()) {
      setCaseSubmitError(lang === 'ar' ? 'أدخل وصفًا للطلب أو الشكوى قبل الحفظ.' : 'Enter the request or complaint details before saving.');
      return;
    }

    setCaseSubmitting(true);
    try {
      await onAddCase({
        serialId: selectedSerial.id,
        customerId: selectedCustomer.id,
        type: caseType,
        status: 'open',
        assignee: currentUser.fullName || currentUser.email,
        customerName: selectedCustomer.fullName,
        customerPhone: selectedCustomer.phone,
        notes: caseNotes.trim(),
        subject: caseNotes.trim().slice(0, 80)
      } as any);
      setCaseNotes('');
      setShowForm(false);
      setCaseSubmitError('');
    } catch (error) {
      console.error('[SERVICE CASE CREATE]', error);
      setCaseSubmitError(error instanceof Error ? error.message : (lang === 'ar' ? 'تعذر حفظ التذكرة. النموذج ما زال مفتوحًا للحفاظ على البيانات.' : 'Could not save the case. The form remains open so you do not lose the entered details.'));
    } finally {
      setCaseSubmitting(false);
    }
  };

  const handleAddNote = async (caseId: string) => {
    const note = newNoteText.trim();
    if (!note || noteSavingCaseId) return;
    setNoteError('');
    setNoteSavingCaseId(caseId);
    try {
      await onAddTimelineNote(caseId, note, currentUser?.fullName || currentUser?.email || 'System');
      setNewNoteText('');
      setActiveCaseIdForNote('');
    } catch (error) {
      console.error('[SERVICE CASE NOTE]', error);
      setNoteError(error instanceof Error ? error.message : (lang === 'ar' ? 'تعذر حفظ الملاحظة.' : 'Could not save the note.'));
    } finally {
      setNoteSavingCaseId(null);
    }
  };


  // Get all support cases associated with active serial
  const activeCases = selectedSerial ? cases.filter(c => c.serialId === selectedSerial.id) : [];
  const caseListMatches = cases
    .filter((item) => caseListStatus === 'all' || item.status === caseListStatus)
    .filter((item) => {
      const serial = serials.find((entry) => entry.id === item.serialId);
      const haystack = [item.caseNumber, item.id, item.subject, item.notes, item.customerName, item.customerPhone, serial?.serialNumber, serial?.serial_number]
        .filter(Boolean).join(' ').toLocaleLowerCase();
      return haystack.includes(caseListQuery.trim().toLocaleLowerCase());
    })
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  useEffect(() => {
    let cancelled = false;
    if (activeCases.length === 0) {
      setCaseAttachments({});
      setAttachmentError('');
      return;
    }
    setAttachmentError('');
    setAttachmentUrls({});
    Promise.all(activeCases.map(async (serviceCase) => {
      const rows = await serviceAttachmentsApi.getForCase(serviceCase.id);
      return [serviceCase.id, rows] as const;
    }))
      .then((entries) => {
        if (!cancelled) setCaseAttachments(Object.fromEntries(entries));
      })
      .catch((error) => {
        console.error('[SERVICE ATTACHMENTS] Load failed', error);
        if (!cancelled) setAttachmentError(error instanceof Error ? error.message : (lang === 'ar' ? 'تعذر تحميل مرفقات الحالات.' : 'Could not load service-case attachments.'));
      });
    return () => { cancelled = true; };
  }, [selectedSerial?.id, cases]);

  const handleOpenAttachment = async (caseId: string, attachment: any) => {
    setOpeningAttachmentId(attachment.id);
    setAttachmentError('');
    try {
      const url = await serviceAttachmentsApi.createSignedUrl(caseId, attachment.file_path);
      setAttachmentUrls((previous) => ({ ...previous, [attachment.id]: url }));
    } catch (error) {
      console.error('[SERVICE ATTACHMENT OPEN]', error);
      setAttachmentError(error instanceof Error ? error.message : (lang === 'ar' ? 'تعذر فتح المرفق.' : 'Could not open attachment.'));
    } finally {
      setOpeningAttachmentId(null);
    }
  };

  // Customer 360 timeline is database-backed: serial history + warranty + service + replacement.
  const renderTraceTimeline = (_serial: Serial) => {
    return (
      <div className="space-y-4">
        <h4 className="text-xs font-bold text-slate-800 flex items-center gap-1.5 border-b border-slate-100 pb-2">
          <Clock className="w-4 h-4 text-emerald-600" />
          <span>{t.timeline_title}</span>
        </h4>

        {timelineLoading ? (
          <div className="py-8 text-center text-xs text-slate-400">{lang === 'ar' ? 'جاري تحميل سجل الحركة من قاعدة البيانات...' : 'Loading live traceability timeline...'}</div>
        ) : timelineEvents.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400">{lang === 'ar' ? 'لا توجد أحداث مسجلة لهذا المنتج.' : 'No recorded events for this serial.'}</div>
        ) : (
          <div className="relative pr-4 border-r border-slate-200 space-y-5 mr-2">
            {timelineEvents.map((ev: any) => (
              <div key={ev.id} className="relative">
                <span className="absolute -right-6.5 top-1 w-4 h-4 bg-white border-2 border-emerald-500 rounded-full" />
                <div className="text-xs">
                  <div className="flex justify-between items-start gap-4">
                    <span className="font-bold text-slate-800">{ev.title}</span>
                    <span className="text-[10px] text-slate-400 font-mono whitespace-nowrap">{new Date(ev.timestamp).toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-US')}</span>
                  </div>
                  {ev.description && <p className="text-slate-500 mt-1">{ev.description}</p>}
                  <span className="inline-block text-[9px] font-bold px-1.5 py-0.5 rounded mt-1.5 bg-slate-100 text-slate-700">{ev.badge}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };
  return (
    <div className="erp-customer-service-center space-y-5">
      {/* Header & Sub-Tabs */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
        <div>
          <h2 className="text-xl font-bold text-slate-800 tracking-tight flex items-center gap-2">
            <PhoneCall className="w-6 h-6 text-emerald-600" />
            {t.customerService}
          </h2>
          <p className="text-xs text-slate-500 mt-1">خدمة عملاء 360 درجة، تتبع الشكاوى والصيانة الميدانية والأكواد من المصنع للمستهلك</p>
        </div>
        
        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl w-fit">
          {[
            { id: 'customers', label: lang === 'ar' ? 'سجل العملاء' : 'Customer 360', icon: Users },
            { id: 'cases', label: lang === 'ar' ? 'تذاكر الخدمة' : 'Service Cases', icon: Bookmark },
            { id: 'timeline', label: lang === 'ar' ? 'المخطط الزمني' : 'Timeline', icon: Clock },
          ].map(st => (
            <button
              key={st.id}
              onClick={() => navigate(`/customer-service/${st.id}`)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 ${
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

      {/* Global Lookup Search (Visible on customers and cases) */}
      {(currentSubTab === 'customers' || currentSubTab === 'cases') && (
        <div className="backdrop-blur-md bg-white/70 border border-white/40 p-6 rounded-2xl shadow-sm space-y-4">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="absolute right-3.5 top-3 w-5 h-5 text-slate-400" />
              <input
                type="text"
                placeholder={lang === 'ar' ? 'ابحث برقم هاتف العميل، أو الكود التسلسلي للمنتج...' : 'Search by phone number or product serial...'}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                className="w-full bg-white border border-slate-200/80 rounded-xl py-2.5 pr-11 pl-4 text-sm text-slate-700 placeholder-slate-400 outline-none focus:border-emerald-500 transition-colors"
              />
            </div>

            <button
              onClick={() => handleSearch()}
              className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-semibold transition-all shadow-md shadow-emerald-600/15"
            >
              {t.search_btn}
            </button>
          </div>
        </div>
      )}

      {hasSearched && !selectedSerial && !selectedCustomer && (
        <div className="backdrop-blur-md bg-white/70 border border-white/40 p-6 rounded-2xl shadow-sm text-center py-10 text-slate-400 text-sm">
          {lang === 'ar' ? 'عفواً، لا توجد بيانات للمستهلك أو الرقم الكودي.' : 'No consumer matching criteria found.'}
        </div>
      )}

      {currentSubTab === 'cases' && !selectedSerial && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-800">{lang === 'ar' ? 'كل تذاكر الخدمة' : 'All service cases'}</h3>
              <p className="mt-1 text-[11px] text-slate-500">{lang === 'ar' ? `${caseListMatches.length} تذكرة مطابقة` : `${caseListMatches.length} matching cases`}</p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input value={caseListQuery} onChange={(event) => setCaseListQuery(event.target.value)} placeholder={lang === 'ar' ? 'بحث برقم التذكرة أو العميل أو السيريال' : 'Search case, customer or serial'} className="min-w-56 rounded-lg border border-slate-200 px-3 py-2 text-xs outline-none focus:border-emerald-500" />
              <select value={caseListStatus} onChange={(event) => setCaseListStatus(event.target.value as ServiceCase['status'] | 'all')} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs">
                <option value="all">{lang === 'ar' ? 'كل الحالات' : 'All statuses'}</option>
                {(['open','assigned','inprogress','resolved','closed'] as ServiceCase['status'][]).map((status) => <option key={status} value={status}>{t[`case_status_${status}` as keyof typeof t] || status}</option>)}
              </select>
            </div>
          </div>
          {caseListMatches.length === 0 ? (
            <div className="rounded-xl bg-slate-50 py-8 text-center text-xs text-slate-400">{lang === 'ar' ? 'لا توجد تذاكر مطابقة للبحث أو الحالة المحددة.' : 'No cases match the current search or status.'}</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-right text-xs">
                <thead><tr className="border-b border-slate-100 text-[10px] text-slate-400"><th className="p-2">{lang === 'ar' ? 'رقم التذكرة' : 'Case'}</th><th className="p-2">{lang === 'ar' ? 'العميل' : 'Customer'}</th><th className="p-2">{lang === 'ar' ? 'السيريال' : 'Serial'}</th><th className="p-2">{lang === 'ar' ? 'النوع' : 'Type'}</th><th className="p-2">{lang === 'ar' ? 'الحالة' : 'Status'}</th><th className="p-2">{lang === 'ar' ? 'تاريخ الفتح' : 'Opened'}</th><th className="p-2"></th></tr></thead>
                <tbody>{caseListMatches.map((item) => {
                  const serial = serials.find((entry) => entry.id === item.serialId);
                  return <tr key={item.id} className="border-b border-slate-50 hover:bg-slate-50/70">
                    <td className="p-2 font-mono font-semibold text-slate-700">{item.caseNumber || item.id}</td>
                    <td className="p-2 text-slate-700">{item.customerName || '—'}</td>
                    <td className="p-2 font-mono text-slate-600">{serial?.serialNumber || serial?.serial_number || '—'}</td>
                    <td className="p-2 text-slate-600">{t[`case_type_${item.type}` as keyof typeof t] || item.type}</td>
                    <td className="p-2 text-slate-600">{t[`case_status_${item.status}` as keyof typeof t] || item.status}</td>
                    <td className="p-2 text-slate-500">{item.createdAt ? new Date(item.createdAt).toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-US') : '—'}</td>
                    <td className="p-2"><button type="button" onClick={() => handleSearch(item.caseNumber || item.id, item.id)} className="rounded-lg bg-emerald-50 px-3 py-1.5 text-[10px] font-semibold text-emerald-700 hover:bg-emerald-100">{lang === 'ar' ? 'فتح التذكرة' : 'Open case'}</button></td>
                  </tr>;
                })}</tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {selectedCustomer && !selectedSerial && (currentSubTab === 'customers' || currentSubTab === 'cases') && (
        <section className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-3">
          <h3 className="font-bold text-slate-800">{lang === 'ar' ? 'ملف العميل' : 'Customer profile'}</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div><span className="text-slate-400 block">{lang === 'ar' ? 'الاسم' : 'Name'}</span><strong>{selectedCustomer.fullName}</strong></div>
            <div><span className="text-slate-400 block">{lang === 'ar' ? 'الهاتف' : 'Phone'}</span><strong dir="ltr">{selectedCustomer.phone}</strong></div>
            <div><span className="text-slate-400 block">{lang === 'ar' ? 'هاتف بديل' : 'Alternative phone'}</span><strong dir="ltr">{selectedCustomer.alternativePhone || '—'}</strong></div>
          </div>
          <p className="text-xs text-slate-500">{lang === 'ar' ? 'لا توجد أرقام تسلسلية مرتبطة بهذا العميل ضمن البيانات المحملة حاليًا.' : 'No linked serials are currently available for this customer.'}</p>
        </section>
      )}

      {/* Profile & Cases details */}
      {selectedSerial && (currentSubTab === 'customers' || currentSubTab === 'cases') && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Consumer 360 profile */}
          <div className="backdrop-blur-md bg-white/70 border border-white/40 p-6 rounded-2xl shadow-sm lg:col-span-4 space-y-5">
            <h3 className="text-sm font-bold text-slate-800 border-b border-slate-100 pb-2 flex items-center gap-1.5">
              <User className="w-4.5 h-4.5 text-emerald-600" />
              <span>ملف تعريف المستهلك 360</span>
            </h3>
            {/* ... profile items ... */}
            <div className="space-y-3.5 text-xs">
              <div className="flex flex-col">
                <span className="text-slate-400">{t.customer_name}:</span>
                <span className="font-bold text-slate-800 text-sm">{selectedSerial.customerName || '-'}</span>
              </div>
              <div className="flex flex-col">
                <span className="text-slate-400">{t.customer_phone}:</span>
                <span className="font-mono text-slate-700">{selectedSerial.customerPhone || '-'}</span>
              </div>
              <div className="flex flex-col">
                <span className="text-slate-400">{lang === 'ar' ? 'العنوان المعتمد:' : 'Shipping Address:'}</span>
                <span className="text-slate-700">{selectedSerial.customerGovernorate} - {selectedSerial.customerCity} - {selectedSerial.customerAddress}</span>
              </div>
              <div className="flex flex-col">
                <span className="text-slate-400">{t.national_id}:</span>
                <span className="font-mono text-slate-700">{selectedSerial.customerNationalId || '-'}</span>
              </div>
              <div className="flex flex-col">
                <span className="text-slate-400">{t.invoice_no}:</span>
                <span className="font-mono text-slate-700">{selectedSerial.invoiceNo || '-'}</span>
              </div>
            </div>

            {/* Print out warranty certificate button */}
            <button
              onClick={() => window.print()}
              className="w-full py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl"
            >
              {lang === 'ar' ? 'طباعة شهادة الضمان المعتمدة' : 'Print Warranty Certificate'}
            </button>
          </div>

          {/* Cases board */}
          <div className="lg:col-span-8 space-y-6">
            {/* Service cases linked with serial */}
            <div className="backdrop-blur-md bg-white/70 border border-white/40 p-6 rounded-2xl shadow-sm space-y-4">
              <div className="flex justify-between items-center border-b border-slate-100 pb-2">
                <h3 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                  <Bookmark className="w-4.5 h-4.5 text-emerald-600" />
                  <span>تذاكر الدعم الفني المسجلة للمنتج</span>
                </h3>
                <button
                  onClick={() => setShowForm(!showForm)}
                  className="px-3 py-1.5 text-xs text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg flex items-center gap-1 font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t.new_case_btn}</span>
                </button>
              </div>

              {/* Form to log support case */}
              {showForm && (
                <form onSubmit={handleCreateCase} className="bg-slate-50 p-4 rounded-xl border border-slate-150 space-y-3.5 text-xs text-slate-700">
                  {caseSubmitError && <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-[11px] text-rose-800">{caseSubmitError}</div>}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="flex flex-col gap-1">
                      <label className="text-slate-500 font-semibold">{t.case_type}</label>
                      <select
                        value={caseType}
                        onChange={(e) => setCaseType(e.target.value as ServiceCase['type'])}
                        className="bg-white border border-slate-200 rounded p-1.5 text-xs"
                      >
                        <option value="inquiry">{t.case_type_inquiry}</option>
                        <option value="complaint">{t.case_type_complaint}</option>
                        <option value="warranty">{t.case_type_warranty}</option>
                        <option value="maintenance">{t.case_type_maintenance}</option>
                        <option value="replacement">{t.case_type_replacement}</option>
                        <option value="followup">{t.case_type_followup}</option>
                        <option value="other">{t.case_type_other}</option>
                      </select>
                    </div>

                    <div className="flex flex-col gap-1">
                      <label className="text-slate-500 font-semibold">{t.assignee}</label>
                      <div className="bg-slate-100 border border-slate-200 rounded p-1.5 text-xs text-slate-700">{currentUser?.fullName || currentUser?.email || "-"}</div>
                    </div>
                  </div>

                  <div className="flex flex-col gap-1">
                    <label className="text-slate-500 font-semibold">{lang === 'ar' ? 'محتوى الشكوى أو طلب الفحص:' : 'Request/Complaint details:'}</label>
                    <textarea
                      rows={2}
                      required
                      value={caseNotes}
                      onChange={(e) => setCaseNotes(e.target.value)}
                      className="bg-white border border-slate-200 rounded p-1.5 text-xs resize-none"
                      placeholder="المرتبة بها انخفاض... العميل يطلب الصيانة..."
                    />
                  </div>

                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => { setShowForm(false); setCaseSubmitError(''); }} disabled={caseSubmitting} className="px-3 py-1.5 bg-slate-200 rounded hover:bg-slate-300 disabled:opacity-50">
                      {t.cancel}
                    </button>
                    <button type="submit" disabled={caseSubmitting} className="px-4 py-1.5 bg-emerald-600 text-white rounded hover:bg-emerald-700 disabled:opacity-50">
                      {caseSubmitting ? (lang === 'ar' ? 'جارٍ الحفظ...' : 'Saving...') : (lang === 'ar' ? 'حفظ وفتح التذكرة' : 'Save Ticket')}
                    </button>
                  </div>
                </form>
              )}

              {caseActionError && <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-[11px] text-rose-800">{caseActionError}</div>}
              {noteError && <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-[11px] text-rose-800">{noteError}</div>}
              {attachmentError && <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-[11px] text-rose-800">{attachmentError}</div>}

              {/* Tickets details */}
              {activeCases.length === 0 ? (
                <div className="text-center py-6 text-slate-400">
                  {lang === 'ar' ? 'لا توجد شكاوى أو تذاكر دعم مسجلة.' : 'No logged support tickets.'}
                </div>
              ) : (
                <div className="space-y-4">
                  {activeCases.map(cCase => (
                    <div key={cCase.id} className="border border-slate-150 rounded-xl p-4 space-y-3 bg-white">
                      <div className="flex justify-between items-center">
                        <span className="font-mono font-bold text-slate-800 text-xs">{cCase.id}</span>
                        <div className="flex items-center gap-2">
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            cCase.status === 'resolved' || cCase.status === 'closed' ? 'bg-emerald-50 text-emerald-600' : 'bg-rose-50 text-rose-600'
                          }`}>
                            {t[`case_status_${cCase.status}` as keyof typeof t] || cCase.status}
                          </span>
                        </div>
                      </div>

                      <div className="text-xs text-slate-600 space-y-1 bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                        <div>
                          <span className="text-slate-400">{t.case_type}:</span>
                          <span className="font-semibold text-slate-700 mr-1">
                            {t[`case_type_${cCase.type}` as keyof typeof t] || cCase.type}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400">{t.assignee}:</span>
                          <span className="font-semibold text-slate-700 mr-1">{cCase.assignee}</span>
                        </div>
                        <div>
                          <span className="text-slate-400">{lang === 'ar' ? 'التفاصيل:' : 'Details:'}</span>
                          <span className="text-slate-700 mr-1">{cCase.notes}</span>
                        </div>
                      </div>

                      {/* Ticket custom notes timeline */}
                      <div className="space-y-2">
                        <span className="text-[11px] font-bold text-slate-500 block">سجل الإجراءات المتبعة:</span>
                        {cCase.timeline.map(tl => (
                          <div key={tl.id} className="text-[11px] border-r-2 border-slate-200 pr-2 py-0.5 mr-1 bg-slate-50/50 p-1.5 rounded">
                            <span className="font-semibold text-slate-700 block">{tl.note}</span>
                            <span className="text-[9px] text-slate-400 mt-0.5 block">{tl.actor} · {new Date(tl.timestamp).toLocaleTimeString()}</span>
                          </div>
                        ))}
                      </div>

                      {/* Update ticket status dropdown and add comment */}
                      <div className="flex gap-2 items-center border-t border-slate-100 pt-3 flex-wrap">
                        <label className={`px-3 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded cursor-pointer ${uploadingCaseId === cCase.id ? 'opacity-50 pointer-events-none' : ''}`}>
                          {uploadingCaseId === cCase.id ? 'جاري الرفع...' : 'إرفاق ملف'}
                          <input type="file" className="hidden" disabled={uploadingCaseId === cCase.id} onChange={async e => {
                            const input = e.currentTarget;
                            const file = input.files?.[0];
                            if (!file) return;
                            setAttachmentError('');
                            try {
                              setUploadingCaseId(cCase.id);
                              const saved = await serviceAttachmentsApi.upload(cCase.id, file);
                              setCaseAttachments(previous => ({ ...previous, [cCase.id]: [saved, ...(previous[cCase.id] || [])] }));
                            } catch (err) {
                              console.error('[SERVICE ATTACHMENT]', err);
                              setAttachmentError(err instanceof Error ? err.message : (lang === 'ar' ? 'تعذر حفظ المرفق.' : 'Could not save attachment.'));
                            } finally { setUploadingCaseId(''); input.value = ''; }
                          }} />
                        </label>
                        {(caseAttachments[cCase.id] || []).length > 0 && (
                          <div className="w-full rounded-lg bg-slate-50 p-2 space-y-1.5">
                            <span className="block text-[10px] font-bold text-slate-500">{lang === 'ar' ? 'المرفقات المحفوظة' : 'Saved attachments'}</span>
                            {(caseAttachments[cCase.id] || []).map((attachment: any) => (
                              <div key={attachment.id} className="w-full flex items-center justify-between gap-2 rounded px-2 py-1 text-[10px]">
                                <span className="min-w-0 truncate text-slate-600">{String(attachment.file_path || '').split('/').pop()?.replace(/^[0-9a-f-]{20,}-/i, '') || (lang === 'ar' ? 'ملف مرفق' : 'Attachment')}</span>
                                {attachmentUrls[attachment.id] ? (
                                  <a href={attachmentUrls[attachment.id]} target="_blank" rel="noopener noreferrer" className="shrink-0 text-blue-700 hover:underline">{lang === 'ar' ? 'فتح الرابط المؤقت' : 'Open temporary link'}</a>
                                ) : (
                                  <button type="button" disabled={openingAttachmentId === attachment.id} onClick={() => void handleOpenAttachment(cCase.id, attachment)} className="shrink-0 text-blue-700 hover:underline disabled:opacity-50">
                                    {openingAttachmentId === attachment.id ? (lang === 'ar' ? 'جارٍ التجهيز...' : 'Preparing...') : (lang === 'ar' ? 'إنشاء رابط فتح' : 'Prepare open link')}
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                        {(() => {
                          const nextStatus: Partial<Record<ServiceCase['status'], ServiceCase['status']>> = {
                            open: 'assigned', assigned: 'inprogress', inprogress: 'resolved', resolved: 'closed'
                          };
                          const next = nextStatus[cCase.status];
                          const statusLabel = (status: ServiceCase['status']) => t[`case_status_${status}` as keyof typeof t] || status;
                          return (
                            <div className="flex items-center gap-2">
                              <span className="text-[10px] text-slate-500">{statusLabel(cCase.status)}</span>
                              {next && <button
                                type="button"
                                disabled={caseStatusBusyId === cCase.id}
                                onClick={async () => {
                                  setCaseActionError('');
                                  setCaseStatusBusyId(cCase.id);
                                  try { await onUpdateCaseStatus(cCase.id, next); }
                                  catch (error) { console.error('[SERVICE CASE TRANSITION]', error); setCaseActionError(error instanceof Error ? error.message : (lang === 'ar' ? 'تعذر نقل الحالة. تحقق من تسلسل الحالات وصلاحياتك.' : 'Status transition failed. Check the workflow and your permissions.')); }
                                  finally { setCaseStatusBusyId(null); }
                                }}
                                className="px-2.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-lg text-[10px] font-semibold disabled:opacity-50"
                              >
                                {caseStatusBusyId === cCase.id ? (lang === 'ar' ? 'جارٍ التحديث...' : 'Updating...') : (lang === 'ar' ? `التالي: ${statusLabel(next)}` : `Next: ${statusLabel(next)}`)}
                              </button>}
                            </div>
                          );
                        })()}

                        {/* Add note field */}
                        <div className="flex-1 flex gap-1.5">
                          <input
                            type="text"
                            placeholder={t.add_timeline_note}
                            value={activeCaseIdForNote === cCase.id ? newNoteText : ''}
                            onChange={(e) => {
                              setActiveCaseIdForNote(cCase.id);
                              setNewNoteText(e.target.value);
                            }}
                            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void handleAddNote(cCase.id); } }}
                            className="flex-1 bg-white border border-slate-200 rounded p-1.5 text-xs outline-none focus:border-emerald-500"
                          />
                          <button
                            onClick={() => void handleAddNote(cCase.id)}
                            disabled={noteSavingCaseId === cCase.id || !newNoteText.trim()}
                            className="px-3 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold rounded disabled:opacity-50"
                          >
                            {noteSavingCaseId === cCase.id ? (lang === 'ar' ? 'جارٍ الحفظ...' : 'Saving...') : t.save_note}
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Global Timeline (Timeline SubTab) */}
      {currentSubTab === 'timeline' && selectedSerial && (
        <div className="backdrop-blur-md bg-white/70 border border-white/40 p-6 rounded-2xl shadow-sm">
          {renderTraceTimeline(selectedSerial)}
        </div>
      )}

      {currentSubTab === 'timeline' && !selectedSerial && (
        <div className="backdrop-blur-md bg-white/70 border border-white/40 p-6 rounded-2xl shadow-sm text-center py-10 text-slate-400 text-sm">
          {lang === 'ar' ? 'برجاء البحث عن منتج لعرض مخططه الزمني.' : 'Please search for a product to view its timeline.'}
        </div>
      )}
    </div>
  );
}
