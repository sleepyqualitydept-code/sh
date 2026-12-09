/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { 
  BrowserRouter, 
  Routes, 
  Route, 
  Navigate, 
  useNavigate, 
  useLocation 
} from 'react-router-dom';
import { 
  Globe, 
  User, 
  ChevronDown, 
  Clock, 
  ShieldCheck,
  Building,
  Menu,
  Factory,
  Database,
  Hash,
  Printer,
  Sliders,
  Users,
  FileText,
  RefreshCw,
  FileBarChart2,
  Settings,
  Sun,
  Moon,
  Search,
  LogOut
} from 'lucide-react';

import { supabase, isSupabaseConfigured } from './lib/supabase.ts';
import { AuthProvider } from './context/AuthContext.tsx';
import { useAuth } from './context/AuthContext.tsx';
import ProtectedRoute from './components/ProtectedRoute.tsx';
import DatabaseNotDeployedScreen from './components/DatabaseNotDeployedScreen.tsx';
import DatabaseStatusView from './components/DatabaseStatusView.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { Language, translations } from './utils/translations.ts';
import { 
  Brand, 
  ProductModel, 
  ProductionOrder, 
  ProductionBatch, 
  Serial, 
  WarrantyPolicy, 
  ServiceCase, 
  ReplacementCase, 
  AuditLog,
  Customer
} from './utils/store.ts';

// Import Real APIs
import { brandsApi } from './api/brandsApi.ts';
import { categoriesApi } from './api/categoriesApi.ts';
import { modelsApi } from './api/modelsApi.ts';
import { productionOrdersApi } from './api/productionOrdersApi.ts';
import { batchesApi } from './api/batchesApi.ts';
import { serialNumbersApi } from './api/serialNumbersApi.ts';
import { warrantyPoliciesApi } from './api/warrantyPoliciesApi.ts';
import { customersApi } from './api/customersApi.ts';
import { serviceCasesApi } from './api/serviceCasesApi.ts';
import { replacementsApi } from './api/replacementsApi.ts';
import { auditLogsApi } from './api/auditLogsApi.ts';
import { productSizesApi } from './api/productSizesApi.ts';
import { productTypesApi } from './api/productTypesApi.ts';
import { labelTemplatesApi } from './api/labelTemplatesApi.ts';

// Import Modular Views & Modals
import Sidebar from './components/Sidebar.tsx';
import DashboardView from './components/DashboardView.tsx';
import ProductionView from './components/ProductionView.tsx';
import PrintView from './components/PrintView.tsx';
import WarrantyView from './components/WarrantyView.tsx';
import CustomerServiceView from './components/CustomerServiceView.tsx';
import ReplacementsView from './components/ReplacementsView.tsx';
import ReportsView from './components/ReportsView.tsx';
import AdminView from './components/AdminView.tsx';
import MasterDataView from './components/MasterDataView.tsx';
import SerializationView from './components/SerializationView.tsx';
import PublicPortalView from './components/PublicPortalView.tsx';
import GlobalSearchModal from './components/GlobalSearchModal.tsx';
import NotificationsBell from './components/NotificationsBell.tsx';
import LabelDesignerView from './components/LabelDesignerView.tsx';
import ManufacturingEngineeringView from './components/ManufacturingEngineeringView.tsx';
import ProductionWizardView from './components/ProductionWizardView.tsx';
import SupplyChainPlanningView from './components/SupplyChainPlanningView.tsx';
import EngineeringReviewView from './components/EngineeringReviewView.tsx';

