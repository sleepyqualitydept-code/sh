/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { 
  Factory, 
  ShieldCheck, 
  PhoneCall, 
  RefreshCw, 
  Printer, 
  CheckCircle2, 
  Clock, 
  ChevronRight,
  TrendingUp,
  Sliders,
  ClipboardList,
  Package,
  Wrench,
  Users,
  FileBarChart2,
  Settings,
  MessageSquare
} from 'lucide-react';
import { Language, translations } from '../utils/translations.ts';
import { ProductionOrder, Serial, ServiceCase, ReplacementCase } from '../utils/store.ts';
import { notificationsApi, SleepeeNotification } from '../api/notificationsApi.ts';
import { supabase } from '../lib/supabase.ts';

interface DashboardViewProps {
  orders: ProductionOrder[];
  serials: Serial[];
  cases: ServiceCase[];
  replacements: ReplacementCase[];
  lang: Language;
  onNavigateTo: (tab: string) => void;
  currentRole: string;
  userId: string | null;
}

export default function DashboardView({ 
  orders, 
  serials, 
  cases, 
  replacements, 
  lang,
  onNavigateTo,
  currentRole,
  userId
}: DashboardViewProps) {
  const t = translations[lang];
  const canSeeProduction = ['Administrator', 'Production Manager', 'Production Operator'].includes(currentRole);
  const canSeePrinting = ['Administrator', 'Production Manager', 'Printing Operator', 'Read Only User'].includes(currentRole);
  const canSeeWarranty = ['Administrator', 'Customer Service User', 'Warranty Manager', 'Read Only User'].includes(currentRole);
  const canSeeCustomerService = ['Administrator', 'Customer Service User'].includes(currentRole);
  const canAuthorProduction = ['Administrator', 'Production Manager'].includes(currentRole);
  const canManageEngineering = ['Administrator', 'Production Manager'].includes(currentRole);
  const canSeeReports = ['Administrator', 'Production Manager', 'Customer Service User', 'Warranty Manager', 'Read Only User'].includes(currentRole);

  const [recentOperations, setRecentOperations] = useState<SleepeeNotification[]>([]);
  const [activityLoading, setActivityLoading] = useState(false);
  const [activityError, setActivityError] = useState('');

  useEffect(() => {
    let active = true;
    const refreshRecent = async () => {
      if (!userId || !supabase) {
        if (active) { setRecentOperations([]); setActivityError(userId ? (lang === 'ar' ? 'اتصال Supabase غير مهيأ.' : 'Supabase is not configured.') : ''); }
        return;
      }
      if (active) setActivityLoading(true);
      try {
        const rows = await notificationsApi.getRecent(8);
        if (active) { setRecentOperations(rows); setActivityError(''); }
      } catch (error) {
        console.warn('[DASHBOARD ACTIVITY] Could not load recent operations.', error);
        if (active) setActivityError(lang === 'ar' ? 'سجل العمليات غير متاح. تحقق من نشر Migration 017 وسياسات RLS.' : 'Recent operations are unavailable. Confirm Migration 017 and RLS.');
      } finally { if (active) setActivityLoading(false); }
    };
    void refreshRecent();
    if (!userId || !supabase) return () => { active = false; };
    const client = supabase;
    const channel = client.channel(`sleepee-dashboard-activity-${userId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'sleepee_notifications', filter: `recipient_user_id=eq.${userId}` }, () => { void refreshRecent(); })
      .subscribe();
    return () => { active = false; void client.removeChannel(channel); };
  }, [userId, lang]);

  const quickActions = [
    ...(canSeeProduction ? [{ label: lang === 'ar' ? 'تخطيط الإنتاج' : 'Production planning', path: '/production/planning', icon: ClipboardList }] : []),
    ...(canAuthorProduction ? [{ label: lang === 'ar' ? 'إدخال أمر إنتاج' : 'Create production order', path: '/production/wizard', icon: Factory }] : []),
    ...(canManageEngineering ? [{ label: lang === 'ar' ? 'هندسة المنتج وBOM' : 'Product engineering & BOM', path: '/manufacturing-engineering', icon: Wrench }, { label: lang === 'ar' ? 'المواد والمشتريات' : 'Materials & procurement', path: '/supply-chain', icon: Package }] : []),
    ...(canSeePrinting ? [{ label: lang === 'ar' ? 'مركز الطباعة' : 'Printing center', path: '/printing/queue', icon: Printer }] : []),
    ...(canSeeCustomerService ? [{ label: lang === 'ar' ? 'ملف العميل 360' : 'Customer 360', path: '/customer-service/customers', icon: Users }, { label: lang === 'ar' ? 'حالات الخدمة' : 'Service cases', path: '/customer-service/cases', icon: MessageSquare }, { label: lang === 'ar' ? 'طلبات الاستبدال' : 'Replacement requests', path: '/replacement/requests', icon: RefreshCw }] : []),
    ...(canSeeWarranty ? [{ label: lang === 'ar' ? 'إدارة الضمان' : 'Warranty workspace', path: '/warranty/dashboard', icon: ShieldCheck }] : []),
    ...(canSeeReports ? [{ label: lang === 'ar' ? 'التقارير والتحليلات' : 'Reports & analytics', path: '/reports/production', icon: FileBarChart2 }] : []),
    ...(currentRole === 'Administrator' ? [{ label: lang === 'ar' ? 'المستخدمون والصلاحيات' : 'Users & access', path: '/admin/users', icon: Settings }] : [])
  ];

  // Calculated stats
  const totalOrders = orders.length;
  const completedOrders = orders.filter(o => o.status === 'completed').length;
  const activeOrders = orders.filter(o => o.status === 'in_production' || o.status === 'approved').length;
  const totalSerials = serials.length;
  const activeWarranties = serials.filter(s => s.warrantyActive).length;
  const openCases = cases.filter(c => c.status !== 'closed' && c.status !== 'resolved').length;

  const completionRate = totalOrders > 0 ? Math.round((completedOrders / totalOrders) * 100) : 0;

  // Recent cases for table
  const recentCases = [...cases].filter(item => item.status !== 'resolved' && item.status !== 'closed').sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).slice(0, 5);

  // Printer connectivity is intentionally not inferred from queued serials.
  const pendingPrints = serials.filter(s => s.status === 'generated').length;
  const todayLabel = new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG' : 'en-GB', { year: 'numeric', month: 'long', day: 'numeric' }).format(new Date());

  return (
    <div className="erp-dashboard space-y-5">
      {/* Role-scoped operational cockpit header */}
      <div className="erp-dashboard-page-head">
        <div>
          <h2 className="text-2xl font-bold text-slate-800 tracking-tight">{t.dashboard}</h2>
          <p className="text-sm text-slate-500 mt-1">{t.subTitle}</p>
        </div>
        <div className="erp-dashboard-date">
          <Clock className="w-4 h-4 text-emerald-600" />
          <span>{todayLabel}</span>
        </div>
      </div>

      {/* Role-aware quick actions route only to workspaces allowed for the current role. */}
      <section className="erp-dashboard-quick-actions rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-800">{lang === 'ar' ? 'إجراءات سريعة' : 'Quick Actions'}</h3>
          <span className="text-[10px] text-slate-400">{lang === 'ar' ? 'حسب صلاحيات الدور' : 'Based on your role'}</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
          {quickActions.map((action) => {
            const ActionIcon = action.icon;
            return <button key={action.path} type="button" onClick={() => onNavigateTo(action.path)} className="flex items-center gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3 py-3 text-start text-[11px] font-semibold text-slate-700 transition-colors hover:border-emerald-200 hover:bg-emerald-50">
              <ActionIcon className="h-4 w-4 shrink-0 text-emerald-600" /><span>{action.label}</span>
            </button>;
          })}
        </div>
      </section>

      {/* Recent operational events come from the recipient-scoped notification stream; no mock/static activity is shown. */}
      <section className="erp-dashboard-activity rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h3 className="text-sm font-bold text-slate-800">{lang === 'ar' ? 'آخر العمليات' : 'Recent Operations'}</h3>
          <span className="text-[10px] text-slate-400">{lang === 'ar' ? 'من سجل الأحداث الفعلي' : 'From the operational event feed'}</span>
        </div>
        {activityLoading && recentOperations.length === 0 ? <p className="py-5 text-center text-xs text-slate-400">{lang === 'ar' ? 'جارٍ تحميل العمليات...' : 'Loading recent operations...'}</p> : null}
        {activityError ? <p role="alert" className="rounded-lg bg-amber-50 p-3 text-[11px] text-amber-800">{activityError}</p> : null}
        {!activityLoading && !activityError && recentOperations.length === 0 ? <p className="py-5 text-center text-xs text-slate-400">{lang === 'ar' ? 'لا توجد عمليات مسجلة بعد.' : 'No recent operational events.'}</p> : null}
        {recentOperations.length > 0 && <div className="divide-y divide-slate-100">
          {recentOperations.map((item) => <button key={item.id} type="button" onClick={() => item.action_path.startsWith('/') && !item.action_path.startsWith('//') && onNavigateTo(item.action_path)} className="flex w-full items-start justify-between gap-3 py-3 text-start hover:bg-slate-50">
            <span className="min-w-0"><span className="block text-xs font-semibold text-slate-800">{lang === 'ar' ? ({ production_order: 'تحديث في أمر إنتاج', service_case: 'تحديث في حالة خدمة', replacement: 'تحديث في طلب استبدال', print_job: 'تحديث مهمة طباعة', warranty_activation: 'تسجيل تفعيل ضمان' } as Record<string, string>)[item.notification_type] || item.title : item.title}</span>{item.body && <span className="mt-1 block text-[11px] text-slate-500">{item.body}</span>}</span>
            <span className="shrink-0 text-[9px] text-slate-400">{new Date(item.created_at).toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-US')}</span>
          </button>)}
        </div>}
      </section>

      {/* KPI Stats Grid */}
      <div className="erp-dashboard-kpis grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Production KPIs are limited to roles with the production workspace. */}
        {canSeeProduction && <div 
          onClick={() => onNavigateTo('/production/orders')}
          className="cursor-pointer backdrop-blur-md bg-white/70 border border-white/40 p-5 rounded-2xl shadow-sm hover:shadow-md transition-all duration-300 flex justify-between items-start"
        >
          <div className="space-y-2">
            <span className="text-xs text-slate-500 font-medium">{t.kpi_orders}</span>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold text-slate-800 font-mono">{totalOrders}</span>
              <span className="text-xs text-emerald-600 font-mono font-semibold">+{activeOrders} active</span>
            </div>
            <p className="text-[11px] text-slate-400">{t.kpi_orders_desc}</p>
          </div>
          <div className="p-3 bg-emerald-50 text-emerald-600 rounded-xl">
            <Factory className="w-5 h-5" />
          </div>
        </div>}

        {/* Generated serials are visible only to production roles. */}
        {canSeeProduction && <div 
          onClick={() => onNavigateTo('/serialization/search')}
          className="cursor-pointer backdrop-blur-md bg-white/70 border border-white/40 p-5 rounded-2xl shadow-sm hover:shadow-md transition-all duration-300 flex justify-between items-start"
        >
          <div className="space-y-2">
            <span className="text-xs text-slate-500 font-medium">{t.kpi_serials}</span>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold text-slate-800 font-mono">{totalSerials}</span>
              {pendingPrints > 0 && (
                <span className="text-xs text-amber-600 font-mono font-semibold">{pendingPrints} {lang === 'ar' ? 'بانتظار تأكيد الطباعة' : 'awaiting print confirmation'}</span>
              )}
            </div>
            <p className="text-[11px] text-slate-400">{t.kpi_serials_desc}</p>
          </div>
          <div className="p-3 bg-indigo-50 text-indigo-600 rounded-xl">
            <Printer className="w-5 h-5" />
          </div>
        </div>}

        {/* Print workload is only visible to users who can open the printing workspace. */}
        {canSeePrinting && <div
          onClick={() => onNavigateTo('/printing/queue')}
          className="cursor-pointer backdrop-blur-md bg-white/70 border border-white/40 p-5 rounded-2xl shadow-sm hover:shadow-md transition-all duration-300 flex justify-between items-start"
        >
          <div className="space-y-2">
            <span className="text-xs text-slate-500 font-medium">{lang === 'ar' ? 'ملصقات بانتظار تأكيد الطباعة' : 'Labels awaiting print confirmation'}</span>
            <div className="text-2xl font-bold text-slate-800 font-mono">{pendingPrints}</div>
            <p className="text-[11px] text-slate-400">{lang === 'ar' ? 'لا يعتبر توليد السيريال طباعة ناجحة' : 'Serial generation is not a successful print'}</p>
          </div>
          <div className="p-3 bg-violet-50 text-violet-600 rounded-xl"><Printer className="w-5 h-5" /></div>
        </div>}

        {/* Warranty KPIs are visible only to warranty-capable roles. */}
        {canSeeWarranty && <div 
          onClick={() => onNavigateTo('/warranty/dashboard')}
          className="cursor-pointer backdrop-blur-md bg-white/70 border border-white/40 p-5 rounded-2xl shadow-sm hover:shadow-md transition-all duration-300 flex justify-between items-start"
        >
          <div className="space-y-2">
            <span className="text-xs text-slate-500 font-medium">{t.kpi_warranty}</span>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold text-slate-800 font-mono">{activeWarranties}</span>
              <span className="text-xs text-emerald-600 font-mono font-semibold">
                {totalSerials > 0 ? Math.round((activeWarranties / totalSerials) * 100) : 0}% rate
              </span>
            </div>
            <p className="text-[11px] text-slate-400">{t.kpi_warranty_desc}</p>
          </div>
          <div className="p-3 bg-sky-50 text-sky-600 rounded-xl">
            <ShieldCheck className="w-5 h-5" />
          </div>
        </div>}

        {/* Customer names and case counts remain within the Customer Service workspace. */}
        {canSeeCustomerService && <div 
          onClick={() => onNavigateTo('/customer-service/cases')}
          className="cursor-pointer backdrop-blur-md bg-white/70 border border-white/40 p-5 rounded-2xl shadow-sm hover:shadow-md transition-all duration-300 flex justify-between items-start"
        >
          <div className="space-y-2">
            <span className="text-xs text-slate-500 font-medium">{t.kpi_cases}</span>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold text-slate-800 font-mono">{openCases}</span>
              <span className="text-xs text-red-500 font-mono font-semibold">{cases.filter(c => c.status === 'open').length} new</span>
            </div>
            <p className="text-[11px] text-slate-400">{t.kpi_cases_desc}</p>
          </div>
          <div className="p-3 bg-rose-50 text-rose-600 rounded-xl">
            <PhoneCall className="w-5 h-5" />
          </div>
        </div>}
      </div>

      {/* Only show operational panels the current role can open. Customer case details are restricted to Customer Service and Administrator. */}
      {(canSeePrinting || canSeeCustomerService) && <div className={`grid grid-cols-1 ${canSeePrinting && canSeeCustomerService ? 'lg:grid-cols-3' : ''} gap-6`}>
        {/* Printer monitor is shown only when the role can open the printing workspace. */}
        {canSeePrinting && <div className={`backdrop-blur-md bg-white/70 border border-slate-200 p-6 rounded-2xl shadow-sm space-y-4 ${canSeeCustomerService ? 'lg:col-span-1' : 'lg:col-span-3'} flex flex-col justify-between`}>
          <div>
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-800 flex items-center gap-2">
                <Printer className="w-5 h-5 text-emerald-600" />
                <span>{t.printer_status}</span>
              </h3>
              <span className="flex items-center gap-1.5 text-xs text-amber-700 font-semibold bg-amber-50 px-2 py-1 rounded-full">
                <span className="w-2 h-2 bg-amber-500 rounded-full"></span>
                <span>{lang === 'ar' ? 'الاتصال غير متحقق' : 'Connection not verified'}</span>
              </span>
            </div>

            <div className="py-6 flex flex-col items-center justify-center text-center space-y-3">
              <div className="w-20 h-20 bg-emerald-50 rounded-full flex items-center justify-center text-emerald-600">
                <Sliders className="w-10 h-10" />
              </div>
              <div>
                <h4 className="text-sm font-semibold text-slate-700">{lang === 'ar' ? 'طابعة باركود زيبرا ZD220' : 'Zebra ZD220 Thermal'}</h4>
                <p className="text-xs text-slate-400 mt-1">{lang === 'ar' ? 'الطابعة المستهدفة: Zebra ZD220 · لم يتم التحقق من الاتصال الفعلي' : 'Target printer: Zebra ZD220 · Physical connection not verified'}</p>
              </div>
            </div>

            <div className="space-y-2 bg-slate-50/50 p-4 rounded-xl border border-slate-100 text-xs text-slate-600 font-mono">
              <div className="flex justify-between">
                <span>{lang === 'ar' ? 'سيريالات لم يثبت اكتمال طباعتها:' : 'Serials without confirmed print:'}</span>
                <span className="font-bold text-slate-800">{pendingPrints}</span>
              </div>
              <div className="flex justify-between">
                <span>{lang === 'ar' ? 'معدل إكمال أوامر الإنتاج:' : 'Production order completion rate:'}</span>
                <span className="font-bold text-slate-800">{completionRate}%</span>
              </div>
              <div className="flex justify-between">
                <span>{lang === 'ar' ? 'حالة تكامل الطباعة:' : 'Print integration:'}</span>
                <span className="text-amber-700 font-bold">{lang === 'ar' ? 'بانتظار اختبار Zebra فعلي' : 'Awaiting physical Zebra test'}</span>
              </div>
            </div>
          </div>

          <button 
            onClick={() => onNavigateTo('/printing/queue')}
            className="w-full py-2.5 mt-4 text-xs font-semibold text-center text-emerald-700 bg-emerald-50 hover:bg-emerald-100 transition-colors rounded-xl"
          >
            {t.printStation}
          </button>
        </div>}

        {/* Support Case tracker */}
        {canSeeCustomerService && <div className={`backdrop-blur-md bg-white/70 border border-slate-200 p-6 rounded-2xl shadow-sm space-y-4 ${canSeePrinting ? 'lg:col-span-2' : 'lg:col-span-3'}`}>
          <div className="flex justify-between items-center border-b border-slate-100 pb-3">
            <h3 className="text-base font-bold text-slate-800 flex items-center gap-2">
              <PhoneCall className="w-5 h-5 text-emerald-600" />
              <span>{t.cs_dashboard}</span>
            </h3>
            <button 
              onClick={() => onNavigateTo('/customer-service/cases')}
              className="text-xs text-emerald-600 hover:text-emerald-700 font-semibold flex items-center gap-1"
            >
              <span>{lang === 'ar' ? 'عرض الكل' : 'View All'}</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {recentCases.length === 0 ? (
            <div className="text-center py-8 text-slate-400 text-sm">
              {lang === 'ar' ? 'لا توجد تذاكر دعم فني نشطة حالياً.' : 'No active support tickets found.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-slate-600 text-right">
                <thead>
                  <tr className="border-b border-slate-100 text-[11px] text-slate-400 uppercase">
                    <th className="pb-2">{lang === 'ar' ? 'رقم التذكرة' : 'Case No.'}</th>
                    <th className="pb-2">{lang === 'ar' ? 'العميل' : 'Customer'}</th>
                    <th className="pb-2">{t.case_type}</th>
                    <th className="pb-2">{t.status}</th>
                    <th className="pb-2">{lang === 'ar' ? 'التوقيت' : 'Time'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {recentCases.map((csCase) => (
                    <tr key={csCase.id} className="hover:bg-slate-50/50 transition-colors">
                      <td className="py-3 font-mono font-bold text-slate-800">{csCase.id}</td>
                      <td className="py-3">{csCase.customerName}</td>
                      <td className="py-3 text-xs">
                        {t[`case_type_${csCase.type}` as keyof typeof t] || csCase.type}
                      </td>
                      <td className="py-3">
                        <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                          csCase.status === 'resolved' || csCase.status === 'closed'
                            ? 'bg-emerald-50 text-emerald-600'
                            : 'bg-amber-50 text-amber-600'
                        }`}>
                          {t[`case_status_${csCase.status}` as keyof typeof t] || csCase.status}
                        </span>
                      </td>
                      <td className="py-3 text-xs font-mono text-slate-400">
                        {new Date(csCase.createdAt).toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-US')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>}
      </div>}
    </div>
  );
}
