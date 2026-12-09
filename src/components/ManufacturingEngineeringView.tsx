import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ClipboardList, Factory, Layers, Plus, RefreshCw, Save, Settings2, Pencil, Trash2, X, Database, Copy } from 'lucide-react';
import { Language } from '../utils/translations.ts';
import { manufacturingEngineeringApi } from '../api/manufacturingEngineeringApi.ts';
import SourceDataQualityPanel from './SourceDataQualityPanel.tsx';
import FactoryMachineManagementPanel from './FactoryMachineManagementPanel.tsx';
import EngineeringChangeManagementPanel from './EngineeringChangeManagementPanel.tsx';
import RoutingMachineOptionsPanel from './RoutingMachineOptionsPanel.tsx';
import DesignCanvasEditor from './DesignCanvasEditor.tsx';
import { assessBomReleaseReadiness, assessRoutingReleaseReadiness } from '../utils/engineeringReleaseReadiness.js';
import { compareEngineeringRows } from '../utils/engineeringVersionComparison.js';

interface Props {
  models: any[];
  brands: any[];
  currentRole: string;
  lang: Language;
  onLogAudit?: (action: string, details: string, recordId?: string, tableName?: string) => void;
}

type Tab = 'spec' | 'bom' | 'routing' | 'production' | 'design' | 'quality' | 'machines' | 'change';
const departments = [
  { value: 'wire_chassis', ar: 'السلك وتكوين الشاسيه', en: 'Wire & Chassis Formation' },
  { value: 'quilting_tailoring', ar: 'التطريز والتفصيل', en: 'Quilting & Tailoring' },
  { value: 'upholstery_assembly', ar: 'التنجيد والتجميع', en: 'Upholstery & Assembly' },
  { value: 'tape_edge', ar: 'التيب', en: 'Tape Edge' },
  { value: 'packaging', ar: 'التغليف', en: 'Packaging' }
];
const inputClass = 'w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs text-slate-800 outline-none focus:border-emerald-500';
const labelClass = 'mb-1.5 block text-[11px] font-bold text-slate-600';
const panelClass = 'rounded-2xl border border-slate-200 bg-white p-5 shadow-sm';