function AppContent() {
  const { user, session, loading: authLoading, dbHealth, signIn, signUp, signOut, checkHealth } = useAuth();
  
  // App states
  const [lang, setLang] = useState<Language>('ar');
  const [currentSubTab, setCurrentSubTab] = useState<string>('dashboard-home');
  const [fontSize, setFontSize] = useState<number>(14);
  const [isDarkMode, setIsDarkMode] = useState<boolean>(false);
  const [isSearchOpen, setIsSearchOpen] = useState<boolean>(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState<boolean>(false);

  // Authentication UI states
  const [isSignUpMode, setIsSignUpMode] = useState<boolean>(false);
  const [authEmail, setAuthEmail] = useState<string>('');
  const [authPassword, setAuthPassword] = useState<string>('');
  const [authName, setAuthName] = useState<string>('');
  const [authError, setAuthError] = useState<string>('');
  const [authSuccess, setAuthSuccess] = useState<string>('');

  // Database lists (Strictly from Supabase - Zero Mock Data)
  const [brands, setBrands] = useState<Brand[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [models, setModels] = useState<ProductModel[]>([]);
  const [productSizes, setProductSizes] = useState<string[]>([]);
  const [productTypes, setProductTypes] = useState<any[]>([]);
  const [orders, setOrders] = useState<ProductionOrder[]>([]);
  const [batches, setBatches] = useState<ProductionBatch[]>([]);
  const [serials, setSerials] = useState<Serial[]>([]);
  const [policies, setPolicies] = useState<WarrantyPolicy[]>([]);
  const [cases, setCases] = useState<ServiceCase[]>([]);
  const [replacements, setReplacements] = useState<ReplacementCase[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const dataScopeUserIdRef = useRef<string | null>(null);

  // Prevent one signed-in account's cached in-memory view state from appearing
  // after sign-out or when a different user authenticates in the same tab.
  useEffect(() => {
    const nextUserId = user?.id || null;
    if (dataScopeUserIdRef.current === nextUserId) return;
    dataScopeUserIdRef.current = nextUserId;
    setBrands([]);
    setCategories([]);
    setModels([]);
    setProductSizes([]);
    setProductTypes([]);
    setOrders([]);
    setBatches([]);
    setSerials([]);
    setPolicies([]);
    setCases([]);
    setReplacements([]);
    setAuditLogs([]);
    setCustomers([]);
  }, [user?.id]);

  const t = translations[lang];
  const location = useLocation();
  const navigate = useNavigate();

  // Consistent workspace shortcuts: Ctrl/Cmd+K opens global search; Escape closes overlays.
  useEffect(() => {
    const handleWorkspaceShortcut = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isTyping = target && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setIsSearchOpen(true);
      } else if (event.key === 'Escape') {
        setIsSearchOpen(false);
        setIsSidebarOpen(false);
      } else if (!isTyping && event.key === '/') {
        event.preventDefault();
        setIsSearchOpen(true);
      }
    };
    window.addEventListener('keydown', handleWorkspaceShortcut);
    return () => window.removeEventListener('keydown', handleWorkspaceShortcut);
  }, []);

  // Global audit trail recorder
  const logAudit = async (action: string, details: string, recordId?: string, tableName = 'application') => {
    try {
      if (!recordId) {
        console.warn(`[AUDIT] ${action} skipped because a real record id was not supplied.`);
        return;
      }
      await auditLogsApi.recordApplicationEvent({
        tableName,
        recordId,
        actionType: (action.startsWith('DELETE') || action.endsWith('_DELETED'))
          ? 'DELETE'
          : (action.startsWith('CREATE') || action.startsWith('ADD_') || action.endsWith('_CREATED') || action.endsWith('_DUPLICATED') || action === 'PRINT_REQUESTED' || action === 'REPRINT_REQUESTED')
            ? 'INSERT'
            : 'UPDATE',
        details: { action, details }
      });
      const updatedLogs = await auditLogsApi.getAll();
      setAuditLogs(updatedLogs);
    } catch (err) {
      console.error(`[AUDIT] Failed to persist ${action} through the authoritative RPC.`, err);
    }
  };

  // Load complete relational data from Supabase
  const loadDatabaseData = async () => {
    if (!isSupabaseConfigured || !dbHealth?.hasCoreTables) return;

    const loadModule = async (name: string, apiCall: () => Promise<any>, setter: (data: any) => void) => {
      try {
        const data = await apiCall();
        if (data !== undefined && data !== null) {
          setter(data);
        }
      } catch (err) {
        console.error(`[API LOAD ERROR] Failed to load table/API: ${name}`, err);
      }
    };

    await loadModule('brands', () => brandsApi.getAll(), setBrands);
    await loadModule('categories', () => categoriesApi.getAll(), setCategories);
    await loadModule('models', () => modelsApi.getAll(), setModels);
    await loadModule('productSizes', () => productSizesApi.getAll(), (sizes) => {
      setProductSizes(sizes.map((s: any) => s.size_value));
    });
    await loadModule('productTypes', () => productTypesApi.getAll(), setProductTypes);
    await loadModule('productionOrders', () => productionOrdersApi.getAll(), (data) => setOrders(data || []));
    await loadModule('batches', () => batchesApi.getAll(), (data) => setBatches(data || []));
    await loadModule('serialNumbers', () => serialNumbersApi.getAll(), (data) => setSerials(data || []));
    await loadModule('warrantyPolicies', () => warrantyPoliciesApi.getAll(), setPolicies);
    await loadModule('customers', () => customersApi.getAll(), (data) => setCustomers(data || []));
    await loadModule('serviceCases', () => serviceCasesApi.getAll(), (data) => setCases(data || []));
    await loadModule('replacements', () => replacementsApi.getAll(), (data) => setReplacements(data || []));
    await loadModule('auditLogs', () => auditLogsApi.getAll(), (data) => setAuditLogs(data || []));
  };

  useEffect(() => {
    if (user && supabase && dbHealth?.hasCoreTables) {
      loadDatabaseData();

      const runChannel = supabase
        .channel('sleepee-realtime-room')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'production_orders' }, () => {
          loadDatabaseData();
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'production_batches' }, () => {
          loadDatabaseData();
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'service_cases' }, () => {
          loadDatabaseData();
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'replacement_requests' }, () => {
          loadDatabaseData();
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'serial_numbers' }, () => {
          loadDatabaseData();
        })
        .subscribe();

      return () => {
        if (supabase) supabase.removeChannel(runChannel);
      };
    }
  }, [user, dbHealth]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthSuccess('');

    try {
      if (isSignUpMode) {
        await signUp(authEmail, authPassword, authName);
        setAuthSuccess(lang === 'ar'
          ? 'تم إنشاء الحساب. سيظل دون صلاحية تشغيل حتى يعيّن المسؤول الدور المناسب.'
          : 'Account created. It will remain unassigned until an Administrator assigns a role.');
      } else {
        await signIn(authEmail, authPassword);
      }
    } catch (err: any) {
      setAuthError(err.message || 'Authentication failed');
    }
  };

  const handleAddOrder = async (lines: any[], salesChannel: string) => {
    const newOrder = await productionOrdersApi.createOrder(lines, salesChannel);
    const updatedOrders = await productionOrdersApi.getAll();
    setOrders(updatedOrders);
    // create_production_order_v1 writes its audit event atomically in PostgreSQL.
    return newOrder;
  };

  const handleUpdateOrderStatus = async (orderId: string, newStatus: ProductionOrder['status']) => {
    const updatedOrder = await productionOrdersApi.updateStatus(orderId, newStatus, user?.id);
    const updatedOrders = await productionOrdersApi.getAll();
    setOrders(updatedOrders);
    // The guarded database RPC writes the authoritative audit event in the same transaction.
    return updatedOrder;
  };

  const handleCreateBatch = async (orderId: string, allocations?: Array<{ production_order_line_id: string; quantity: number }>) => {
    const newBatch = await batchesApi.createBatch(orderId, allocations);
    const [updatedBatches, updatedOrders] = await Promise.all([batchesApi.getAll(), productionOrdersApi.getAll()]);
    setBatches(updatedBatches);
    setOrders(updatedOrders);
    // The RPC records the order transition and batch allocations atomically.
    return newBatch;
  };

  const handleGenerateSerials = async (batchId: string) => {
    const generatedResult = await serialNumbersApi.generate(batchId);
    const updatedSerials = await serialNumbersApi.getAll();
    const updatedBatches = await batchesApi.getAll();
    setSerials(updatedSerials);
    setBatches(updatedBatches);
    return generatedResult;
  };

  const handleUpdateBatchStatus = async (batchId: string, status: ProductionBatch['status']) => {
    await batchesApi.updateStatus(batchId, status);
    const [updatedBatches, updatedOrders] = await Promise.all([batchesApi.getAll(), productionOrdersApi.getAll()]);
    setBatches(updatedBatches);
    setOrders(updatedOrders);
  };

  const handleUpdateSerialsStatus = async (serialIds: string[], status: Serial['status']) => {
    await serialNumbersApi.updateStatus(serialIds, status);
    setSerials(prev => prev.map(s => serialIds.includes(s.id) ? { ...s, status } : s));
  };

  const handleAddCase = async (caseData: Omit<ServiceCase, 'id' | 'createdAt' | 'timeline'>) => {
    const newCase = await serviceCasesApi.insert(caseData) as ServiceCase;
    setCases((previous) => [newCase, ...previous.filter((item) => item.id !== newCase.id)]);
    try {
      const updatedCases = await serviceCasesApi.getAll();
      setCases(updatedCases);
    } catch (refreshError) {
      // RPC creation already committed; retain the returned local row to avoid duplicate retries.
      console.warn('[SERVICE CASE] Created; list refresh will retry on the next data refresh.', refreshError);
    }
  };

  const handleAddTimelineNote = async (caseId: string, note: string) => {
    const noteId = await serviceCasesApi.insertTimelineNote({ case_id: caseId, note });
    const timestamp = new Date().toISOString();
    const actor = user?.fullName || user?.email || 'System';
    setCases((previous) => previous.map((item) => item.id === caseId ? {
      ...item, timeline: [...(item.timeline || []), { id: String(noteId || `local-${timestamp}`), note, actor, timestamp }]
    } : item));
    try {
      const updatedCases = await serviceCasesApi.getAll();
      setCases(updatedCases);
    } catch (refreshError) {
      // The note RPC succeeded. Keep the local event rather than prompting a duplicate submission.
      console.warn('[SERVICE CASE NOTE] Saved; list refresh failed.', refreshError);
    }
  };

  const handleUpdateCaseStatus = async (caseId: string, status: ServiceCase['status']) => {
    await serviceCasesApi.updateStatus(caseId, status);
    const timestamp = new Date().toISOString();
    const actor = user?.fullName || user?.email || 'System';
    setCases((previous) => previous.map((item) => item.id === caseId ? {
      ...item, status, timeline: [...(item.timeline || []), { id: `status-${caseId}-${timestamp}`, note: `تغيير حالة التذكرة إلى: ${status}`, actor, timestamp }]
    } : item));
    // Reload the server-authored timeline note and audit-backed state after the RPC commits.
    try {
      const updatedCases = await serviceCasesApi.getAll();
      setCases(updatedCases);
    } catch (refreshError) {
      // The status RPC succeeded; keep the committed state visible and avoid a false failure message.
      console.warn('[SERVICE CASE STATUS] Updated; list refresh failed.', refreshError);
    }
  };

  const handleAddReplacement = async (repData: Omit<ReplacementCase, 'id' | 'createdAt'>) => {
    const newRep = await replacementsApi.insert(repData);
    setReplacements(prev => [newRep, ...prev]);
  };

  const handleUpdateReplacementStatus = async (repId: string, status: ReplacementCase['status'], newSerialId?: string) => {
    await replacementsApi.updateStatus(repId, status, newSerialId);
    const [updatedReplacements, updatedSerials] = await Promise.all([
      replacementsApi.getAll(),
      serialNumbersApi.getAll()
    ]);
    setReplacements(updatedReplacements);
    setSerials(updatedSerials);
  };

  const handleAddBrand = async (brandData: Omit<Brand, 'id'>) => {
    const nameAr = String(brandData.nameAr || brandData.name_ar || '').trim();
    const nameEn = String(brandData.nameEn || brandData.name_en || '').trim();
    if (!nameAr || !nameEn) throw new Error('MASTER_DATA_VALIDATION_ERROR: Arabic and English brand names are required.');
    const newB = await brandsApi.insert({
      id: crypto.randomUUID(),
      name_ar: nameAr,
      name_en: nameEn
    });
    if (newB) setBrands(prev => [newB, ...prev]);
    if (newB?.id) logAudit('CREATE_BRAND', `Added Brand ${brandData.nameAr}`, newB.id, 'brands');
  };

  const handleAddModel = async (modelData: Omit<ProductModel, 'id'>) => {
    const modelId = crypto.randomUUID();
    const brandId = String(modelData.brandId || modelData.brand_id || '').trim();
    const categoryId = String(modelData.category || modelData.category_id || '').trim();
    const modelName = String(modelData.name || modelData.name_ar || '').trim();
    if (!brandId || !categoryId || !modelName) throw new Error('MASTER_DATA_VALIDATION_ERROR: Model name, brand and category are required.');
    const newM = await modelsApi.insert({
      id: modelId,
      brand_id: brandId,
      category_id: categoryId,
      name: modelName
    });
    if (newM) setModels(prev => [newM, ...prev]);
    if (newM?.id) logAudit('CREATE_MODEL', `Added Model ${modelData.name}`, newM.id, 'models');
  };

  const handleAddPolicy = async (policyData: Omit<WarrantyPolicy, 'id'>) => {
    const newP = await warrantyPoliciesApi.upsert({
      target_type: policyData.targetType,
      target_id: policyData.targetId,
      duration_years: policyData.durationYears
    });
    const formatted: WarrantyPolicy = {
      id: newP.id,
      targetType: (newP.level_type || policyData.targetType) as any,
      targetId: newP.category_id || newP.brand_id || newP.model_id || policyData.targetId,
      durationYears: newP.duration_years,
      level_type: newP.level_type,
      category_id: newP.category_id || undefined,
      brand_id: newP.brand_id || undefined,
      model_id: newP.model_id || undefined,
      duration_years: newP.duration_years,
      is_active: newP.is_active,
      created_at: newP.created_at
    };
    setPolicies(prev => [...prev, formatted]);
    if (newP?.id) logAudit('CREATE_WARRANTY_POLICY', `Added Policy`, newP.id, 'warranty_policies');
  };

  const handleUpdatePolicy = async (id: string, durationYears: number) => {
    await warrantyPoliciesApi.updateDuration(id, durationYears);
    setPolicies(prev => prev.map(p => p.id === id ? { ...p, durationYears, duration_years: durationYears } : p));
    logAudit('UPDATE_WARRANTY_POLICY', `Updated Policy ${id}`, id, 'warranty_policies');
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center text-emerald-400 font-mono text-xs gap-3">
        <div className="w-8 h-8 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin" />
        <span>CONNECTING TO SLEEPEE SUPABASE MASTER NODE...</span>
      </div>
    );
  }

  if (session && dbHealth && !dbHealth.hasCoreTables) {
    return <DatabaseNotDeployedScreen health={dbHealth} onRetry={checkHealth} onSignOut={signOut} />;
  }

  if (!user) {
    return (
      <div className="sleepee-auth-shell" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
        <div className="sleepee-auth-card">
          <div className="text-center space-y-2">
            <div className="sleepee-auth-mark">
              S
            </div>
            <h1 className="text-xl font-bold text-slate-800">
              {lang === 'ar' ? 'منصة سليبي للإنتاج والضمان 360' : 'Sleepee Platform Login'}
            </h1>
            <p className="text-xs text-slate-500">
              الشركة العربية لصناعة مراتب السوست والإسفنج ذ.م.م
            </p>
          </div>

          <form onSubmit={handleAuthSubmit} className="space-y-4 text-xs">
            {isSignUpMode && (
              <div className="flex flex-col gap-1">
                <label className="text-slate-600 font-semibold">{lang === 'ar' ? 'الاسم بالكامل' : 'Full Name'} *</label>
                <input
                  type="text"
                  required
                  value={authName}
                  onChange={(e) => setAuthName(e.target.value)}
                  className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-800"
                  placeholder="محمد أحمد"
                />
              </div>
            )}

            <div className="flex flex-col gap-1">
              <label className="text-slate-600 font-semibold">{lang === 'ar' ? 'البريد الإلكتروني الرسمي' : 'Email'} *</label>
              <input
                type="email"
                required
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-800 font-mono"
                placeholder="operator@sleephigh.com"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-slate-600 font-semibold">{lang === 'ar' ? 'كلمة المرور' : 'Password'} *</label>
              <input
                type="password"
                required
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-800 font-mono"
                placeholder="••••••••"
              />
            </div>

            {isSignUpMode && (
              <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">
                {lang === 'ar'
                  ? 'لأمان الصلاحيات، لا يختار المستخدم دوره أثناء التسجيل. يعيّن المسؤول الدور من لوحة إدارة المستخدمين بعد إنشاء الحساب.'
                  : 'For access safety, users cannot choose their own role during sign-up. An Administrator assigns the role after the account is created.'}
              </p>
            )}

            {authError && (
              <div className="p-3 bg-red-50 text-red-600 rounded-xl text-[11px] font-semibold border border-red-200">
                {authError}
              </div>
            )}

            {authSuccess && (
              <div className="p-3 bg-emerald-50 text-emerald-700 rounded-xl text-[11px] font-semibold border border-red-200">
                {authSuccess}
              </div>
            )}

            <button
              type="submit"
              className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all shadow-lg shadow-emerald-600/20"
            >
              {isSignUpMode ? (lang === 'ar' ? 'إنشاء حساب جديد' : 'Create Account') : (lang === 'ar' ? 'تسجيل الدخول' : 'Sign In')}
            </button>
          </form>

          <div className="text-center space-y-2 border-t border-slate-100 pt-4">
            <button
              onClick={() => setIsSignUpMode(!isSignUpMode)}
              className="text-xs text-emerald-600 font-bold hover:underline"
            >
              {isSignUpMode ? (lang === 'ar' ? 'لديك حساب بالفعل؟ تسجيل الدخول' : 'Already have an account? Sign In') : (lang === 'ar' ? 'إنشاء حساب جديد' : 'Need an account? Sign Up')}
            </button>
            <br />
            <a
              href="/verify"
              className="text-xs text-slate-400 hover:text-slate-600 font-semibold inline-block mt-2"
            >
              {lang === 'ar' ? 'الانتقال إلى بوابة التحقق العامة (بدون دخول)' : 'Access Public Warranty Verification Portal'}
            </a>
          </div>
        </div>
      </div>
    );
  }

  const routeHeading = (() => {
    const path = location.pathname;
    const labels: Array<[string, string, string]> = [
      ['/production/planning', 'تخطيط وجدولة الإنتاج', 'Production Planning'],
      ['/production/orders', 'أوامر الإنتاج', 'Production Orders'],
      ['/production/approvals', 'اعتمادات أوامر الإنتاج', 'Production Approvals'],
      ['/production/batches', 'الدفعات والتنفيذ', 'Batches & Execution'],
      ['/production/monitoring', 'مركز مراقبة المصنع', 'Factory Control Tower'],
      ['/production/wizard', 'إنشاء أمر إنتاج', 'Production Order Wizard'],
      ['/manufacturing-engineering', 'هندسة المنتج والتصنيع', 'Product Engineering'],
      ['/engineering-review', 'مراجعة البيانات الهندسية', 'Engineering Review'],
      ['/supply-chain', 'تخطيط المواد وسلسلة الإمداد', 'Materials & Supply Chain'],
      ['/master-data', 'البيانات الأساسية', 'Master Data'],
      ['/serialization', 'التتبع والأرقام التسلسلية', 'Serial Traceability'],
      ['/printing', 'مركز الطباعة', 'Print Operations'],
      ['/label-designer', 'تصميم الملصقات', 'Label Designer'],
      ['/customer-service', 'خدمة العملاء', 'Customer Service'],
      ['/warranty', 'إدارة الضمان', 'Warranty Management'],
      ['/replacement', 'إدارة الاستبدال', 'Replacement Management'],
      ['/reports', 'التقارير والتحليلات', 'Reports & Analytics'],
      ['/admin', 'الإدارة والصلاحيات', 'Administration'],
      ['/system/database-status', 'حالة قاعدة البيانات', 'Database Status'],
      ['/verify', 'بوابة التحقق العامة', 'Public Verification'],
      ['/dashboard', 'مركز المعلومات', 'Workspace Overview'],
    ];
    const match = labels.find(([prefix]) => path === prefix || path.startsWith(`${prefix}/`));
    return match ? (lang === 'ar' ? match[1] : match[2]) : (lang === 'ar' ? 'مساحة العمل' : 'Workspace');
  })();

  return (
    <div
      className={`sleepee-app-shell ${isDarkMode ? 'theme-dark' : 'theme-light'}`}
      style={{ fontSize: `${fontSize}px` }}
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
    >
      <GlobalSearchModal
        isOpen={isSearchOpen}
        onClose={() => setIsSearchOpen(false)}
        lang={lang}
        currentRole={user?.role || 'Unassigned'}
        onNavigate={(path, state) => {
          navigate(path, state ? { state } : undefined);
        }}
      />

      <header className="sleepee-topbar">
        <div className="sleepee-topbar-context">
          <button type="button" className="sleepee-mobile-menu" onClick={() => setIsSidebarOpen(true)} aria-label={lang === 'ar' ? 'فتح القائمة' : 'Open navigation'}>
            <Menu className="h-5 w-5" />
          </button>
          <div className="flex items-center gap-2">
            <span className="sleepee-brand-mark"><Building className="h-4 w-4" /></span>
            <span className="font-extrabold text-sm tracking-tight text-slate-900 dark:text-white">
              {lang === 'ar' ? 'منصة سليبي للإنتاج والضمان 360' : 'Sleepee Platform Workspace'}
            </span>
          </div>
          <span className="text-slate-300">|</span>
          <span className="text-xs text-slate-500 font-medium hidden md:inline">
            {lang === 'ar' ? 'الشركة العربية لصناعة مراتب السوست والإسفنج' : 'Arabian Spring & Foam Mfg.'}
          </span>
          <div className="sleepee-breadcrumbs">
            <span>{lang === 'ar' ? 'مساحة العمل' : 'Workspace'}</span>
            <span className="sleepee-breadcrumb-divider">/</span>
            <b>{routeHeading}</b>
          </div>
        </div>

        <div className="sleepee-topbar-actions">
          <button
            onClick={() => setIsSearchOpen(true)}
            className="sleepee-command-search"
          >
            <Search className="w-3.5 h-3.5 text-emerald-600" />
            <span className="hidden sm:inline">{lang === 'ar' ? 'بحث شامل (سيريال، أمر، هاتف)...' : 'Global Search...'}</span>
            <kbd className="hidden md:inline-block px-1.5 py-0.5 bg-white dark:bg-slate-900 text-[10px] font-mono border rounded text-slate-400">
              Ctrl K
            </kbd>
          </button>

          <span
            className={`sleepee-connection-state ${dbHealth?.hasCoreTables ? 'is-available' : 'is-unverified'}`}
            title={dbHealth?.hasCoreTables
              ? (lang === 'ar' ? 'تم التحقق من إمكانية الوصول إلى الجداول الأساسية فقط' : 'Core-table access verified only')
              : (lang === 'ar' ? 'لم يتم التحقق من إمكانية الوصول إلى الجداول الأساسية' : 'Core-table access is not verified')}
          >
            <i />
            <span>{dbHealth?.hasCoreTables
              ? (lang === 'ar' ? 'مصدر البيانات متاح' : 'Data source available')
              : (lang === 'ar' ? 'الاتصال غير متحقق' : 'Connection unverified')}</span>
          </span>

          <NotificationsBell userId={user?.id || null} lang={lang} />

          <button
            onClick={() => setIsDarkMode(!isDarkMode)}
            className="sleepee-icon-button"
          >
            {isDarkMode ? <Sun className="w-4 h-4 text-amber-500" /> : <Moon className="w-4 h-4 text-indigo-600" />}
          </button>

          <button
            onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}
            className="sleepee-language-button"
          >
            <Globe className="w-4 h-4 text-emerald-600" />
            <span>{lang === 'ar' ? 'English' : 'العربية'}</span>
          </button>

          {user && (
            <div className="sleepee-user-menu group">
              <button type="button" className="sleepee-user-trigger" aria-haspopup="true" aria-label={lang === 'ar' ? 'قائمة المستخدم' : 'User menu'}>
                <User className="w-4 h-4 text-emerald-600" />
                <span className="sleepee-user-copy"><b>{user.fullName || user.email.split('@')[0]}</b><small>{user.role}</small></span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              </button>

              <div className="sleepee-user-dropdown">
                <button
                  onClick={signOut}
                  className="w-full px-4 py-2 text-red-600 font-bold flex items-center gap-2"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'تسجيل الخروج' : 'Sign Out'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Main Workspace Frame with React Router DOM Routes */}
      <div className="sleepee-body-frame">
        <Sidebar
          lang={lang}
          userRole={user?.role || 'Unassigned'}
          mobileOpen={isSidebarOpen}
          onClose={() => setIsSidebarOpen(false)}
        />
        {isSidebarOpen && <button type="button" className="sleepee-mobile-backdrop" aria-label={lang === 'ar' ? 'إغلاق القائمة' : 'Close navigation'} onClick={() => setIsSidebarOpen(false)} />}

        <main className={`sleepee-content ${isDarkMode ? 'is-dark' : ''}`}>
          <div className={`sleepee-content-inner ${location.pathname === '/production/planning' ? 'is-wide' : ''}`}>
            <Routes>
              <Route path="/" element={<Navigate to="/dashboard" replace />} />
              
              <Route path="/dashboard/*" element={
                <ProtectedRoute allowedRoles={['Administrator', 'Production Manager', 'Production Operator', 'Printing Operator', 'Customer Service User', 'Warranty Manager', 'Read Only User']}>
                  <DashboardView orders={orders} serials={serials} cases={cases} replacements={replacements} lang={lang} currentRole={user?.role || 'Unassigned'} userId={user?.id || null} onNavigateTo={(target) => navigate(target.startsWith('/') ? target : `/${target}`)} />
                </ProtectedRoute>
              } />

              <Route path="/master-data/*" element={
                <ProtectedRoute allowedRoles={['Administrator', 'Production Manager']}>
                  <MasterDataView lang={lang} brands={brands} models={models} categories={categories} productTypes={productTypes} productSizes={productSizes} onAddBrand={handleAddBrand} onAddModel={handleAddModel} />
                </ProtectedRoute>
              } />

              <Route path="/manufacturing-engineering/*" element={
                <ProtectedRoute allowedRoles={['Administrator', 'Production Manager']}>
                  <ManufacturingEngineeringView models={models} brands={brands} currentRole={user?.role || 'Unassigned'} lang={lang} onLogAudit={logAudit} />
                </ProtectedRoute>
              } />

              <Route path="/supply-chain/*" element={
                <ProtectedRoute allowedRoles={['Administrator', 'Production Manager']}>
                  <SupplyChainPlanningView lang={lang} currentRole={user?.role || 'Unassigned'} />
                </ProtectedRoute>
              } />

              <Route path="/engineering-review" element={
                <ProtectedRoute allowedRoles={['Administrator', 'Production Manager', 'Read Only User']}>
                  <EngineeringReviewView lang={lang} currentRole={user?.role || 'Unassigned'} />
                </ProtectedRoute>
              } />

              <Route path="/production/wizard" element={
                <ProtectedRoute allowedRoles={['Administrator', 'Production Manager']}>
                  <ProductionWizardView orders={orders} batches={batches} serials={serials} brands={brands} models={models} categories={categories} productSizes={productSizes} productTypes={productTypes} currentRole={user?.role || 'Unassigned'} lang={lang} onAddOrder={handleAddOrder} onUpdateOrderStatus={handleUpdateOrderStatus} onGenerateSerials={handleGenerateSerials} onCreateBatch={handleCreateBatch} />
                </ProtectedRoute>
              } />

              <Route path="/production/*" element={
                <ProtectedRoute allowedRoles={['Administrator', 'Production Manager', 'Production Operator']}>
                  <ProductionView orders={orders} batches={batches} serials={serials} brands={brands} models={models} categories={categories} currentRole={user?.role || 'Unassigned'} lang={lang} productSizes={productSizes} onAddOrder={handleAddOrder} onUpdateOrderStatus={handleUpdateOrderStatus} onGenerateSerials={(id) => handleGenerateSerials(id)} onCreateBatch={handleCreateBatch} productTypes={productTypes} />
                </ProtectedRoute>
              } />

              <Route path="/serialization/*" element={
                <ProtectedRoute allowedRoles={['Administrator', 'Production Manager', 'Production Operator']}>
                  <SerializationView lang={lang} batches={batches} models={models} serials={serials} onGenerateSerials={(batchId) => handleGenerateSerials(batchId)} />
                </ProtectedRoute>
              } />

              <Route path="/printing/*" element={
                <ProtectedRoute allowedRoles={['Administrator', 'Printing Operator', 'Production Manager', 'Read Only User']}>
                  <PrintView batches={batches} serials={serials} brands={brands} models={models} lang={lang} currentRole={user?.role || 'Unassigned'} onUpdateBatchStatus={handleUpdateBatchStatus} onUpdateSerialsStatus={handleUpdateSerialsStatus} onLogAudit={logAudit} />
                </ProtectedRoute>
              } />

              <Route path="/label-designer/*" element={
                <ProtectedRoute allowedRoles={['Administrator', 'Printing Operator', 'Production Manager']}>
                  <LabelDesignerView 
                    lang={lang} 
                    categories={categories} 
                    brands={brands} 
                    models={models} 
                    serials={serials} 
                    batches={batches}
                    orders={orders}
                    policies={policies}
                    productSizes={productSizes}
                    productTypes={productTypes}
                    currentRole={user?.role || 'Unassigned'} 
                    onLogAudit={logAudit} 
                  />
                </ProtectedRoute>
              } />

              <Route path="/warranty/*" element={
                <ProtectedRoute allowedRoles={['Administrator', 'Warranty Manager', 'Customer Service User', 'Read Only User']}>
                  <WarrantyView 
                    serials={serials} 
                    brands={brands} 
                    models={models} 
                    categories={categories}
                    batches={batches}
                    orders={orders}
                    policies={policies} 
                    lang={lang} 
                    currentRole={user?.role || 'Unassigned'}
                    onLogAudit={logAudit} 
                  />
                </ProtectedRoute>
              } />

              <Route path="/customer-service/*" element={
                <ProtectedRoute allowedRoles={['Administrator', 'Customer Service User']}>
                  <CustomerServiceView serials={serials} customers={customers} cases={cases} brands={brands} models={models} orders={orders} lang={lang} currentUser={user} onAddCase={handleAddCase} onAddTimelineNote={handleAddTimelineNote} onUpdateCaseStatus={handleUpdateCaseStatus} />
                </ProtectedRoute>
              } />

              <Route path="/replacement/*" element={
                <ProtectedRoute allowedRoles={['Administrator', 'Customer Service User']}>
                  <ReplacementsView replacements={replacements} cases={cases} serials={serials} brands={brands} models={models} lang={lang} currentRole={user?.role || 'Unassigned'} onAddReplacement={handleAddReplacement} onUpdateReplacementStatus={handleUpdateReplacementStatus} onLogAudit={logAudit} />
                </ProtectedRoute>
              } />

              <Route path="/reports/*" element={
                <ProtectedRoute allowedRoles={['Administrator', 'Production Manager', 'Printing Operator', 'Customer Service User', 'Warranty Manager', 'Read Only User']}>
                  <ReportsView orders={orders} serials={serials} cases={cases} replacements={replacements} currentRole={user?.role || 'Unassigned'} brands={brands} models={models} lang={lang} />
                </ProtectedRoute>
              } />

              <Route path="/admin/*" element={
                <ProtectedRoute allowedRoles={['Administrator']}>
                  <AdminView brands={brands} categories={categories} models={models} policies={policies} auditLogs={auditLogs} lang={lang} onAddBrand={handleAddBrand} onAddModel={handleAddModel} onAddPolicy={handleAddPolicy} onUpdatePolicy={handleUpdatePolicy} onLogAudit={logAudit} />
                </ProtectedRoute>
              } />

              <Route path="/system/database-status" element={
                <ProtectedRoute allowedRoles={['Administrator']}>
                  <DatabaseStatusView lang={lang} />
                </ProtectedRoute>
              } />

            </Routes>
          </div>
        </main>
      </div>

      <footer className={`sleepee-footer ${isDarkMode ? 'is-dark' : ''}`}>
        <div className="sleepee-footer-inner">
          <div className="flex items-center gap-2 font-bold">
            <Factory className="w-4 h-4 text-emerald-600" />
            <span>{lang === 'ar' ? 'الشركة العربية لصناعة مراتب السوست والإسفنج ذ.م.م' : 'Arabian Spring & Foam Mattresses Mfg. Company LTD'}</span>
          </div>
          
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs font-semibold">
            <button type="button" onClick={() => navigate('/warranty/policies')} className="hover:text-emerald-600 transition-colors">
              {lang === 'ar' ? 'سياسة الضمان' : 'Warranty Policy'}
            </button>
            <a href="mailto:Online@sleephigh.com" className="hover:text-emerald-600 transition-colors">Online@sleephigh.com</a>
            <a href="tel:19707" className="hover:text-emerald-600 transition-colors">19707</a>
            <a href="https://sleephigh.com/ar" target="_blank" rel="noreferrer" className="hover:text-emerald-600 transition-colors">sleephigh.com</a>
            <span className="hidden md:inline">·</span>
            <span>{lang === 'ar' ? 'المنطقة الصناعية الثانية، شارع دايوو، قطعة 145–146، مدينة 6 أكتوبر' : 'Industrial Zone 2, Daewoo Street, Plot 145–146, 6th October City'}</span>
            <span className="rounded-md border border-slate-200 px-2 py-1 font-mono text-[10px] text-slate-400" title={lang === 'ar' ? 'إصدار التطبيق' : 'Application version'}>v{__APP_VERSION__}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

function AppRouterContent() {
  const location = useLocation();
  const [publicLanguage, setPublicLanguage] = useState<Language>('ar');

  // Public warranty lookup is mounted outside AuthProvider. It does not initialize
  // employee sessions, query profiles, or run the internal database health check.
  if (location.pathname.startsWith('/verify')) {
    return (
      <ErrorBoundary>
        <PublicPortalView lang={publicLanguage} onLanguageChange={setPublicLanguage} />
      </ErrorBoundary>
    );
  }

  return (
    <AuthProvider>
      <ErrorBoundary>
        <AppContent />
      </ErrorBoundary>
    </AuthProvider>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppRouterContent />
    </BrowserRouter>
  );
}