function numberOrNull(value: string): number | null {
  if (!value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export default function ManufacturingEngineeringView({ models, brands, currentRole, lang, onLogAudit }: Props) {
  const ar = lang === 'ar';
  const canEdit = currentRole === 'Administrator';
  const canManageVersions = currentRole === 'Administrator' || currentRole === 'Production Manager';
  const [tab, setTab] = useState<Tab>('bom');
  const [modelId, setModelId] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [spec, setSpec] = useState<any>({ construction_type: '', manufacturing_system: '', face_configuration: '', spring_wire_diameter_mm: '', notes: '', source_reference: '' });
  const [bomVersions, setBomVersions] = useState<any[]>([]);
  const [activeMaterials, setActiveMaterials] = useState<any[]>([]);
  const [machineMaster, setMachineMaster] = useState<any[]>([]);
  const [selectedBomId, setSelectedBomId] = useState('');
  const [bomComponents, setBomComponents] = useState<any[]>([]);
  const [editingBomComponentId, setEditingBomComponentId] = useState<string | null>(null);
  const [routingVersions, setRoutingVersions] = useState<any[]>([]);
  const [selectedRoutingId, setSelectedRoutingId] = useState('');
  const [routingSteps, setRoutingSteps] = useState<any[]>([]);
  const [productionVersions, setProductionVersions] = useState<any[]>([]);
  const [compareProductionVersionIds, setCompareProductionVersionIds] = useState<[string, string]>(['', '']);
  const [productionVersionCode, setProductionVersionCode] = useState('');
  const [editingProductionVersionId, setEditingProductionVersionId] = useState<string | null>(null);
  const [productionBomId, setProductionBomId] = useState('');
  const [productionRoutingId, setProductionRoutingId] = useState('');
  const [productionDesignId, setProductionDesignId] = useState('');
  const [productionLineType, setProductionLineType] = useState<'manual'|'automatic'|''>('');
  const [productionDefault, setProductionDefault] = useState(false);
  const [effectiveFrom, setEffectiveFrom] = useState(new Date().toISOString().slice(0,10));
  const [effectiveTo, setEffectiveTo] = useState(new Date().toISOString().slice(0,10));
  const [lifecycleNotes, setLifecycleNotes] = useState('');
  const [designVersions, setDesignVersions] = useState<any[]>([]);
  const [selectedDesignId, setSelectedDesignId] = useState('');
  const [designLayers, setDesignLayers] = useState<any[]>([]);
  const [designCode, setDesignCode] = useState('');
  const [designViewMode, setDesignViewMode] = useState<'2d'|'3d'|'hybrid'>('2d');
  const [designCanvas, setDesignCanvas] = useState({ width: '', length: '', height: '' });
  const [designLayer, setDesignLayer] = useState<any>({ layer_name_ar: '', layer_type: 'foam', face_scope: 'internal', thickness_mm: '', source_reference: '', notes: '' });
  const [editingRoutingStepId, setEditingRoutingStepId] = useState<string | null>(null);
  const [compareBomVersionIds, setCompareBomVersionIds] = useState<[string, string]>(['', '']);
  const [compareRoutingVersionIds, setCompareRoutingVersionIds] = useState<[string, string]>(['', '']);
  const [engineeringComparison, setEngineeringComparison] = useState<{ kind: 'bom'|'routing'; rows: any[]; leftCode: string; rightCode: string } | null>(null);
  const [comparisonBusy, setComparisonBusy] = useState(false);

  const selectedModel = useMemo(() => models.find((m) => m.id === modelId), [models, modelId]);
  const selectedBrand = useMemo(() => brands.find((b) => b.id === (selectedModel?.brand_id || selectedModel?.brandId)), [brands, selectedModel]);

  const [bomVersionCode, setBomVersionCode] = useState('');
  const [bomSource, setBomSource] = useState('');
  const [bomNotes, setBomNotes] = useState('');
  const [component, setComponent] = useState<any>({ material_id: '', sequence_no: '1', component_type: '', component_code: '', component_name_ar: '', component_name_en: '', quantity: '', unit_of_measure: '', length_cm: '', width_cm: '', height_cm: '', face_scope: '', attachment_method: '', is_required: true, source_reference: '', source_description: '', notes: '' });
  const [routingVersionCode, setRoutingVersionCode] = useState('');
  const [routingSystem, setRoutingSystem] = useState('');
  const [formingLine, setFormingLine] = useState('');
  const [sourceMinutes, setSourceMinutes] = useState('');
  const [sourceOutputQuantity, setSourceOutputQuantity] = useState('');
  const [sourceTimeScope, setSourceTimeScope] = useState(ar ? 'إجمالي أزمنة الأقسام الفعلية كما في المصدر' : 'Aggregate source time across actual factory departments');
  const [routingSource, setRoutingSource] = useState('');
  const [routingNotes, setRoutingNotes] = useState('');
  const [step, setStep] = useState<any>({ step_sequence: '1', department_code: '', operation_name_ar: '', operation_name_en: '', machine_or_line: '', machine_id: '', operation_code: '', setup_minutes: '', production_line_type: '', estimated_minutes: '', measured_minutes: '', repeat_group: '', is_optional: false, source_reference: '', notes: '' });

  const loadForModel = useCallback(async (id: string) => {
    if (!id) return;
    setLoading(true);
    setError('');
    try {
      const [loadedSpec, loadedBomVersions, loadedRoutingVersions, loadedDesignVersions, loadedProductionVersions, loadedMaterials, loadedMachines] = await Promise.all([
        manufacturingEngineeringApi.getModelSpec(id),
        manufacturingEngineeringApi.getBomVersions(id),
        manufacturingEngineeringApi.getRoutingVersions(id),
        manufacturingEngineeringApi.getDesignVersions(id),
        manufacturingEngineeringApi.getProductionVersions(id),
        manufacturingEngineeringApi.getActiveMaterials(),
        manufacturingEngineeringApi.getActiveMachines()
      ]);
      setSpec({
        construction_type: loadedSpec?.construction_type || '',
        manufacturing_system: loadedSpec?.manufacturing_system || '',
        face_configuration: loadedSpec?.face_configuration || '',
        spring_wire_diameter_mm: loadedSpec?.spring_wire_diameter_mm == null ? '' : String(loadedSpec.spring_wire_diameter_mm),
        notes: loadedSpec?.notes || '',
        source_reference: loadedSpec?.source_reference || ''
      });
      setBomVersions(loadedBomVersions);
      setRoutingVersions(loadedRoutingVersions);
      setDesignVersions(loadedDesignVersions);
      setProductionVersions(loadedProductionVersions);
      setActiveMaterials(loadedMaterials);
      setMachineMaster(loadedMachines);
      setProductionBomId(loadedBomVersions.find((v:any)=>v.status==='approved')?.id || '');
      setProductionRoutingId(loadedRoutingVersions.find((v:any)=>v.status==='approved')?.id || '');
      setProductionDesignId(loadedDesignVersions.find((v:any)=>v.status==='approved')?.id || '');
      const nextBomId = loadedBomVersions[0]?.id || '';
      const nextRoutingId = loadedRoutingVersions[0]?.id || '';
      const nextDesignId = loadedDesignVersions[0]?.id || '';
      setSelectedDesignId(nextDesignId);
      setDesignLayers(nextDesignId ? await manufacturingEngineeringApi.getDesignLayers(nextDesignId) : []);
      setSelectedBomId(nextBomId);
      setSelectedRoutingId(nextRoutingId);
      setBomComponents(nextBomId ? await manufacturingEngineeringApi.getBomComponents(nextBomId) : []);
      setRoutingSteps(nextRoutingId ? await manufacturingEngineeringApi.getRoutingSteps(nextRoutingId) : []);
    } catch (e: any) {
      setError(e.message || (ar ? 'تعذر تحميل بيانات هندسة المنتج من Supabase.' : 'Could not load engineering data from Supabase.'));
      setBomVersions([]); setRoutingVersions([]); setBomComponents([]); setRoutingSteps([]); setProductionVersions([]); setActiveMaterials([]);
    } finally {
      setLoading(false);
    }
  }, [ar]);

  useEffect(() => {
    if (!modelId && models.length) setModelId(models[0].id);
  }, [models, modelId]);
  useEffect(() => { if (modelId) void loadForModel(modelId); }, [modelId, loadForModel]);

  const runEngineeringComparison = async (kind: 'bom'|'routing') => {
    const ids = kind === 'bom' ? compareBomVersionIds : compareRoutingVersionIds;
    if (!ids[0] || !ids[1] || ids[0] === ids[1]) { setError(ar ? 'اختر إصدارين مختلفين للمقارنة.' : 'Select two different versions to compare.'); return; }
    setComparisonBusy(true); setError(''); setEngineeringComparison(null);
    try {
      const [leftRows, rightRows] = await Promise.all(kind === 'bom'
        ? [manufacturingEngineeringApi.getBomComponents(ids[0]), manufacturingEngineeringApi.getBomComponents(ids[1])]
        : [manufacturingEngineeringApi.getRoutingSteps(ids[0]), manufacturingEngineeringApi.getRoutingSteps(ids[1])]);
      const versions = kind === 'bom' ? bomVersions : routingVersions;
      const leftVersion = versions.find((v) => v.id === ids[0]);
      const rightVersion = versions.find((v) => v.id === ids[1]);
      setEngineeringComparison({ kind, rows: compareEngineeringRows(leftRows, rightRows, kind), leftCode: leftVersion?.version_code || ids[0], rightCode: rightVersion?.version_code || ids[1] });
    } catch (e: any) { setError(e.message || (ar ? 'تعذرت مقارنة الإصدارات.' : 'Could not compare versions.')); }
    finally { setComparisonBusy(false); }
  };

  const runAction = async (action: () => Promise<void>) => {
    setBusy(true); setError(''); setSuccess('');
    try { await action(); }
    catch (e: any) { setError(e.message || (ar ? 'فشلت العملية.' : 'Operation failed.')); }
    finally { setBusy(false); }
  };

  const resetBomComponentForm = (items: any[] = bomComponents) => {
    setEditingBomComponentId(null);
    setComponent({ material_id: '', sequence_no: String(Math.max(0, ...items.map((item) => Number(item.sequence_no) || 0)) + 1), component_type: '', component_code: '', component_name_ar: '', component_name_en: '', quantity: '', unit_of_measure: '', length_cm: '', width_cm: '', height_cm: '', face_scope: '', attachment_method: '', is_required: true, source_reference: '', source_description: '', notes: '' });
  };

  const beginEditBomComponent = (item: any) => {
    setEditingBomComponentId(item.id);
    setComponent({
      material_id: item.material_id || '', sequence_no: String(item.sequence_no ?? 1), component_type: item.component_type || '', component_code: item.component_code || '',
      component_name_ar: item.component_name_ar || '', component_name_en: item.component_name_en || '',
      quantity: String(item.quantity ?? ''), unit_of_measure: item.unit_of_measure || '',
      length_cm: item.length_cm == null ? '' : String(item.length_cm),
      width_cm: item.width_cm == null ? '' : String(item.width_cm),
      height_cm: item.height_cm == null ? '' : String(item.height_cm),
      face_scope: item.face_scope || '', attachment_method: item.attachment_method || '', is_required: item.is_required !== false,
      source_reference: item.source_reference || '', source_description: item.source_description || '', notes: item.notes || ''
    });
    setError(''); setSuccess('');
  };

  const deleteBomComponent = (item: any) => runAction(async () => {
    if (!window.confirm(ar ? `حذف المكوّن «${item.component_name_ar}» من مسودة BOM؟` : `Delete BOM component "${item.component_name_ar}" from this draft?`)) return;
    await manufacturingEngineeringApi.deleteBomComponent(item.id);
    onLogAudit?.('DELETE_BOM_COMPONENT', `Deleted BOM component ${item.component_code || item.component_name_ar}`, item.id, 'product_bom_components');
    const refreshed = await manufacturingEngineeringApi.getBomComponents(selectedBomId);
    setBomComponents(refreshed);
    if (editingBomComponentId === item.id) resetBomComponentForm(refreshed);
    setSuccess(ar ? 'تم حذف المكوّن من المسودة.' : 'Component deleted from the draft.');
  });

  const duplicateBomComponent = (item: any) => runAction(async () => {
    const activeVersion = bomVersions.find((v) => v.id === selectedBomId);
    if (!activeVersion || activeVersion.status !== 'draft') throw new Error(ar ? 'نسخ المكونات متاح داخل مسودة BOM فقط.' : 'Components can only be duplicated inside a draft BOM.');
    const nextSequence = Math.max(0, ...bomComponents.map((row) => Number(row.sequence_no) || 0)) + 1;
    const created = await manufacturingEngineeringApi.addBomComponent({
      bom_version_id: selectedBomId, material_id: item.material_id || null, sequence_no: nextSequence,
      component_type: item.component_type || null, component_code: item.component_code || null,
      component_name_ar: item.component_name_ar || '', component_name_en: item.component_name_en || null,
      quantity: Number(item.quantity), unit_of_measure: item.unit_of_measure,
      length_cm: item.length_cm == null ? null : Number(item.length_cm), width_cm: item.width_cm == null ? null : Number(item.width_cm), height_cm: item.height_cm == null ? null : Number(item.height_cm),
      face_scope: item.face_scope || null, attachment_method: item.attachment_method || null, is_required: item.is_required !== false,
      source_reference: item.source_reference || null, source_description: item.source_description || null,
      notes: item.notes ? `${item.notes} · ${ar ? 'نسخة من' : 'Duplicated from'} ${item.component_code || item.component_name_ar}` : `${ar ? 'نسخة من' : 'Duplicated from'} ${item.component_code || item.component_name_ar}`
    });
    onLogAudit?.('DUPLICATE_BOM_COMPONENT', `Duplicated BOM component ${created.component_code || created.component_name_ar}`, created.id, 'product_bom_components');
    setBomComponents(await manufacturingEngineeringApi.getBomComponents(selectedBomId));
    setSuccess(ar ? `تم إنشاء نسخة مستقلة من المكوّن بترتيب ${nextSequence}. راجع الكمية والأبعاد قبل الاعتماد.` : `Independent component copy created at sequence ${nextSequence}. Review quantity and dimensions before approval.`);
  });

  const beginEditRoutingStep = (item: any) => {
    setEditingRoutingStepId(item.id);
    setStep({
      step_sequence: String(item.step_sequence ?? 1), department_code: item.department_code || 'wire_chassis',
      operation_name_ar: item.operation_name_ar || '', operation_name_en: item.operation_name_en || '',
      machine_or_line: item.machine_or_line || '', machine_id: item.machine_id || '', operation_code: item.operation_code || '', setup_minutes: item.setup_minutes == null ? '' : String(item.setup_minutes), production_line_type: item.production_line_type || '', estimated_minutes: item.estimated_minutes == null ? '' : String(item.estimated_minutes),
      measured_minutes: item.measured_minutes == null ? '' : String(item.measured_minutes), repeat_group: item.repeat_group || '',
      is_optional: Boolean(item.is_optional), source_reference: item.source_reference || '', notes: item.notes || ''
    });
    setError(''); setSuccess('');
  };

  const duplicateRoutingStep = (item: any) => runAction(async () => {
    const activeVersion = routingVersions.find((v) => v.id === selectedRoutingId);
    if (!activeVersion || activeVersion.status !== 'draft') throw new Error(ar ? 'نسخ العمليات متاح داخل مسودة Routing فقط.' : 'Operations can only be duplicated inside a draft Routing.');
    const nextSequence = Math.max(0, ...routingSteps.map((row) => Number(row.step_sequence) || 0)) + 1;
    const created = await manufacturingEngineeringApi.addRoutingStep({
      routing_version_id: selectedRoutingId, step_sequence: nextSequence, department_code: item.department_code,
      operation_name_ar: item.operation_name_ar, operation_name_en: item.operation_name_en || null,
      machine_or_line: item.machine_or_line || null, machine_id: item.machine_id || null, operation_code: item.operation_code || null, setup_minutes: item.setup_minutes == null ? null : Number(item.setup_minutes), production_line_type: item.production_line_type || null, estimated_minutes: item.estimated_minutes == null ? null : Number(item.estimated_minutes),
      measured_minutes: item.measured_minutes == null ? null : Number(item.measured_minutes), repeat_group: item.repeat_group || null,
      is_optional: Boolean(item.is_optional), source_reference: item.source_reference || null,
      notes: item.notes ? `${item.notes} · ${ar ? 'نسخة من' : 'Duplicated from'} #${item.step_sequence}` : `${ar ? 'نسخة من العملية' : 'Duplicated operation'} #${item.step_sequence}`
    });
    onLogAudit?.('DUPLICATE_ROUTING_STEP', `Duplicated routing operation ${created.operation_name_ar}`, created.id, 'manufacturing_routing_steps');
    setRoutingSteps(await manufacturingEngineeringApi.getRoutingSteps(selectedRoutingId));
    setSuccess(ar ? `تم إنشاء نسخة من العملية بالترتيب ${nextSequence}. راجع الماكينة والزمن قبل الاعتماد.` : `Operation copy created at sequence ${nextSequence}. Review machine and timing before approval.`);
  });

  const resetRoutingStepForm = (items: any[] = routingSteps) => {
    setEditingRoutingStepId(null);
    const nextSequence = Math.max(0, ...items.map((item) => Number(item.step_sequence) || 0)) + 1;
    setStep({ step_sequence: String(nextSequence), department_code: '', operation_name_ar: '', operation_name_en: '', machine_or_line: '', machine_id: '', operation_code: '', setup_minutes: '', production_line_type: '', estimated_minutes: '', measured_minutes: '', repeat_group: '', is_optional: false, source_reference: '', notes: '' });
  };

  const deleteRoutingStep = (item: any) => runAction(async () => {
    if (!window.confirm(ar ? `حذف العملية «${item.operation_name_ar}» من مسودة Routing؟` : `Delete routing operation "${item.operation_name_ar}" from this draft?`)) return;
    await manufacturingEngineeringApi.deleteRoutingStep(item.id);
    onLogAudit?.('DELETE_ROUTING_STEP', `Deleted routing operation ${item.operation_name_ar}`, item.id, 'manufacturing_routing_steps');
    const wasEditingDeletedStep = editingRoutingStepId === item.id;
    const refreshed = await manufacturingEngineeringApi.getRoutingSteps(selectedRoutingId);
    setRoutingSteps(refreshed);
    if (wasEditingDeletedStep) resetRoutingStepForm(refreshed);
    setSuccess(ar ? 'تم حذف العملية من المسودة.' : 'Operation deleted from the draft.');
  });

  const saveSpec = () => runAction(async () => {
    if (!modelId) throw new Error(ar ? 'اختر الموديل أولًا.' : 'Select a model first.');
    const saved = await manufacturingEngineeringApi.saveModelSpec({
      model_id: modelId,
      construction_type: spec.construction_type.trim() || null,
      manufacturing_system: spec.manufacturing_system.trim() || null,
      face_configuration: spec.face_configuration.trim() || null,
      spring_wire_diameter_mm: numberOrNull(String(spec.spring_wire_diameter_mm)),
      notes: spec.notes.trim() || null,
      source_reference: spec.source_reference.trim() || null
    });
    onLogAudit?.('SAVE_MODEL_ENGINEERING_SPEC', `Saved model engineering specification for ${selectedModel?.name_ar || selectedModel?.name_en || modelId}`, saved.id, 'model_engineering_specs');
    setSuccess(ar ? 'تم حفظ المواصفات الفنية في Supabase.' : 'Engineering specifications saved to Supabase.');
    await loadForModel(modelId);
  });

  const cloneSelectedBom = () => runAction(async () => {
    if (!selectedBomId || !bomVersionCode.trim()) throw new Error(ar ? 'اختر إصدار BOM واكتب رمزًا جديدًا للمسودة.' : 'Select a BOM version and enter a new draft code.');
    const result = await manufacturingEngineeringApi.cloneBomToDraft(selectedBomId, bomVersionCode.trim());
    onLogAudit?.('CLONE_BOM_DRAFT', `Copied ${result.copiedCount} components into ${result.version.version_code}`, result.version.id, 'product_bom_versions');
    setBomVersionCode('');
    await loadForModel(modelId);
    setSelectedBomId(result.version.id);
    setBomComponents(await manufacturingEngineeringApi.getBomComponents(result.version.id));
    setSuccess(ar ? `تم نسخ ${result.copiedCount} مكونًا إلى مسودة مستقلة. الأصل لم يتغير.` : `${result.copiedCount} components copied to a separate draft. The source remains unchanged.`);
  });

  const createBomDraft = () => runAction(async () => {
    if (!modelId || !bomVersionCode.trim()) throw new Error(ar ? 'اختر الموديل واكتب رمز إصدار BOM.' : 'Select a model and enter a BOM version code.');
    const created = await manufacturingEngineeringApi.createBomDraft({ model_id: modelId, version_code: bomVersionCode.trim(), source_reference: bomSource.trim() || null, notes: bomNotes.trim() || null });
    setBomVersionCode(''); setBomSource(''); setBomNotes('');
    onLogAudit?.('CREATE_BOM_DRAFT', `Created BOM draft ${created.version_code}`, created.id, 'product_bom_versions');
    setSuccess(ar ? 'تم إنشاء إصدار BOM كمسودة. لم يتم اعتماده أو نشره.' : 'BOM version draft created. It is not approved or published.');
    await loadForModel(modelId);
    setSelectedBomId(created.id);
    setBomComponents([]);
  });

  const addComponent = () => runAction(async () => {
    const activeVersion = bomVersions.find((v) => v.id === selectedBomId);
    if (!selectedBomId || activeVersion?.status !== 'draft') throw new Error(ar ? 'اختر إصدار BOM بحالة مسودة.' : 'Select a draft BOM version.');
    if (!component.component_name_ar.trim() || !component.quantity || Number(component.quantity) <= 0 || !component.unit_of_measure.trim()) throw new Error(ar ? 'اسم المكون والكمية ووحدة القياس مطلوبة.' : 'Component name, quantity, and unit are required.');
    for (const [field, label] of [['length_cm', ar ? 'الطول' : 'length'], ['width_cm', ar ? 'العرض' : 'width'], ['height_cm', ar ? 'الارتفاع' : 'height']] as const) {
      const raw = String(component[field] ?? '').trim();
      if (raw && !(Number(raw) > 0)) throw new Error(ar ? `${label} يجب أن يكون أكبر من صفر أو يترك فارغًا.` : `${label} must be greater than zero or left blank.`);
    }
    const payload = {
      material_id: component.material_id || null,
      sequence_no: Math.max(1, Number(component.sequence_no) || bomComponents.length + 1),
      component_type: component.component_type.trim() || null, component_code: component.component_code.trim() || null,
      component_name_ar: component.component_name_ar.trim(), component_name_en: component.component_name_en.trim() || null,
      quantity: Number(component.quantity), unit_of_measure: component.unit_of_measure.trim(),
      length_cm: numberOrNull(component.length_cm), width_cm: numberOrNull(component.width_cm), height_cm: numberOrNull(component.height_cm),
      face_scope: component.face_scope.trim() || null, attachment_method: component.attachment_method.trim() || null,
      is_required: Boolean(component.is_required), source_reference: component.source_reference.trim() || null,
      source_description: component.source_description.trim() || null, notes: component.notes.trim() || null
    };
    if (editingBomComponentId) {
      const updated = await manufacturingEngineeringApi.updateBomComponent(editingBomComponentId, payload);
      onLogAudit?.('UPDATE_BOM_COMPONENT', `Updated BOM component ${updated.component_code || updated.component_name_ar}`, updated.id, 'product_bom_components');
      setSuccess(ar ? 'تم تحديث المكوّن وأبعاده في المسودة.' : 'Component and dimensions updated in the draft.');
    } else {
      const created = await manufacturingEngineeringApi.addBomComponent({ bom_version_id: selectedBomId, ...payload });
      onLogAudit?.('ADD_BOM_COMPONENT', `Added BOM component ${created.component_code || created.component_name_ar}`, created.id, 'product_bom_components');
      setSuccess(ar ? 'تم حفظ المكوّن في إصدار BOM المسودة.' : 'Component saved to the draft BOM.');
    }
    const refreshed = await manufacturingEngineeringApi.getBomComponents(selectedBomId);
    setBomComponents(refreshed);
    resetBomComponentForm(refreshed);
  });

  const cloneSelectedRouting = () => runAction(async () => {
    if (!selectedRoutingId || !routingVersionCode.trim()) throw new Error(ar ? 'اختر إصدار Routing واكتب رمزًا جديدًا للمسودة.' : 'Select a Routing version and enter a new draft code.');
    const result = await manufacturingEngineeringApi.cloneRoutingToDraft(selectedRoutingId, routingVersionCode.trim());
    onLogAudit?.('CLONE_ROUTING_DRAFT', `Copied ${result.copiedCount} operations into ${result.version.version_code}`, result.version.id, 'manufacturing_routing_versions');
    setRoutingVersionCode('');
    await loadForModel(modelId);
    setSelectedRoutingId(result.version.id);
    setRoutingSteps(await manufacturingEngineeringApi.getRoutingSteps(result.version.id));
    setSuccess(ar ? `تم نسخ ${result.copiedCount} عملية إلى مسودة مستقلة. الأصل لم يتغير.` : `${result.copiedCount} operations copied to a separate draft. The source remains unchanged.`);
  });

  const createRoutingDraft = () => runAction(async () => {
    if (!modelId || !routingVersionCode.trim()) throw new Error(ar ? 'اختر الموديل واكتب رمز إصدار Routing.' : 'Select a model and enter a routing version code.');
    if (sourceMinutes.trim() && !(Number(sourceMinutes) > 0)) throw new Error(ar ? 'وقت المصدر يجب أن يكون أكبر من صفر أو يترك فارغًا.' : 'Source minutes must be greater than zero or left blank.');
    if (sourceOutputQuantity.trim() && !(Number(sourceOutputQuantity) > 0)) throw new Error(ar ? 'كمية إنتاج المصدر يجب أن تكون أكبر من صفر أو تترك فارغة.' : 'Source output quantity must be greater than zero or left blank.');
    const created = await manufacturingEngineeringApi.createRoutingDraft({
      model_id: modelId, version_code: routingVersionCode.trim(), manufacturing_system: routingSystem.trim() || null,
      forming_line: formingLine.trim() || null, source_total_minutes: numberOrNull(sourceMinutes),
      source_output_quantity: numberOrNull(sourceOutputQuantity), source_time_scope: sourceTimeScope.trim() || null,
      source_reference: routingSource.trim() || null, notes: routingNotes.trim() || null
    });
    onLogAudit?.('CREATE_ROUTING_DRAFT', `Created routing draft ${created.version_code}`, created.id, 'manufacturing_routing_versions');
    setRoutingVersionCode(''); setFormingLine(''); setSourceMinutes(''); setSourceOutputQuantity(''); setRoutingSource(''); setRoutingNotes('');
    setSuccess(ar ? 'تم إنشاء إصدار Routing كمسودة. أزمنة المصدر محفوظة منفصلة عن أزمنة العمليات.' : 'Routing draft created. Source total time remains separate from operation-level times.');
    await loadForModel(modelId);
    setSelectedRoutingId(created.id); setRoutingSteps([]);
  });

  const addRoutingStep = () => runAction(async () => {
    const activeVersion = routingVersions.find((v) => v.id === selectedRoutingId);
    if (!selectedRoutingId || activeVersion?.status !== 'draft') throw new Error(ar ? 'اختر إصدار Routing بحالة مسودة.' : 'Select a draft routing version.');
    if (!step.department_code) throw new Error(ar ? 'حدد القسم الفعلي للعملية.' : 'Select the actual department for this operation.');
    if (!step.operation_name_ar.trim()) throw new Error(ar ? 'اسم العملية مطلوب.' : 'Operation name is required.');
    if (step.estimated_minutes.trim() && !(Number(step.estimated_minutes) > 0)) throw new Error(ar ? 'الزمن المقدر يجب أن يكون أكبر من صفر أو يترك فارغًا.' : 'Estimated minutes must be greater than zero or left blank.');
    if (step.measured_minutes.trim() && !(Number(step.measured_minutes) > 0)) throw new Error(ar ? 'الزمن المقاس يجب أن يكون أكبر من صفر أو يترك فارغًا.' : 'Measured minutes must be greater than zero or left blank.');
    const sequence = Math.max(1, Number(step.step_sequence) || (Math.max(0, ...routingSteps.map((item) => Number(item.step_sequence) || 0)) + 1));
    const payload = {
      step_sequence: sequence, department_code: step.department_code, operation_name_ar: step.operation_name_ar.trim(),
      operation_name_en: step.operation_name_en.trim() || null, machine_or_line: step.machine_or_line.trim() || null,
      machine_id: step.machine_id || null, operation_code: step.operation_code.trim() || null, setup_minutes: numberOrNull(step.setup_minutes), production_line_type: step.production_line_type || null,
      estimated_minutes: numberOrNull(step.estimated_minutes), measured_minutes: numberOrNull(step.measured_minutes),
      repeat_group: step.repeat_group.trim() || null, is_optional: Boolean(step.is_optional),
      source_reference: step.source_reference.trim() || null, notes: step.notes.trim() || null
    };
    if (editingRoutingStepId) {
      const updated = await manufacturingEngineeringApi.updateRoutingStep(editingRoutingStepId, payload);
      onLogAudit?.('UPDATE_ROUTING_STEP', `Updated routing operation ${updated.operation_name_ar}`, updated.id, 'manufacturing_routing_steps');
      setSuccess(ar ? 'تم تحديث العملية في المسودة.' : 'Operation updated in the draft.');
    } else {
      const created = await manufacturingEngineeringApi.addRoutingStep({ routing_version_id: selectedRoutingId, ...payload });
      onLogAudit?.('ADD_ROUTING_STEP', `Added routing operation ${created.operation_name_ar}`, created.id, 'manufacturing_routing_steps');
      setSuccess(ar ? 'تمت إضافة العملية يدويًا إلى المسار.' : 'Operation manually added to the route.');
    }
    const refreshed = await manufacturingEngineeringApi.getRoutingSteps(selectedRoutingId);
    setRoutingSteps(refreshed);
    resetRoutingStepForm(refreshed);
  });

  const createDesignDraft = () => runAction(async () => {
    if (!modelId || !designCode.trim()) throw new Error(ar ? 'اختر الموديل وأدخل كود التصميم.' : 'Select a model and enter a design code.');
    const created = await manufacturingEngineeringApi.createDesignDraft({ model_id: modelId, design_code: designCode.trim(), view_mode: designViewMode, canvas_width_mm: numberOrNull(designCanvas.width), canvas_length_mm: numberOrNull(designCanvas.length), canvas_height_mm: numberOrNull(designCanvas.height), source_reference: null, notes: null });
    const versions = await manufacturingEngineeringApi.getDesignVersions(modelId); setDesignVersions(versions); setSelectedDesignId(created.id); setDesignLayers([]); setDesignCode('');
    onLogAudit?.('CREATE_DESIGN_DRAFT', `Created design draft ${created.design_code}`, created.id, 'product_design_versions');
    setSuccess(ar ? 'تم إنشاء إصدار CAD كمسودة.' : 'CAD design draft created.');
  });

  const addDesignLayer = () => runAction(async () => {
    const active = designVersions.find((v) => v.id === selectedDesignId);
    if (!active || active.status !== 'draft') throw new Error(ar ? 'اختر إصدار تصميم مسودة.' : 'Select a draft design version.');
    if (!designLayer.layer_name_ar.trim()) throw new Error(ar ? 'اسم الطبقة مطلوب.' : 'Layer name is required.');
    const next = Math.max(0, ...designLayers.map((x) => Number(x.display_order) || 0)) + 1;
    await manufacturingEngineeringApi.addDesignLayer({ design_version_id: selectedDesignId, layer_code: null, layer_name_ar: designLayer.layer_name_ar.trim(), layer_name_en: null, layer_type: designLayer.layer_type, display_order: next, face_scope: designLayer.face_scope || null, thickness_mm: numberOrNull(designLayer.thickness_mm), material_id: null, source_reference: designLayer.source_reference.trim() || null, notes: designLayer.notes.trim() || null });
    setDesignLayers(await manufacturingEngineeringApi.getDesignLayers(selectedDesignId)); setDesignLayer({ layer_name_ar: '', layer_type: 'foam', face_scope: 'internal', thickness_mm: '', source_reference: '', notes: '' });
    onLogAudit?.('ADD_DESIGN_LAYER', `Added design layer ${designLayer.layer_name_ar}`, selectedDesignId, 'product_design_layers');
    setSuccess(ar ? 'تمت إضافة الطبقة.' : 'Design layer added.');
  });

  const saveDesignLayerLayout = async (layer: any, editor2d: any) => {
    await manufacturingEngineeringApi.updateDesignLayer(layer.id, {
      layer_code: layer.layer_code || null,
      layer_name_ar: layer.layer_name_ar,
      layer_name_en: layer.layer_name_en || null,
      layer_type: layer.layer_type,
      display_order: layer.display_order,
      face_scope: layer.face_scope || null,
      thickness_mm: layer.thickness_mm == null ? null : Number(layer.thickness_mm),
      material_id: layer.material_id || null,
      source_reference: layer.source_reference || null,
      notes: layer.notes || null,
      layer_payload: { ...(layer.layer_payload || {}), editor2d }
    });
    setDesignLayers(await manufacturingEngineeringApi.getDesignLayers(selectedDesignId));
    onLogAudit?.('UPDATE_DESIGN_LAYER_LAYOUT', `Updated 2D layout for ${layer.layer_name_ar}`, layer.id, 'product_design_layers');
  };

  const deleteDesignLayer = (layer: any) => runAction(async () => {
    if (!window.confirm(ar ? `حذف الطبقة «${layer.layer_name_ar}»؟` : `Delete layer "${layer.layer_name_ar}"?`)) return;
    await manufacturingEngineeringApi.deleteDesignLayer(layer.id); setDesignLayers(await manufacturingEngineeringApi.getDesignLayers(selectedDesignId));
    onLogAudit?.('DELETE_DESIGN_LAYER', `Deleted design layer ${layer.layer_name_ar}`, layer.id, 'product_design_layers');
  });

  const uploadDesignAsset = (file?: File) => runAction(async () => {
    const active = designVersions.find((v) => v.id === selectedDesignId);
    if (!active || active.status !== 'draft' || !file) throw new Error(ar ? 'اختر إصدارًا مسودة وملفًا صالحًا.' : 'Select a draft design and a valid file.');
    const ext = file.name.toLowerCase();
    const kind = ext.endsWith('.svg') || ext.endsWith('.png') || ext.endsWith('.jpg') || ext.endsWith('.jpeg') || ext.endsWith('.webp') ? 'render_2d' : 'reference_drawing';
    await manufacturingEngineeringApi.uploadDesignAsset(selectedDesignId, file, kind);
    setSuccess(ar ? 'تم رفع الأصل إلى مساحة CAD الخاصة.' : 'Asset uploaded to private CAD storage.');
  });

  const transitionBomRouting = (entity: 'bom'|'routing', id: string, action: 'approve'|'retire') => runAction(async () => {
    await manufacturingEngineeringApi.transitionBomRouting(entity,id,action,action==='approve'?effectiveFrom:null,action==='retire'?effectiveTo:null,lifecycleNotes.trim()||null);
    await loadForModel(modelId);
    setSuccess(ar ? (action==='approve'?'تم اعتماد الإصدار بتاريخ السريان المحدد.':'تم إيقاف الإصدار مع الحفاظ على محتواه التاريخي.') : (action==='approve'?'Version approved with the requested effective date.':'Version retired; its engineering content remains unchanged.'));
  });

  const transitionDesign = (id:string, action:'submit'|'approve'|'retire') => runAction(async()=>{
    await manufacturingEngineeringApi.transitionDesignVersion(id,action,action==='approve'?effectiveFrom:null,action==='retire'?effectiveTo:null,lifecycleNotes.trim()||null);
    await loadForModel(modelId);
    setSuccess(ar ? 'تم تحديث حالة إصدار التصميم عبر مسار الاعتماد.' : 'Design version workflow status updated.');
  });

  const createProductionVersion = () => runAction(async()=>{
    if(!modelId||!productionVersionCode.trim()||!productionBomId||!productionRoutingId||!productionLineType) throw new Error(ar?'أدخل رمز الإصدار واختر BOM وRouting معتمدين.':'Enter a version code and select approved BOM and Routing versions.');
    await manufacturingEngineeringApi.createProductionVersion({model_id:modelId,version_code:productionVersionCode.trim(),bom_version_id:productionBomId,routing_version_id:productionRoutingId,design_version_id:productionDesignId||null,production_line_type:productionLineType});
    setProductionVersionCode('');
    await loadForModel(modelId);
    setSuccess(ar?'تم إنشاء Production Version كمسودة.':'Production Version draft created.');
  });

  const saveProductionVersionDraft = () => runAction(async()=>{
    if (!editingProductionVersionId) throw new Error(ar ? 'اختر مسودة لتعديلها.' : 'Select a draft to edit.');
    if (!productionVersionCode.trim() || !productionBomId || !productionRoutingId || !productionLineType) throw new Error(ar ? 'أدخل الرمز واختر BOM وRouting معتمدين.' : 'Enter a code and select approved BOM and Routing.');
    await manufacturingEngineeringApi.updateProductionVersionDraft(editingProductionVersionId, {
      version_code: productionVersionCode.trim(), bom_version_id: productionBomId,
      routing_version_id: productionRoutingId, design_version_id: productionDesignId || null,
      production_line_type: productionLineType
    });
    setEditingProductionVersionId(null); setProductionVersionCode('');
    await loadForModel(modelId);
    setSuccess(ar ? 'تم حفظ تعديلات مسودة إصدار الإنتاج.' : 'Production Version draft changes saved.');
    onLogAudit?.('UPDATE_PRODUCTION_VERSION_DRAFT', `Updated draft Production Version ${productionVersionCode.trim()}`, editingProductionVersionId, 'production_versions');
  });

  const cancelProductionVersionEdit = () => {
    setEditingProductionVersionId(null); setProductionVersionCode('');
    setProductionBomId(bomVersions.find((v:any)=>v.status==='approved')?.id || '');
    setProductionRoutingId(routingVersions.find((v:any)=>v.status==='approved')?.id || '');
    setProductionDesignId(designVersions.find((v:any)=>v.status==='approved')?.id || '');
    setProductionLineType('');
  };

  const transitionProduction = (id:string, action:'submit'|'approve'|'retire'|'set_default') => runAction(async()=>{
    await manufacturingEngineeringApi.transitionProductionVersion(id,action,action==='approve'?effectiveFrom:null,action==='retire'?effectiveTo:null,action==='approve'?productionDefault:false,lifecycleNotes.trim()||null);
    await loadForModel(modelId);
    setSuccess(ar?'تم تحديث إصدار الإنتاج وسجل الاعتماد.':'Production Version workflow and audit record updated.');
  });

  const tabs: { id: Tab; label: string; icon: React.ComponentType<any> }[] = [
    { id: 'bom', label: ar ? 'BOM Builder ومكونات المنتج' : 'BOM Builder', icon: Layers },
    { id: 'routing', label: ar ? 'Routing ومراحل التشغيل' : 'Routing & Operations', icon: WorkflowIcon },
    { id: 'production', label: ar ? 'إصدارات الإنتاج والاعتماد' : 'Production Versions & Approval', icon: Factory },
    { id: 'spec', label: ar ? 'المواصفات الهندسية للموديل' : 'Model Engineering', icon: Settings2 },
    { id: 'design', label: ar ? 'CAD والتصميم الطبقي' : 'CAD & Layer Design', icon: Layers },
    { id: 'quality', label: ar ? 'جودة بيانات المصدر' : 'Source Data Quality', icon: Database },
    { id: 'machines', label: ar ? 'الماكينات والطاقة' : 'Machines & Capacity', icon: Factory },
    { id: 'change', label: ar ? 'التغيير الهندسي' : 'Engineering Change', icon: ClipboardList }
  ];
  const selectedBom = bomVersions.find((v) => v.id === selectedBomId);
  const selectedRouting = routingVersions.find((v) => v.id === selectedRoutingId);
  const bomReadiness = assessBomReleaseReadiness(bomComponents, activeMaterials);
  const routingReadiness = assessRoutingReleaseReadiness(routingSteps, machineMaster);

  return (
    <div className="erp-engineering-center space-y-5" dir={ar ? 'rtl' : 'ltr'}>
      <section className="erp-module-hero rounded-3xl border border-slate-200 bg-gradient-to-br from-white to-emerald-50 p-6 shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3"><div className="rounded-2xl bg-emerald-100 p-3 text-emerald-700"><Factory className="h-7 w-7" /></div><div><h1 className="text-xl font-black text-slate-900">{ar ? 'هندسة المنتج والتصنيع' : 'Product Engineering & Manufacturing'}</h1><p className="mt-1 max-w-3xl text-xs leading-6 text-slate-600">{ar ? 'إدارة مواصفات الموديل ومسودات BOM وRouting. مصدر البيانات Supabase؛ لا توجد قوائم تشغيلية وهمية أو استيراد تلقائي لملفات Excel.' : 'Manage model specifications and draft BOM/routing versions using Supabase as the source of truth. No mock operational data or automatic workbook import is used.'}</p></div></div>
          <div className="min-w-[260px]"><label className={labelClass}>{ar ? 'الموديل' : 'Model'}</label><select className={inputClass} value={modelId} onChange={(e) => setModelId(e.target.value)} disabled={!models.length}><option value="">{ar ? 'اختر موديلًا من قاعدة البيانات' : 'Select a database model'}</option>{models.map((m) => <option key={m.id} value={m.id}>{m.name_ar || m.name_en || m.name} — {brands.find((b) => b.id === (m.brand_id || m.brandId))?.name_ar || ''}</option>)}</select></div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">{tabs.map((item) => { const Icon = item.icon; return <button key={item.id} onClick={() => setTab(item.id)} className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-bold ${tab === item.id ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-emerald-300'}`}><Icon className="h-4 w-4" />{item.label}</button>; })}<button onClick={() => modelId && void loadForModel(modelId)} disabled={!modelId || loading} className="mr-auto flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold text-slate-600"><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />{ar ? 'تحديث من قاعدة البيانات' : 'Refresh from database'}</button></div>
      </section>

      {error && <div className="flex items-start gap-2 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs leading-6 text-amber-900"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /><span>{error}</span></div>}
      {success && <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-bold text-emerald-800">{success}</div>}
      {!selectedModel && tab !== 'quality' && tab !== 'machines' && tab !== 'change' && <div className={panelClass}><p className="text-xs text-slate-600">{ar ? 'لا توجد موديلات محملة من Supabase. راجع اتصال قاعدة البيانات والبيانات الأساسية.' : 'No models were loaded from Supabase. Check the connection and live master data.'}</p></div>}

      {tab === 'quality' && <SourceDataQualityPanel lang={lang} currentRole={currentRole} />}
      {tab === 'machines' && <FactoryMachineManagementPanel lang={lang} currentRole={currentRole} onLogAudit={onLogAudit} />}
      {tab === 'change' && <EngineeringChangeManagementPanel models={models} currentRole={currentRole} lang={lang} onLogAudit={onLogAudit} />}

      {selectedModel && tab === 'spec' && <section className={`${panelClass} space-y-4`}>
        <div><h2 className="text-sm font-black text-slate-900">{ar ? 'المواصفات الهندسية للموديل' : 'Model Engineering Specification'}</h2><p className="mt-1 text-[11px] leading-5 text-slate-500">{ar ? 'تسجل القيم المؤكدة فقط. يمكن ترك الحقول غير المحسومة فارغة وتوثيق مصدر كل قيمة.' : 'Enter only confirmed values. Leave unresolved fields blank and record the source of each value.'}</p></div>
        {!canEdit && <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600">{ar ? 'العرض متاح؛ تعديل البيانات الرئيسية محصور في Administrator وفق حوكمة المشروع.' : 'Read-only. Master-data edits are reserved for Administrator under project governance.'}</p>}
        <div className="grid gap-4 md:grid-cols-2">
          <div><label className={labelClass}>{ar ? 'نوع التركيب (كما بالمصدر)' : 'Construction type (source term)'}</label><input className={inputClass} value={spec.construction_type} disabled={!canEdit} onChange={(e) => setSpec({ ...spec, construction_type: e.target.value })} /></div>
          <div><label className={labelClass}>{ar ? 'نظام التصنيع' : 'Manufacturing system'}</label><input className={inputClass} value={spec.manufacturing_system} disabled={!canEdit} onChange={(e) => setSpec({ ...spec, manufacturing_system: e.target.value })} placeholder={ar ? 'مثال: أمريكي / ألماني — وفق المصدر' : 'e.g. American / German — source-confirmed'} /></div>
          <div><label className={labelClass}>{ar ? 'تكوين الأوجه' : 'Face configuration'}</label><input className={inputClass} value={spec.face_configuration} disabled={!canEdit} onChange={(e) => setSpec({ ...spec, face_configuration: e.target.value })} placeholder={ar ? 'متماثل / وجه علوي / Pillow Top...' : 'Symmetric / top-only / Pillow Top...'} /></div>
          <div><label className={labelClass}>{ar ? 'قطر سلك السوست (مم)' : 'Spring wire diameter (mm)'}</label><input className={inputClass} type="number" min="0.01" step="0.01" value={spec.spring_wire_diameter_mm} disabled={!canEdit} onChange={(e) => setSpec({ ...spec, spring_wire_diameter_mm: e.target.value })} /></div>
          <div className="md:col-span-2"><label className={labelClass}>{ar ? 'مرجع المصدر' : 'Source reference'}</label><input className={inputClass} value={spec.source_reference} disabled={!canEdit} onChange={(e) => setSpec({ ...spec, source_reference: e.target.value })} placeholder="Models BOM.xlsx / sheet name" /></div>
          <div className="md:col-span-2"><label className={labelClass}>{ar ? 'ملاحظات / نقاط غير محسومة' : 'Notes / unresolved points'}</label><textarea className={inputClass} rows={3} value={spec.notes} disabled={!canEdit} onChange={(e) => setSpec({ ...spec, notes: e.target.value })} /></div>
        </div>
        {canEdit && <button onClick={() => void saveSpec()} disabled={busy || !modelId} className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-black text-white disabled:opacity-50"><Save className="h-4 w-4" />{ar ? 'حفظ المواصفات' : 'Save specification'}</button>}
      </section>}

      {selectedModel && (tab === 'bom' || tab === 'routing') && <section className={`${panelClass} space-y-3`}>
        <div><h2 className="text-sm font-black">{ar ? 'مقارنة تفصيلية بين الإصدارات الهندسية' : 'Engineering revision detail comparison'}</h2><p className="mt-1 text-[11px] text-slate-500">{ar ? 'مقارنة قراءة فقط للمكونات أو العمليات المسجلة. لا يتم استنتاج قيم مفقودة أو اعتماد أي إصدار.' : 'Read-only comparison of recorded components or operations. Missing values are not inferred and no revision is approved.'}</p></div>
        <div className="grid gap-2 md:grid-cols-[1fr_1fr_auto]">
          <select className={inputClass} value={(tab === 'bom' ? compareBomVersionIds : compareRoutingVersionIds)[0]} onChange={e => tab === 'bom' ? setCompareBomVersionIds(old => [e.target.value, old[1]]) : setCompareRoutingVersionIds(old => [e.target.value, old[1]])}>
            <option value="">{ar ? 'الإصدار الأول' : 'First revision'}</option>{(tab === 'bom' ? bomVersions : routingVersions).map(v => <option key={v.id} value={v.id}>{v.version_code} · {v.status}</option>)}
          </select>
          <select className={inputClass} value={(tab === 'bom' ? compareBomVersionIds : compareRoutingVersionIds)[1]} onChange={e => tab === 'bom' ? setCompareBomVersionIds(old => [old[0], e.target.value]) : setCompareRoutingVersionIds(old => [old[0], e.target.value])}>
            <option value="">{ar ? 'الإصدار الثاني' : 'Second revision'}</option>{(tab === 'bom' ? bomVersions : routingVersions).map(v => <option key={v.id} value={v.id}>{v.version_code} · {v.status}</option>)}
          </select>
          <button onClick={() => void runEngineeringComparison(tab)} disabled={comparisonBusy} className="rounded-xl bg-indigo-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{comparisonBusy ? (ar ? 'جارٍ المقارنة...' : 'Comparing...') : (ar ? 'مقارنة التفاصيل' : 'Compare details')}</button>
        </div>
        {engineeringComparison?.kind === tab && <div className="overflow-x-auto rounded-xl border border-slate-200"><div className="flex flex-wrap items-center gap-3 bg-slate-50 p-3 text-[10px] font-bold"><span>{engineeringComparison.leftCode} ↔ {engineeringComparison.rightCode}</span><span className="text-emerald-700">{ar ? 'متطابق' : 'Unchanged'}: {engineeringComparison.rows.filter(r=>r.status==='unchanged').length}</span><span className="text-amber-700">{ar ? 'معدل' : 'Changed'}: {engineeringComparison.rows.filter(r=>r.status==='changed').length}</span><span className="text-sky-700">{ar ? 'مضاف' : 'Added'}: {engineeringComparison.rows.filter(r=>r.status==='added').length}</span><span className="text-rose-700">{ar ? 'محذوف' : 'Removed'}: {engineeringComparison.rows.filter(r=>r.status==='removed').length}</span></div>
          <table className="w-full min-w-[760px] text-[10px]"><thead className="bg-white text-slate-500"><tr><th className="p-2 text-start">{ar?'الحالة':'Status'}</th><th className="p-2 text-start">{ar?'الترتيب':'Sequence'}</th><th className="p-2 text-start">{ar?'البيان':'Description'}</th><th className="p-2 text-start">{engineeringComparison.leftCode}</th><th className="p-2 text-start">{engineeringComparison.rightCode}</th><th className="p-2 text-start">{ar?'الحقول المختلفة':'Changed fields'}</th></tr></thead><tbody>{engineeringComparison.rows.map(row => { const a=row.left||{}; const b=row.right||{}; const seq=a.step_sequence??a.sequence_no??b.step_sequence??b.sequence_no??'—'; const desc=a.operation_name_ar||b.operation_name_ar||a.component_name_ar||b.component_name_ar||'—'; const value=(r:any)=>engineeringComparison.kind==='routing'?[r.department_code,r.machine_or_line,r.estimated_minutes==null?'—':`${r.estimated_minutes} min`,r.measured_minutes==null?'—':`${r.measured_minutes} min`].filter(Boolean).join(' · '):[r.component_code,r.quantity==null?'—':`${r.quantity} ${r.unit_of_measure||''}`,r.length_cm??'—',r.width_cm??'—',r.height_cm??'—'].join(' · '); return <tr key={row.key} className="border-t border-slate-100"><td className={`p-2 font-bold ${row.status==='changed'?'text-amber-700':row.status==='added'?'text-sky-700':row.status==='removed'?'text-rose-700':'text-emerald-700'}`}>{row.status}</td><td className="p-2">{seq}</td><td className="p-2 font-bold">{desc}</td><td className="p-2">{row.left?value(a):'—'}</td><td className="p-2">{row.right?value(b):'—'}</td><td className="p-2">{row.changedFields.join(', ')||'—'}</td></tr>; })}</tbody></table>
        </div>}
      </section>}

      {selectedModel && tab === 'bom' && <div className="grid gap-4 xl:grid-cols-[0.85fr_1.15fr]">
        <section className={`${panelClass} space-y-4`}>
          <div><h2 className="text-sm font-black text-slate-900">{ar ? 'إصدارات BOM' : 'BOM Versions'}</h2><p className="mt-1 text-[11px] leading-5 text-slate-500">{ar ? 'لا يتم تطبيق قاعدة طرح عامة على المكونات. أدخل أبعاد كل مكوّن من مصدر الموديل، وسجّل التعارضات بدل تعديلها.' : 'No global dimension-subtraction rule is applied. Capture each component from its model source and record discrepancies instead of silently correcting them.'}</p></div>
          <div className="space-y-2"><label className={labelClass}>{ar ? 'اختيار الإصدار' : 'Select version'}</label><select className={inputClass} value={selectedBomId} onChange={async (e) => { setSelectedBomId(e.target.value); setBomComponents(e.target.value ? await manufacturingEngineeringApi.getBomComponents(e.target.value).catch((err) => { setError(err.message); return []; }) : []); }}><option value="">{ar ? 'لا يوجد إصدار محدد' : 'No version selected'}</option>{bomVersions.map((v) => <option key={v.id} value={v.id}>{v.version_code} · {v.status}</option>)}</select></div>
          {selectedBom && <div className="rounded-xl bg-slate-50 p-3 text-[11px] leading-5 text-slate-600"><div><b>{ar ? 'الحالة:' : 'Status:'}</b> {selectedBom.status}</div><div><b>{ar ? 'مرجع المصدر:' : 'Source:'}</b> {selectedBom.source_reference || '—'}</div><div>{selectedBom.notes || ''}</div></div>}
          {selectedBom?.status === 'draft' && <div className={`rounded-xl border p-3 text-[11px] ${bomReadiness.ready ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-rose-200 bg-rose-50 text-rose-900'}`}><div className="font-black">{ar ? 'فحص جاهزية اعتماد BOM' : 'BOM release preflight'} · {bomReadiness.ready ? (ar ? 'مستوفٍ مبدئيًا' : 'Preflight passed') : (ar ? 'توجد موانع' : 'Blocked')}</div><div className="mt-1">{ar ? `عدد المكونات: ${bomReadiness.componentCount} · الموانع: ${bomReadiness.blockers.length} · التحذيرات: ${bomReadiness.warnings.length}` : `Components: ${bomReadiness.componentCount} · Blockers: ${bomReadiness.blockers.length} · Warnings: ${bomReadiness.warnings.length}`}</div>{bomReadiness.blockers.map((item, idx) => <div key={`${item}-${idx}`} className="mt-1">• {item.replaceAll('_',' ')}</div>)}{bomReadiness.warnings.map((item, idx) => <div key={`${item}-${idx}`} className="mt-1 opacity-80">{ar ? 'تحذير: ' : 'Warning: '}{item.replaceAll('_',' ')}</div>)}</div>}
          {selectedBom && canManageVersions && ['draft','approved'].includes(selectedBom.status) && <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/50 p-3"><div className="text-xs font-black">{ar?'اعتماد / إيقاف إصدار BOM':'BOM approval / retirement'}</div><div className="grid gap-2 sm:grid-cols-2"><div><label className={labelClass}>{ar?'تاريخ السريان':'Effective from'}</label><input className={inputClass} type="date" value={effectiveFrom} onChange={e=>setEffectiveFrom(e.target.value)}/></div><div><label className={labelClass}>{ar?'تاريخ الإيقاف':'Retirement effective to'}</label><input className={inputClass} type="date" value={effectiveTo} onChange={e=>setEffectiveTo(e.target.value)}/></div></div><input className={inputClass} value={lifecycleNotes} onChange={e=>setLifecycleNotes(e.target.value)} placeholder={ar?'ملاحظات الاعتماد / الإيقاف':'Approval / retirement notes'}/>{selectedBom.status==='draft'?<button onClick={()=>void transitionBomRouting('bom',selectedBom.id,'approve')} disabled={busy||!effectiveFrom||!bomReadiness.ready} className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">{ar?'اعتماد BOM':'Approve BOM'}</button>:<button onClick={()=>void transitionBomRouting('bom',selectedBom.id,'retire')} disabled={busy||!effectiveTo} className="rounded-lg bg-slate-800 px-3 py-2 text-xs font-bold text-white">{ar?'إيقاف إصدار BOM':'Retire BOM version'}</button>}</div>}
          {canEdit && <div className="border-t border-slate-100 pt-4"><h3 className="mb-3 text-xs font-black text-slate-800">{ar ? 'إنشاء إصدار مسودة' : 'Create draft version'}</h3><div className="space-y-3"><div><label className={labelClass}>{ar ? 'رمز الإصدار *' : 'Version code *'}</label><input className={inputClass} value={bomVersionCode} onChange={(e) => setBomVersionCode(e.target.value)} placeholder="BOM-2026-01" /></div><div><label className={labelClass}>{ar ? 'مرجع المصدر' : 'Source reference'}</label><input className={inputClass} value={bomSource} onChange={(e) => setBomSource(e.target.value)} placeholder="Models BOM.xlsx / model sheet" /></div><div><label className={labelClass}>{ar ? 'ملاحظات' : 'Notes'}</label><textarea rows={2} className={inputClass} value={bomNotes} onChange={(e) => setBomNotes(e.target.value)} /></div><button onClick={() => void createBomDraft()} disabled={busy || !bomVersionCode.trim()} className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-black text-white disabled:opacity-50"><Plus className="h-4 w-4" />{ar ? 'إنشاء مسودة' : 'Create draft'}</button>{selectedBom && ['draft','approved'].includes(selectedBom.status) && <button onClick={() => void cloneSelectedBom()} disabled={busy || !bomVersionCode.trim()} className="inline-flex items-center gap-2 rounded-xl border border-sky-300 bg-white px-4 py-2.5 text-xs font-black text-sky-800 disabled:opacity-50">{ar ? 'نسخ الإصدار المحدد إلى مسودة قابلة للتعديل' : 'Copy selected version into editable draft'}</button>}</div></div>}
          <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] leading-5 text-amber-900">{ar ? 'اعتماد BOM يتطلب ربط كل مكوّن إلزامي بسجل خامة نشط في Material Master. لا يتم اعتماد المسودة أو نشرها تلقائيًا.' : 'BOM approvals require every required component to map to an active Material Master record. Drafts are never approved or published automatically.'}</p>
        </section>
        <section className={`${panelClass} space-y-4`}>
          <div className="flex items-center justify-between gap-2"><div><h2 className="text-sm font-black text-slate-900">{ar ? 'مكونات الإصدار' : 'Version Components'}</h2><p className="mt-1 text-[11px] text-slate-500">{selectedBom ? `${selectedBom.version_code} · ${bomComponents.length}` : (ar ? 'اختر إصدارًا لعرض مكوناته' : 'Choose a version to view its components')}</p></div><ClipboardList className="h-5 w-5 text-emerald-600" /></div>
          {selectedBom && <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11px] md:grid-cols-4"><div><span className="block text-slate-500">{ar ? 'إجمالي المكونات' : 'Components'}</span><b className="text-sm text-slate-900">{bomComponents.length}</b></div><div><span className="block text-slate-500">{ar ? 'خامات مطلوبة غير مربوطة' : 'Required unmapped'}</span><b className={bomComponents.filter((x) => x.is_required && !x.material_id).length ? 'text-sm text-amber-700' : 'text-sm text-emerald-700'}>{bomComponents.filter((x) => x.is_required && !x.material_id).length}</b></div><div><span className="block text-slate-500">{ar ? 'مراجع مصدر ناقصة' : 'Missing source refs'}</span><b className="text-sm text-slate-900">{bomComponents.filter((x) => !String(x.source_reference || '').trim()).length}</b></div><div><span className="block text-slate-500">{ar ? 'أسماء ناقصة' : 'Missing names'}</span><b className="text-sm text-slate-900">{bomComponents.filter((x) => !String(x.component_name_ar || '').trim()).length}</b></div></div>}
          {selectedBom?.status === 'draft' && canEdit && <p className="rounded-xl border border-sky-200 bg-sky-50 p-3 text-[11px] leading-5 text-sky-900">{ar ? 'يمكن تعديل أي مكوّن موجود من زر القلم، بما في ذلك الكميات والأكواد والأبعاد الناقصة. لا تُملأ الأبعاد تلقائيًا؛ أدخل القيمة المؤكدة من مصدر المصنع فقط.' : 'Use the edit button to update existing components, including missing dimensions. Dimensions are never auto-invented; enter only factory-confirmed values.'}</p>}
          {selectedBom?.status === 'draft' && canEdit && <div className="grid gap-3 rounded-2xl border border-emerald-100 bg-emerald-50/50 p-4 md:grid-cols-2">
            <div><label className={labelClass}>{ar ? 'اسم المكون بالعربية *' : 'Component name *'}</label><input className={inputClass} value={component.component_name_ar} onChange={(e) => setComponent({ ...component, component_name_ar: e.target.value })} /></div>
            <div><label className={labelClass}>{ar ? 'اسم المكون بالإنجليزية' : 'Component name (English)'}</label><input className={inputClass} value={component.component_name_en} onChange={(e) => setComponent({ ...component, component_name_en: e.target.value })} /></div>
            <div><label className={labelClass}>{ar ? 'كود الخامة كما بالمصدر' : 'Source material code'}</label><input className={inputClass} value={component.component_code} onChange={(e) => setComponent({ ...component, component_code: e.target.value })} /></div>
            <div><label className={labelClass}>{ar ? 'ربط بالخامة التشغيلية' : 'Operational Material Master mapping'}</label><select className={inputClass} value={component.material_id || ''} onChange={(e) => { const selected = activeMaterials.find((m:any) => m.id === e.target.value); setComponent({ ...component, material_id: e.target.value, unit_of_measure: !String(component.unit_of_measure || '').trim() && selected?.base_uom ? selected.base_uom : component.unit_of_measure }); }}><option value="">{ar ? 'غير مربوط — يمنع اعتماد المكوّن الإلزامي' : 'Unmapped — blocks required-component approval'}</option>{activeMaterials.map((m:any) => <option key={m.id} value={m.id}>{m.material_code} · {m.name_ar} · {m.base_uom}</option>)}</select><p className="mt-1 text-[10px] text-slate-500">{ar ? 'الربط لا يغيّر كود المصدر أو الكمية أو الأبعاد. تأكد من وحدة القياس يدويًا.' : 'Mapping does not alter source code, quantity or dimensions. Confirm the unit of measure manually.'}</p></div>
            <div><label className={labelClass}>{ar ? 'نوع المكون' : 'Component type'}</label><input className={inputClass} value={component.component_type} onChange={(e) => setComponent({ ...component, component_type: e.target.value })} placeholder={ar ? 'طبقة / بلصة / قماش / تغليف...' : 'Layer / patch / fabric / packaging...'} /></div>
            <div><label className={labelClass}>{ar ? 'الكمية *' : 'Quantity *'}</label><input className={inputClass} type="number" min="0.00001" step="0.00001" value={component.quantity} onChange={(e) => setComponent({ ...component, quantity: e.target.value })} /></div>
            <div><label className={labelClass}>{ar ? 'وحدة القياس *' : 'Unit *'}</label><input className={inputClass} value={component.unit_of_measure} onChange={(e) => setComponent({ ...component, unit_of_measure: e.target.value })} /></div>
            <div><label className={labelClass}>{ar ? 'الطول (سم)' : 'Length (cm)'}</label><input className={inputClass} type="number" min="0.001" step="0.001" value={component.length_cm} onChange={(e) => setComponent({ ...component, length_cm: e.target.value })} /></div>
            <div><label className={labelClass}>{ar ? 'العرض (سم)' : 'Width (cm)'}</label><input className={inputClass} type="number" min="0.001" step="0.001" value={component.width_cm} onChange={(e) => setComponent({ ...component, width_cm: e.target.value })} /></div>
            <div><label className={labelClass}>{ar ? 'الارتفاع (سم)' : 'Height (cm)'}</label><input className={inputClass} type="number" min="0.001" step="0.001" value={component.height_cm} onChange={(e) => setComponent({ ...component, height_cm: e.target.value })} /></div>
            <div><label className={labelClass}>{ar ? 'الوجه / النطاق' : 'Face / scope'}</label><input className={inputClass} value={component.face_scope} onChange={(e) => setComponent({ ...component, face_scope: e.target.value })} placeholder={ar ? 'علوي / سفلي / وجهان / داخلي' : 'Top / bottom / both / internal'} /></div>
            <div><label className={labelClass}>{ar ? 'طريقة التثبيت' : 'Attachment method'}</label><input className={inputClass} value={component.attachment_method} onChange={(e) => setComponent({ ...component, attachment_method: e.target.value })} /></div>
            <div><label className={labelClass}>{ar ? 'مرجع المصدر' : 'Source reference'}</label><input className={inputClass} value={component.source_reference} onChange={(e) => setComponent({ ...component, source_reference: e.target.value })} /></div>
            <div className="md:col-span-2"><label className={labelClass}>{ar ? 'الوصف الأصلي كما ورد في المصدر' : 'Original source description'}</label><textarea className={inputClass} rows={2} value={component.source_description} onChange={(e) => setComponent({ ...component, source_description: e.target.value })} /></div>
            <div className="md:col-span-2"><label className={labelClass}>{ar ? 'ملاحظات / تعارضات' : 'Notes / conflicts'}</label><textarea className={inputClass} rows={2} value={component.notes} onChange={(e) => setComponent({ ...component, notes: e.target.value })} /></div>
            <label className="flex items-center gap-2 text-xs font-bold text-slate-700 md:col-span-2"><input type="checkbox" checked={component.is_required} onChange={(e) => setComponent({ ...component, is_required: e.target.checked })} />{ar ? 'مكوّن مطلوب وفق المصدر' : 'Required component per source'}</label>
            <div className="md:col-span-2 flex flex-wrap items-center gap-2"><button onClick={() => void addComponent()} disabled={busy} className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-black text-white disabled:opacity-50">{editingBomComponentId ? <Save className="h-4 w-4" /> : <Plus className="h-4 w-4" />}{editingBomComponentId ? (ar ? 'حفظ تعديلات المكوّن' : 'Save component changes') : (ar ? 'إضافة المكون للمسودة' : 'Add component to draft')}</button>{editingBomComponentId && <button type="button" onClick={() => resetBomComponentForm()} className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-600"><X className="h-4 w-4" />{ar ? 'إلغاء التعديل' : 'Cancel edit'}</button>}</div>
          </div>}
          <div className="overflow-x-auto rounded-xl border border-slate-200"><table className="w-full min-w-[900px] text-xs"><thead className="bg-slate-50 text-slate-500"><tr><th className="p-3 text-start">#</th><th className="p-3 text-start">{ar ? 'المكون' : 'Component'}</th><th className="p-3 text-start">{ar ? 'الكود' : 'Code'}</th><th className="p-3 text-start">{ar ? 'الخامة المرتبطة' : 'Mapped material'}</th><th className="p-3 text-start">{ar ? 'الكمية' : 'Quantity'}</th><th className="p-3 text-start">{ar ? 'الأبعاد (ط×ع×ا)' : 'Dimensions (L×W×H)'}</th><th className="p-3 text-start">{ar ? 'النطاق' : 'Scope'}</th>{selectedBom?.status === 'draft' && canEdit && <th className="p-3 text-start">{ar ? 'إجراءات' : 'Actions'}</th>}</tr></thead><tbody className="divide-y divide-slate-100">{bomComponents.map((c) => <tr key={c.id} className={editingBomComponentId === c.id ? 'bg-emerald-50' : ''}><td className="p-3">{c.sequence_no}</td><td className="p-3 font-bold text-slate-800">{c.component_name_ar}<div className="font-normal text-slate-400">{c.component_name_en || ''}</div></td><td className="p-3 font-mono">{c.component_code || '—'}</td><td className="p-3"><div className={c.material_id ? 'font-bold text-emerald-700' : c.is_required ? 'font-bold text-amber-700' : 'text-slate-500'}>{activeMaterials.find((m:any) => m.id === c.material_id)?.material_code || (c.is_required ? (ar ? 'غير مربوط' : 'Unmapped') : (ar ? 'اختياري' : 'Optional'))}</div><div className="text-[10px] text-slate-400">{activeMaterials.find((m:any) => m.id === c.material_id)?.name_ar || ''}</div></td><td className="p-3">{c.quantity} {c.unit_of_measure}</td><td className="p-3 font-mono">{[c.length_cm, c.width_cm, c.height_cm].map((v) => v ?? '—').join(' × ')}</td><td className="p-3">{c.face_scope || '—'}</td>{selectedBom?.status === 'draft' && canEdit && <td className="p-3"><div className="flex items-center gap-1"><button type="button" onClick={() => beginEditBomComponent(c)} title={ar ? 'تعديل المكوّن والأبعاد' : 'Edit component and dimensions'} className="rounded-lg border border-emerald-200 p-2 text-emerald-700 hover:bg-emerald-50"><Pencil className="h-3.5 w-3.5" /></button><button type="button" onClick={() => void duplicateBomComponent(c)} disabled={busy} title={ar ? 'نسخ المكوّن إلى صف جديد' : 'Duplicate component as a new row'} className="rounded-lg border border-sky-200 p-2 text-sky-700 hover:bg-sky-50"><Copy className="h-3.5 w-3.5" /></button><button type="button" onClick={() => void deleteBomComponent(c)} title={ar ? 'حذف من المسودة' : 'Delete from draft'} className="rounded-lg border border-rose-200 p-2 text-rose-700 hover:bg-rose-50"><Trash2 className="h-3.5 w-3.5" /></button></div></td>}</tr>)}{!bomComponents.length && <tr><td colSpan={selectedBom?.status === 'draft' && canEdit ? 8 : 7} className="p-7 text-center text-slate-400">{ar ? 'لا توجد مكونات محفوظة لهذا الإصدار.' : 'No components are stored for this version.'}</td></tr>}</tbody></table></div>
        </section>
      </div>}

      {selectedModel && tab === 'routing' && <div className="grid gap-4 xl:grid-cols-[0.85fr_1.15fr]">
        <section className={`${panelClass} space-y-4`}>
          <div><h2 className="text-sm font-black text-slate-900">{ar ? 'إصدارات Routing' : 'Routing Versions'}</h2><p className="mt-1 text-[11px] leading-5 text-slate-500">{ar ? 'يحفظ زمن التشغيل الإجمالي من المصدر منفصلًا عن أزمنة العمليات. لا يتم توزيع الزمن الإجمالي على الأقسام بالتخمين، ويمكن تكرار القسم في أكثر من خطوة.' : 'Source total time is stored separately from operation times. No aggregate time is guessed or split; an actual department can appear more than once in the route.'}</p></div>
          <div><label className={labelClass}>{ar ? 'اختيار الإصدار' : 'Select version'}</label><select className={inputClass} value={selectedRoutingId} onChange={async (e) => { setSelectedRoutingId(e.target.value); setRoutingSteps(e.target.value ? await manufacturingEngineeringApi.getRoutingSteps(e.target.value).catch((err) => { setError(err.message); return []; }) : []); }}><option value="">{ar ? 'لا يوجد إصدار محدد' : 'No version selected'}</option>{routingVersions.map((v) => <option key={v.id} value={v.id}>{v.version_code} · {v.status}</option>)}</select></div>
          {selectedRouting && <div className="rounded-xl bg-slate-50 p-3 text-[11px] leading-5 text-slate-600"><div><b>{ar ? 'نظام التصنيع:' : 'System:'}</b> {selectedRouting.manufacturing_system || '—'} · <b>{ar ? 'خط التشكيل:' : 'Forming line:'}</b> {selectedRouting.forming_line || '—'}</div><div><b>{ar ? 'زمن المصدر الإجمالي:' : 'Source total time:'}</b> {selectedRouting.source_total_minutes ?? '—'} {ar ? 'دقيقة' : 'min'} · <b>{ar ? 'كمية دورة المصدر:' : 'Source output quantity:'}</b> {selectedRouting.source_output_quantity ?? '—'}</div><div>{selectedRouting.source_time_scope || ''}</div><div>{selectedRouting.source_reference || ''}</div></div>}
          {selectedRouting?.status === 'draft' && <div className={`rounded-xl border p-3 text-[11px] ${routingReadiness.ready ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-rose-200 bg-rose-50 text-rose-900'}`}><div className="font-black">{ar ? 'فحص جاهزية اعتماد Routing' : 'Routing release preflight'} · {routingReadiness.ready ? (ar ? 'مستوفٍ مبدئيًا' : 'Preflight passed') : (ar ? 'توجد موانع' : 'Blocked')}</div><div className="mt-1">{ar ? `عدد العمليات: ${routingReadiness.stepCount} · الموانع: ${routingReadiness.blockers.length} · التحذيرات: ${routingReadiness.warnings.length}` : `Steps: ${routingReadiness.stepCount} · Blockers: ${routingReadiness.blockers.length} · Warnings: ${routingReadiness.warnings.length}`}</div>{routingReadiness.blockers.map((item, idx) => <div key={`${item}-${idx}`} className="mt-1">• {item.replaceAll('_',' ')}</div>)}{routingReadiness.warnings.map((item, idx) => <div key={`${item}-${idx}`} className="mt-1 opacity-80">{ar ? 'تحذير: ' : 'Warning: '}{item.replaceAll('_',' ')}</div>)}</div>}
          {selectedRouting && canManageVersions && ['draft','approved'].includes(selectedRouting.status) && <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/50 p-3"><div className="text-xs font-black">{ar?'اعتماد / إيقاف إصدار Routing':'Routing approval / retirement'}</div><div className="grid gap-2 sm:grid-cols-2"><div><label className={labelClass}>{ar?'تاريخ السريان':'Effective from'}</label><input className={inputClass} type="date" value={effectiveFrom} onChange={e=>setEffectiveFrom(e.target.value)}/></div><div><label className={labelClass}>{ar?'تاريخ الإيقاف':'Retirement effective to'}</label><input className={inputClass} type="date" value={effectiveTo} onChange={e=>setEffectiveTo(e.target.value)}/></div></div><input className={inputClass} value={lifecycleNotes} onChange={e=>setLifecycleNotes(e.target.value)} placeholder={ar?'ملاحظات الاعتماد / الإيقاف':'Approval / retirement notes'}/>{selectedRouting.status==='draft'?<button onClick={()=>void transitionBomRouting('routing',selectedRouting.id,'approve')} disabled={busy||!effectiveFrom||!routingReadiness.ready} className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">{ar?'اعتماد Routing':'Approve Routing'}</button>:<button onClick={()=>void transitionBomRouting('routing',selectedRouting.id,'retire')} disabled={busy||!effectiveTo} className="rounded-lg bg-slate-800 px-3 py-2 text-xs font-bold text-white">{ar?'إيقاف إصدار Routing':'Retire Routing version'}</button>}</div>}
          {canEdit && <div className="space-y-3 border-t border-slate-100 pt-4"><h3 className="text-xs font-black text-slate-800">{ar ? 'إنشاء إصدار Routing مسودة' : 'Create routing draft'}</h3><div><label className={labelClass}>{ar ? 'رمز الإصدار *' : 'Version code *'}</label><input className={inputClass} value={routingVersionCode} onChange={(e) => setRoutingVersionCode(e.target.value)} placeholder="ROUTING-2026-01" /></div><div><label className={labelClass}>{ar ? 'نظام التصنيع (وفق المصدر)' : 'Manufacturing system (source)'}</label><input className={inputClass} value={routingSystem} onChange={(e) => setRoutingSystem(e.target.value)} /></div><div><label className={labelClass}>{ar ? 'خط/ماكينة التشكيل' : 'Forming line / machine'}</label><input className={inputClass} value={formingLine} onChange={(e) => setFormingLine(e.target.value)} /></div><div className="grid grid-cols-2 gap-3"><div><label className={labelClass}>{ar ? 'إجمالي وقت المصدر بالدقائق' : 'Source total minutes'}</label><input className={inputClass} type="number" min="0.001" step="0.001" value={sourceMinutes} onChange={(e) => setSourceMinutes(e.target.value)} /></div><div><label className={labelClass}>{ar ? 'كمية الإنتاج في دورة المصدر' : 'Source output quantity'}</label><input className={inputClass} type="number" min="0.001" step="0.001" value={sourceOutputQuantity} onChange={(e) => setSourceOutputQuantity(e.target.value)} /></div></div><div><label className={labelClass}>{ar ? 'نطاق زمن المصدر' : 'Source time scope'}</label><input className={inputClass} value={sourceTimeScope} onChange={(e) => setSourceTimeScope(e.target.value)} /></div><div><label className={labelClass}>{ar ? 'مرجع المصدر' : 'Source reference'}</label><input className={inputClass} value={routingSource} onChange={(e) => setRoutingSource(e.target.value)} /></div><div><label className={labelClass}>{ar ? 'ملاحظات' : 'Notes'}</label><textarea className={inputClass} rows={2} value={routingNotes} onChange={(e) => setRoutingNotes(e.target.value)} /></div><button onClick={() => void createRoutingDraft()} disabled={busy || !routingVersionCode.trim()} className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-black text-white disabled:opacity-50"><Plus className="h-4 w-4" />{ar ? 'إنشاء مسودة Routing' : 'Create routing draft'}</button>{selectedRouting && ['draft','approved'].includes(selectedRouting.status) && <button onClick={() => void cloneSelectedRouting()} disabled={busy || !routingVersionCode.trim()} className="inline-flex items-center gap-2 rounded-xl border border-sky-300 bg-white px-4 py-2.5 text-xs font-black text-sky-800 disabled:opacity-50">{ar ? 'نسخ المسار المحدد إلى مسودة قابلة للتعديل' : 'Copy selected route into editable draft'}</button>}</div>}
        </section>
        <section className={`${panelClass} space-y-4`}>
          <div className="flex items-center justify-between gap-2"><div><h2 className="text-sm font-black text-slate-900">{ar ? 'ترتيب العمليات الفعلية' : 'Factory Operations'}</h2><p className="mt-1 text-[11px] text-slate-500">{ar ? `${routingSteps.length} عملية في الإصدار المحدد` : `${routingSteps.length} operations in selected version`}</p></div><Factory className="h-5 w-5 text-emerald-600" /></div>
          {selectedRouting && <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11px] md:grid-cols-4"><div><span className="block text-slate-500">{ar ? 'عدد العمليات' : 'Operations'}</span><b className="text-sm text-slate-900">{routingSteps.length}</b></div><div><span className="block text-slate-500">{ar ? 'أزمنة مقدرة ناقصة' : 'Missing estimates'}</span><b className="text-sm text-amber-700">{routingSteps.filter((x) => x.estimated_minutes == null).length}</b></div><div><span className="block text-slate-500">{ar ? 'أزمنة مقاسة ناقصة' : 'Missing measured times'}</span><b className="text-sm text-slate-900">{routingSteps.filter((x) => x.measured_minutes == null).length}</b></div><div><span className="block text-slate-500">{ar ? 'ماكينات/خطوط غير محددة' : 'Unassigned machines'}</span><b className="text-sm text-slate-900">{routingSteps.filter((x) => !x.machine_id).length}</b></div></div>}
          {selectedRouting?.status === 'draft' && canEdit && <div className="grid gap-3 rounded-2xl border border-emerald-100 bg-emerald-50/50 p-4 md:grid-cols-2"><div className="md:col-span-2 rounded-xl border border-emerald-200 bg-white p-3 text-[11px] leading-5 text-emerald-900">{ar ? 'أدخل ترتيب الأقسام يدويًا حسب المسار الفعلي للموديل. يمكن تكرار القسم، وترك الزمن فارغًا حتى يتم قياسه واعتماده.' : 'Enter the actual model route manually. Departments may repeat; leave time blank until measured and validated.'}</div><div><label className={labelClass}>{ar ? 'ترتيب العملية' : 'Step sequence'}</label><input className={inputClass} type="number" min="1" step="1" value={step.step_sequence} onChange={(e) => setStep({ ...step, step_sequence: e.target.value })} /></div><div><label className={labelClass}>{ar ? 'القسم الفعلي' : 'Actual department'}</label><select className={inputClass} value={step.department_code} onChange={(e) => setStep({ ...step, department_code: e.target.value, machine_id: '' })}><option value="">{ar?'اختر القسم':'Select department'}</option>{departments.map((d) => <option key={d.value} value={d.value}>{ar ? d.ar : d.en}</option>)}</select></div><div><label className={labelClass}>{ar ? 'اسم العملية بالعربية *' : 'Operation name *'}</label><input className={inputClass} value={step.operation_name_ar} onChange={(e) => setStep({ ...step, operation_name_ar: e.target.value })} /></div><div><label className={labelClass}>{ar ? 'اسم العملية بالإنجليزية' : 'Operation name (English)'}</label><input className={inputClass} value={step.operation_name_en} onChange={(e) => setStep({ ...step, operation_name_en: e.target.value })} /></div><div><label className={labelClass}>{ar ? 'الماكينة/الخط' : 'Machine / line'}</label><input className={inputClass} value={step.machine_or_line} onChange={(e) => setStep({ ...step, machine_or_line: e.target.value })} /></div><div><label className={labelClass}>{ar ? 'الماكينة المسجلة' : 'Registered machine'}</label><select className={inputClass} value={step.machine_id} disabled={!step.production_line_type} onChange={(e) => setStep({ ...step, machine_id: e.target.value, operation_code: '' })}><option value="">{ar ? 'غير محددة / لم تعتمد بعد' : 'Not assigned / not approved'}</option>{machineMaster.filter((m:any)=>m.department_code===step.department_code && m.source_reference && (!step.production_line_type || m.production_line_type==='both' || m.production_line_type===step.production_line_type)).map((m:any)=><option key={m.id} value={m.id}>{m.machine_code} · {m.name_ar} · {m.production_line_type}</option>)}</select></div><div><label className={labelClass}>{ar ? 'قدرة التشغيل المسجلة' : 'Registered machine capability'}</label><select className={inputClass} value={step.operation_code} disabled={!step.machine_id} onChange={(e)=>setStep({...step,operation_code:e.target.value})}><option value="">{ar ? 'اختر قدرة مثبتة للماكينة' : 'Select a registered machine capability'}</option>{(machineMaster.find((m:any)=>m.id===step.machine_id)?.machine_capabilities||[]).filter((c:any)=>c.is_active).map((c:any)=><option key={c.operation_code} value={c.operation_code}>{c.operation_code} · {c.operation_name_ar}</option>)}</select></div><div><label className={labelClass}>{ar ? 'نوع خط الإنتاج' : 'Production line type'}</label><select className={inputClass} value={step.production_line_type} onChange={(e)=>setStep({...step,production_line_type:e.target.value,machine_id:'',operation_code:''})}><option value="">{ar?'غير محدد':'Not specified'}</option><option value="both">both</option><option value="manual">manual</option><option value="automatic">automatic</option></select></div><div><label className={labelClass}>{ar ? 'زمن الإعداد (دقيقة)' : 'Setup minutes'}</label><input className={inputClass} type="number" min="0" step="0.001" value={step.setup_minutes} onChange={(e)=>setStep({...step,setup_minutes:e.target.value})} /></div><div><label className={labelClass}>{ar ? 'الزمن المقدر للعملية (اختياري)' : 'Estimated step minutes (optional)'}</label><input className={inputClass} type="number" min="0.001" step="0.001" value={step.estimated_minutes} onChange={(e) => setStep({ ...step, estimated_minutes: e.target.value })} /></div><div><label className={labelClass}>{ar ? 'الزمن المقاس ميدانيًا (اختياري)' : 'Measured step minutes (optional)'}</label><input className={inputClass} type="number" min="0.001" step="0.001" value={step.measured_minutes} onChange={(e) => setStep({ ...step, measured_minutes: e.target.value })} /></div><div><label className={labelClass}>{ar ? 'مجموعة التكرار (إن وجدت)' : 'Repeat group (if applicable)'}</label><input className={inputClass} value={step.repeat_group} onChange={(e) => setStep({ ...step, repeat_group: e.target.value })} /></div><div><label className={labelClass}>{ar ? 'مرجع المصدر' : 'Source reference'}</label><input className={inputClass} value={step.source_reference} onChange={(e) => setStep({ ...step, source_reference: e.target.value })} /></div><div className="md:col-span-2"><label className={labelClass}>{ar ? 'ملاحظات' : 'Notes'}</label><textarea className={inputClass} rows={2} value={step.notes} onChange={(e) => setStep({ ...step, notes: e.target.value })} /></div><label className="flex items-center gap-2 text-xs font-bold text-slate-700 md:col-span-2"><input type="checkbox" checked={step.is_optional} onChange={(e) => setStep({ ...step, is_optional: e.target.checked })} />{ar ? 'عملية اختيارية وفق مسار الموديل' : 'Optional step for this model route'}</label><div className="md:col-span-2 flex flex-wrap items-center gap-2"><button onClick={() => void addRoutingStep()} disabled={busy} className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-black text-white disabled:opacity-50">{editingRoutingStepId ? <Save className="h-4 w-4" /> : <Plus className="h-4 w-4" />}{editingRoutingStepId ? (ar ? 'حفظ تعديل العملية' : 'Save operation changes') : (ar ? 'إضافة العملية إلى المسار' : 'Add operation to route')}</button>{editingRoutingStepId && <button type="button" onClick={() => resetRoutingStepForm()} className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-600"><X className="h-4 w-4" />{ar ? 'إلغاء التعديل' : 'Cancel edit'}</button>}</div></div>}
          <div className="space-y-2">{routingSteps.map((s) => { const d = departments.find((item) => item.value === s.department_code); return <div key={s.id} className={`flex items-start gap-3 rounded-xl border p-3 ${editingRoutingStepId === s.id ? 'border-emerald-300 bg-emerald-50' : 'border-slate-200'}`}><div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-xs font-black text-emerald-700">{s.step_sequence}</div><div className="min-w-0 flex-1"><div className="text-xs font-black text-slate-800">{s.operation_name_ar} <span className="font-normal text-slate-400">· {ar ? d?.ar : d?.en}</span></div><div className="mt-1 text-[10px] text-slate-500">{machineMaster.find((m:any)=>m.id===s.machine_id)?.machine_code || s.machine_or_line || (ar ? 'ماكينة/خط غير محدد' : 'Machine/line not specified')} · {ar ? 'زمن مقدر' : 'Estimated'}: {s.estimated_minutes ?? '—'} · {ar ? 'زمن مقاس' : 'Measured'}: {s.measured_minutes ?? '—'} {s.repeat_group ? ` · ${ar ? 'تكرار' : 'Repeat'}: ${s.repeat_group}` : ''}</div><RoutingMachineOptionsPanel step={s} machines={machineMaster} canEdit={selectedRouting?.status === 'draft' && canEdit} lang={lang} onLogAudit={onLogAudit} /></div>{selectedRouting?.status === 'draft' && canEdit && <div className="flex items-center gap-1"><button type="button" onClick={() => beginEditRoutingStep(s)} title={ar ? 'تعديل العملية' : 'Edit operation'} className="rounded-lg border border-emerald-200 p-2 text-emerald-700 hover:bg-emerald-50"><Pencil className="h-3.5 w-3.5" /></button><button type="button" onClick={() => void duplicateRoutingStep(s)} disabled={busy} title={ar ? 'نسخ العملية إلى خطوة جديدة' : 'Duplicate operation as a new step'} className="rounded-lg border border-sky-200 p-2 text-sky-700 hover:bg-sky-50"><Copy className="h-3.5 w-3.5" /></button><button type="button" onClick={() => void deleteRoutingStep(s)} title={ar ? 'حذف العملية من المسودة' : 'Delete operation from draft'} className="rounded-lg border border-rose-200 p-2 text-rose-700 hover:bg-rose-50"><Trash2 className="h-3.5 w-3.5" /></button></div>}</div>; })}{!routingSteps.length && <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500"><p className="font-bold">{ar ? 'لا توجد عمليات مستوردة من المصدر لهذا الموديل.' : 'No department operations were imported from the source for this model.'}</p>{selectedRouting?.status === 'draft' && canEdit && <p className="mt-2 text-emerald-700">{ar ? 'استخدم نموذج الإدخال أعلاه لبناء المسار يدويًا، قسمًا بعد قسم.' : 'Use the form above to create the route manually, one operation at a time.'}</p>}</div>}</div>
          <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] leading-5 text-amber-900">{ar ? 'لا يتم تقسيم الزمن الإجمالي على الأقسام آليًا. اترك أزمنة الخطوات فارغة حتى تتوفر قياسات موثقة.' : 'Aggregate time is never auto-split across departments. Leave step times blank until measured values are sourced.'}</p>
        </section>
      </div>}


      {selectedModel && tab === 'production' && <div className="grid gap-4 xl:grid-cols-[0.9fr_1.1fr]">
        <section className={`${panelClass} space-y-4`}>
          <div><h2 className="text-sm font-black">{ar?'إصدارات الإنتاج Production Versions':'Production Versions'}</h2><p className="mt-1 text-[11px] leading-5 text-slate-500">{ar?'يربط الإصدار المعتمد BOM وRouting وCAD اختياريًا بنوع خط الإنتاج وفترة السريان. لا يمكن اعتماده قبل اعتماد المراجع الهندسية.':'A Production Version binds approved BOM and Routing, optionally CAD, to the line type and effectivity window. Approval is blocked until linked engineering references are approved.'}</p></div>
          {canManageVersions && <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4"><h3 className="text-xs font-black">{editingProductionVersionId ? (ar?'تعديل مسودة إصدار الإنتاج':'Edit Production Version draft') : (ar?'إنشاء إصدار إنتاج مسودة':'Create Production Version draft')}</h3><div><label className={labelClass}>{ar?'رمز الإصدار *':'Version code *'}</label><input className={inputClass} value={productionVersionCode} onChange={e=>setProductionVersionCode(e.target.value)} placeholder="PV-REV-01"/></div><div><label className={labelClass}>BOM</label><select className={inputClass} value={productionBomId} onChange={e=>setProductionBomId(e.target.value)}><option value="">{ar?'اختر BOM معتمدًا':'Select approved BOM'}</option>{bomVersions.filter(v=>v.status==='approved').map(v=><option key={v.id} value={v.id}>{v.version_code}</option>)}</select></div><div><label className={labelClass}>Routing</label><select className={inputClass} value={productionRoutingId} onChange={e=>setProductionRoutingId(e.target.value)}><option value="">{ar?'اختر Routing معتمدًا':'Select approved Routing'}</option>{routingVersions.filter(v=>v.status==='approved').map(v=><option key={v.id} value={v.id}>{v.version_code}</option>)}</select></div><div><label className={labelClass}>CAD ({ar?'اختياري':'optional'})</label><select className={inputClass} value={productionDesignId} onChange={e=>setProductionDesignId(e.target.value)}><option value="">{ar?'بدون CAD':'No CAD linked'}</option>{designVersions.filter(v=>v.status==='approved').map(v=><option key={v.id} value={v.id}>{v.design_code}</option>)}</select></div><div><label className={labelClass}>{ar?'نوع خط الإنتاج':'Production line type'}</label><select className={inputClass} value={productionLineType} onChange={e=>setProductionLineType(e.target.value as 'manual'|'automatic'|'')}><option value="">{ar?'اختر نوع الخط':'Select production line type'}</option><option value="manual">{ar?'يدوي':'Manual'}</option><option value="automatic">{ar?'آلي':'Automatic'}</option></select></div><div className="flex flex-wrap gap-2"><button onClick={()=>void (editingProductionVersionId ? saveProductionVersionDraft() : createProductionVersion())} disabled={busy||!productionVersionCode.trim()||!productionBomId||!productionRoutingId||!productionLineType} className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">{editingProductionVersionId ? (ar?'حفظ التعديلات':'Save changes') : (ar?'إنشاء مسودة إصدار إنتاج':'Create draft Production Version')}</button>{editingProductionVersionId&&<button onClick={cancelProductionVersionEdit} disabled={busy} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700">{ar?'إلغاء':'Cancel'}</button>}</div></div>}
        </section>
        <section className={`${panelClass} space-y-3`}>
          <div className="flex items-center justify-between"><h2 className="text-sm font-black">{ar?'سجل الإصدارات':'Version register'}</h2><span className="text-xs text-slate-500">{productionVersions.length}</span></div>
          <div className="grid gap-3 sm:grid-cols-2"><div><label className={labelClass}>{ar?'تاريخ السريان':'Effective from'}</label><input className={inputClass} type="date" value={effectiveFrom} onChange={e=>setEffectiveFrom(e.target.value)}/></div><div><label className={labelClass}>{ar?'تاريخ الإيقاف':'Retirement date'}</label><input className={inputClass} type="date" value={effectiveTo} onChange={e=>setEffectiveTo(e.target.value)}/></div></div>
          <label className="flex items-center gap-2 text-xs font-bold"><input type="checkbox" checked={productionDefault} onChange={e=>setProductionDefault(e.target.checked)}/>{ar?'جعله الإصدار الافتراضي للموديل عند الاعتماد':'Set as model default on approval'}</label>
          <input className={inputClass} value={lifecycleNotes} onChange={e=>setLifecycleNotes(e.target.value)} placeholder={ar?'ملاحظات المراجعة / الاعتماد / الإيقاف':'Review / approval / retirement notes'}/>
          <div className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/40 p-3">
            <div><h3 className="text-xs font-black text-indigo-950">{ar?'مقارنة إصدارات الإنتاج':'Production Version comparison'}</h3><p className="mt-1 text-[10px] leading-5 text-indigo-900/75">{ar?'مقارنة مرجعية للروابط والإعدادات المسجلة فقط؛ لا تستبدل مراجعة تفاصيل BOM أو عمليات Routing ولا تعتمد أي إصدار.':'Compares registered references and configuration only; it does not replace component/operation review or approve either version.'}</p></div>
            <div className="grid gap-2 sm:grid-cols-2">
              {[0,1].map((slot)=><select key={slot} className={inputClass} value={compareProductionVersionIds[slot]} onChange={e=>setCompareProductionVersionIds(old=>slot===0?[e.target.value,old[1]]:[old[0],e.target.value])}>
                <option value="">{ar?`اختر الإصدار ${slot+1}`:`Select version ${slot+1}`}</option>
                {productionVersions.map(v=><option key={v.id} value={v.id}>{v.version_code} · {v.status}</option>)}
              </select>)}
            </div>
            {(() => {
              const left=productionVersions.find(v=>v.id===compareProductionVersionIds[0]);
              const right=productionVersions.find(v=>v.id===compareProductionVersionIds[1]);
              if(!left||!right) return <p className="text-[10px] text-slate-500">{ar?'اختر إصدارين لعرض الفروقات.':'Select two versions to view differences.'}</p>;
              const fields=[
                [ar?'BOM':'BOM',left.product_bom_versions?.version_code||left.bom_version_id,right.product_bom_versions?.version_code||right.bom_version_id],
                ['Routing',left.manufacturing_routing_versions?.version_code||left.routing_version_id,right.manufacturing_routing_versions?.version_code||right.routing_version_id],
                ['CAD',left.product_design_versions?.design_code||'—',right.product_design_versions?.design_code||'—'],
                [ar?'نوع خط الإنتاج':'Production line',left.production_line_type,right.production_line_type],
                [ar?'الحالة':'Status',left.status,right.status],
                [ar?'الإصدار الافتراضي':'Default',left.is_default?(ar?'نعم':'Yes'):(ar?'لا':'No'),right.is_default?(ar?'نعم':'Yes'):(ar?'لا':'No')],
                [ar?'بداية السريان':'Effective from',left.effective_from||'—',right.effective_from||'—'],
                [ar?'نهاية السريان':'Effective to',left.effective_to||'—',right.effective_to||'—']
              ];
              return <div className="overflow-x-auto"><table className="w-full min-w-[420px] text-[10px]"><thead><tr className="text-right text-slate-500"><th className="p-2">{ar?'الحقل':'Field'}</th><th className="p-2">{left.version_code}</th><th className="p-2">{right.version_code}</th></tr></thead><tbody>{fields.map(([label,a,b])=><tr key={label} className="border-t border-indigo-100"><td className="p-2 font-bold">{label}</td><td className={`p-2 ${a!==b?'font-black text-amber-800':'text-slate-700'}`}>{a}</td><td className={`p-2 ${a!==b?'font-black text-amber-800':'text-slate-700'}`}>{b}</td></tr>)}</tbody></table><p className="mt-2 text-[10px] text-slate-500">{ar?'تمييز الاختلافات لا يعني أن أحد الإصدارين صحيح أو معتمد هندسيًا.':'Highlighted differences do not imply either version is correct or engineering-approved.'}</p></div>;
            })()}
          </div>
          {productionVersions.map(v=><div key={v.id} className="rounded-xl border border-slate-200 p-3"><div className="flex flex-wrap items-center justify-between gap-2"><div><b className="text-sm">{v.version_code}</b><span className="mx-2 rounded-full bg-slate-100 px-2 py-1 text-[10px]">{v.status}</span>{v.is_default&&<span className="rounded-full bg-emerald-100 px-2 py-1 text-[10px] text-emerald-800">{ar?'افتراضي':'Default'}</span>}</div><div className="text-[10px] text-slate-500">{v.effective_from||'—'} → {v.effective_to||'∞'}</div></div><div className="mt-2 text-[11px] leading-5 text-slate-600">BOM: {v.product_bom_versions?.version_code||v.bom_version_id} · Routing: {v.manufacturing_routing_versions?.version_code||v.routing_version_id} · CAD: {v.product_design_versions?.design_code||'—'} · {v.production_line_type}</div>{canManageVersions&&<div className="mt-3 flex flex-wrap gap-2">{v.status==='draft'&&<button onClick={()=>{setEditingProductionVersionId(v.id);setProductionVersionCode(v.version_code);setProductionBomId(v.bom_version_id);setProductionRoutingId(v.routing_version_id);setProductionDesignId(v.design_version_id||'');setProductionLineType(v.production_line_type);setSuccess(ar?'تم تحميل المسودة في نموذج التعديل.':'Draft loaded into the edit form.');}} className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-[11px] font-bold text-emerald-800">{ar?'تعديل المسودة':'Edit draft'}</button>}<button onClick={()=>{setEditingProductionVersionId(null);setProductionVersionCode(`${v.version_code}-REV`);setProductionBomId(v.bom_version_id);setProductionRoutingId(v.routing_version_id);setProductionDesignId(v.design_version_id||'');setProductionLineType(v.production_line_type);setSuccess(ar?'تم تحميل إعدادات الإصدار في نموذج إنشاء مسودة جديدة. عدّل الرمز أو المراجع ثم أنشئها.':'Version settings copied into the new-draft form. Review the code and references, then create the draft.');}} className="rounded-lg border border-sky-300 bg-white px-3 py-2 text-[11px] font-bold text-sky-800">{ar?'نسخ الإعدادات لمسودة جديدة':'Copy settings to new draft'}</button>{v.status==='draft'&&<button onClick={()=>void transitionProduction(v.id,'submit')} disabled={busy} className="rounded-lg bg-sky-700 px-3 py-2 text-[11px] font-bold text-white">{ar?'إرسال للمراجعة':'Submit for review'}</button>}{v.status==='under_review'&&<button onClick={()=>void transitionProduction(v.id,'approve')} disabled={busy||!effectiveFrom} className="rounded-lg bg-emerald-700 px-3 py-2 text-[11px] font-bold text-white">{ar?'اعتماد إصدار الإنتاج':'Approve Production Version'}</button>}{v.status==='approved'&&!v.is_default&&<button onClick={()=>void transitionProduction(v.id,'set_default')} disabled={busy} className="rounded-lg bg-emerald-100 px-3 py-2 text-[11px] font-bold text-emerald-900">{ar?'تعيين كإصدار افتراضي':'Set as default'}</button>}{v.status==='approved'&&<button onClick={()=>void transitionProduction(v.id,'retire')} disabled={busy||!effectiveTo} className="rounded-lg bg-slate-800 px-3 py-2 text-[11px] font-bold text-white">{ar?'إيقاف الإصدار':'Retire version'}</button>}</div>}</div>)}
          {!productionVersions.length&&<div className="rounded-xl border border-dashed p-6 text-center text-xs text-slate-500">{ar?'لا توجد إصدارات إنتاج مسجلة لهذا الموديل.':'No Production Versions registered for this model.'}</div>}
        </section>
      </div>}

      {selectedModel && tab === 'design' && <div className="grid gap-4 xl:grid-cols-[0.85fr_1.15fr]">
        <section className={`${panelClass} space-y-4`}>
          <div><h2 className="text-sm font-black">{ar ? 'إصدارات التصميم الهندسي CAD' : 'CAD Design Versions'}</h2><p className="mt-1 text-[11px] text-slate-500">{ar ? 'محرر طبقات 2D وبيانات تصميم مرتبطة بالموديل. لا يتم توليد 3D عند نقص الأبعاد أو بيانات الطبقات.' : '2D-first layer design linked to the model. 3D is not inferred when dimensions or layer data are incomplete.'}</p></div>
          <select className={inputClass} value={selectedDesignId} onChange={async(e)=>{setSelectedDesignId(e.target.value);setDesignLayers(e.target.value?await manufacturingEngineeringApi.getDesignLayers(e.target.value):[]);}}><option value="">{ar?'اختر إصدار تصميم':'Select design version'}</option>{designVersions.map(v=><option key={v.id} value={v.id}>{v.design_code} · {v.status}</option>)}</select>
          {selectedDesignId && canManageVersions && <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/50 p-3"><div className="text-xs font-black">{ar?'دورة مراجعة واعتماد CAD':'CAD review / approval workflow'}</div><div className="grid gap-2 sm:grid-cols-2"><div><label className={labelClass}>{ar?'تاريخ السريان':'Effective from'}</label><input className={inputClass} type="date" value={effectiveFrom} onChange={e=>setEffectiveFrom(e.target.value)}/></div><div><label className={labelClass}>{ar?'تاريخ الإيقاف':'Retirement date'}</label><input className={inputClass} type="date" value={effectiveTo} onChange={e=>setEffectiveTo(e.target.value)}/></div></div><input className={inputClass} value={lifecycleNotes} onChange={e=>setLifecycleNotes(e.target.value)} placeholder={ar?'ملاحظات المراجعة والاعتماد':'Review / approval notes'}/>{designVersions.find(v=>v.id===selectedDesignId)?.status==='draft'&&<button onClick={()=>void transitionDesign(selectedDesignId,'submit')} disabled={busy} className="rounded-lg bg-sky-700 px-3 py-2 text-xs font-bold text-white">{ar?'إرسال للمراجعة':'Submit for review'}</button>}{designVersions.find(v=>v.id===selectedDesignId)?.status==='under_review'&&<button onClick={()=>void transitionDesign(selectedDesignId,'approve')} disabled={busy||!effectiveFrom} className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white">{ar?'اعتماد التصميم':'Approve design'}</button>}{designVersions.find(v=>v.id===selectedDesignId)?.status==='approved'&&<button onClick={()=>void transitionDesign(selectedDesignId,'retire')} disabled={busy||!effectiveTo} className="rounded-lg bg-slate-800 px-3 py-2 text-xs font-bold text-white">{ar?'إيقاف إصدار التصميم':'Retire design version'}</button>}</div>}
          {canEdit && <div className="space-y-2 border-t pt-3"><label className={labelClass}>{ar?'إنشاء إصدار CAD مسودة':'Create CAD draft'}</label><input className={inputClass} value={designCode} onChange={e=>setDesignCode(e.target.value)} placeholder="CAD-REV-01"/><select className={inputClass} value={designViewMode} onChange={e=>setDesignViewMode(e.target.value as any)}><option value="2d">2D</option><option value="3d">3D (data dependent)</option><option value="hybrid">2D + 3D</option></select><div className="grid grid-cols-3 gap-2"><input className={inputClass} placeholder={ar?'عرض مم':'Width mm'} type="number" value={designCanvas.width} onChange={e=>setDesignCanvas({...designCanvas,width:e.target.value})}/><input className={inputClass} placeholder={ar?'طول مم':'Length mm'} type="number" value={designCanvas.length} onChange={e=>setDesignCanvas({...designCanvas,length:e.target.value})}/><input className={inputClass} placeholder={ar?'ارتفاع مم':'Height mm'} type="number" value={designCanvas.height} onChange={e=>setDesignCanvas({...designCanvas,height:e.target.value})}/></div><button onClick={()=>void createDesignDraft()} disabled={busy||!designCode.trim()} className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white">{ar?'إنشاء مسودة تصميم':'Create design draft'}</button></div>}
          {selectedDesignId && designVersions.find(v=>v.id===selectedDesignId)?.status==='draft' && canEdit && <div className="space-y-2 border-t pt-3"><label className={labelClass}>{ar?'رفع صورة / رسم مرجعي':'Upload image / reference drawing'}</label><input type="file" accept="image/*,.pdf,.dxf,.svg" className={inputClass} onChange={e=>{const f=e.target.files?.[0];if(f)void uploadDesignAsset(f);e.currentTarget.value='';}}/><p className="text-[10px] text-slate-500">{ar?'تُحفظ الملفات في Storage خاص ولا تُعرض للعامة.':'Files are stored in private Storage, not public.'}</p></div>}
        </section>
        <section className={`${panelClass} space-y-4`}>
          <div className="flex items-center justify-between"><h2 className="text-sm font-black">{ar?'طبقات التصميم':'Design Layers'}</h2><span className="text-xs text-slate-500">{designLayers.length}</span></div>
          {designVersions.find(v=>v.id===selectedDesignId)?.status==='draft' && canEdit && <div className="grid gap-2 rounded-xl border border-emerald-100 bg-emerald-50/40 p-3 md:grid-cols-2"><input className={inputClass} placeholder={ar?'اسم الطبقة *':'Layer name *'} value={designLayer.layer_name_ar} onChange={e=>setDesignLayer({...designLayer,layer_name_ar:e.target.value})}/><select className={inputClass} value={designLayer.layer_type} onChange={e=>setDesignLayer({...designLayer,layer_type:e.target.value})}>{['fabric','foam','spring','felt','glue','quilting','border','logo','label','other'].map(x=><option key={x}>{x}</option>)}</select><select className={inputClass} value={designLayer.face_scope} onChange={e=>setDesignLayer({...designLayer,face_scope:e.target.value})}>{['top','bottom','side','both','internal','all','not_applicable'].map(x=><option key={x}>{x}</option>)}</select><input className={inputClass} type="number" min="0.001" step="0.001" placeholder={ar?'السُمك مم':'Thickness mm'} value={designLayer.thickness_mm} onChange={e=>setDesignLayer({...designLayer,thickness_mm:e.target.value})}/><input className={inputClass} placeholder={ar?'مرجع المصدر':'Source reference'} value={designLayer.source_reference} onChange={e=>setDesignLayer({...designLayer,source_reference:e.target.value})}/><button onClick={()=>void addDesignLayer()} disabled={busy||!designLayer.layer_name_ar.trim()} className="rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white">{ar?'إضافة طبقة':'Add layer'}</button></div>}
          {selectedDesignId && <DesignCanvasEditor layers={designLayers} version={designVersions.find(v=>v.id===selectedDesignId)} canEdit={canEdit && designVersions.find(v=>v.id===selectedDesignId)?.status==='draft'} lang={lang} onSave={saveDesignLayerLayout} />}
          {designLayers.map((l:any)=><div key={l.id} className="flex items-center gap-3 rounded-xl border p-3"><div className="grid h-8 w-8 place-items-center rounded-lg bg-slate-100 text-xs font-black">{l.display_order}</div><div className="min-w-0 flex-1"><div className="text-xs font-bold">{l.layer_name_ar} · {l.layer_type}</div><div className="text-[10px] text-slate-500">{l.face_scope||'—'} · {l.thickness_mm??'—'} mm · {l.source_reference|| (ar?'لا يوجد مرجع':'No source reference')}</div></div>{canEdit&&designVersions.find(v=>v.id===selectedDesignId)?.status==='draft'&&<button onClick={()=>void deleteDesignLayer(l)} className="rounded-lg border border-rose-200 p-2 text-rose-700"><Trash2 className="h-3.5 w-3.5"/></button>}</div>)}
          {!designLayers.length&&<div className="rounded-xl border border-dashed p-6 text-center text-xs text-slate-500">{ar?'لا توجد طبقات مسجلة لهذا الإصدار.':'No layers recorded for this version.'}</div>}
          <p className="text-[10px] leading-5 text-amber-800">{ar?'اعتماد التصميم وربطه بإصدار الإنتاج النهائي يتطلب مراجعة هندسية للبيانات المصدرية؛ لا يتم اعتماد أو توليد مجسم ثلاثي الأبعاد تلقائيًا.':'Design approval and production-version binding require engineering review of source data; no automatic approval or 3D generation is performed.'}</p>
        </section>
      </div>}
    </div>
  );
}

function WorkflowIcon({ className }: { className?: string }) {
  return <ClipboardList className={className} />;
}
